"""Statistical analyses: covariate shift tests, concept shift experiments, calibration,
confidence and counterfactual-style perturbations.

Covariate shift tests look at features only. Concept shift (a changed feature-target
relationship) cannot be detected from unlabeled data, so it is only studied here as a
labelled experiment.
"""
from __future__ import annotations

import numpy as np
import pandas as pd
from scipy import stats
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.model_selection import cross_val_score

from .metrics import PRIMARY, degradation
from .model import LoadedModel
from .robustness import score


def psi(ref: np.ndarray, cur: np.ndarray, bins: int = 10) -> float:
    edges = np.unique(np.quantile(ref, np.linspace(0, 1, bins + 1)))
    if len(edges) < 3:
        return 0.0
    edges[0], edges[-1] = -np.inf, np.inf
    r = np.histogram(ref, edges)[0] / len(ref) + 1e-6
    c = np.histogram(cur, edges)[0] / len(cur) + 1e-6
    return float(np.sum((c - r) * np.log(c / r)))


def covariate_shift(ref: pd.DataFrame, cur: pd.DataFrame, kinds: dict, seed: int, alpha: float = 0.05) -> dict:
    """Per-feature tests (KS for numerical, chi-square for categorical) with Bonferroni correction,
    PSI, and a domain classifier whose cross-validated AUC measures overall separability."""
    feats = []
    cols = kinds["numerical"] + kinds["categorical"]
    m = max(len(cols), 1)
    for c in kinds["numerical"]:
        a, b = ref[c].dropna().to_numpy(float), cur[c].dropna().to_numpy(float)
        if len(a) < 5 or len(b) < 5:
            continue
        ks = stats.ks_2samp(a, b)
        feats.append({"feature": c, "test": "KS", "statistic": float(ks.statistic), "p_value": float(ks.pvalue), "psi": psi(a, b)})
    for c in kinds["categorical"]:
        cats = sorted(set(ref[c].dropna().astype(str)) | set(cur[c].dropna().astype(str)))
        table = np.array([[(ref[c].astype(str) == k).sum() for k in cats], [(cur[c].astype(str) == k).sum() for k in cats]])
        table = table[:, table.sum(0) > 0]
        if table.shape[1] < 2:
            continue
        chi = stats.chi2_contingency(table)
        feats.append({"feature": c, "test": "chi-square", "statistic": float(chi.statistic), "p_value": float(chi.pvalue), "psi": np.nan})
    for f in feats:
        f["p_adjusted"] = min(1.0, f["p_value"] * m)
        f["shifted"] = bool(f["p_adjusted"] < alpha)
    auc = domain_classifier_auc(ref[cols], cur[cols], seed)
    return {"features": feats, "domain_auc": auc, "shifted_features": [f["feature"] for f in feats if f["shifted"]],
            "alpha": alpha, "correction": "Bonferroni"}


def domain_classifier_auc(ref: pd.DataFrame, cur: pd.DataFrame, seed: int) -> float | None:
    """~0.5 means the two samples are indistinguishable; near 1.0 means strong covariate shift."""
    n = min(len(ref), len(cur), 5000)
    if n < 20:
        return None
    rng = np.random.default_rng(seed)
    a = ref.iloc[rng.choice(len(ref), n, replace=False)]
    b = cur.iloc[rng.choice(len(cur), n, replace=False)]
    X = pd.concat([a, b], ignore_index=True)
    for c in X.columns:
        if not pd.api.types.is_numeric_dtype(X[c]):
            X[c] = X[c].astype("category").cat.codes.replace(-1, np.nan)
    y = np.r_[np.zeros(n), np.ones(n)]
    clf = HistGradientBoostingClassifier(max_iter=100, random_state=seed)
    return float(np.mean(cross_val_score(clf, X, y, cv=3, scoring="roc_auc")))


def concept_shift_experiment(model: LoadedModel, task: str, X: pd.DataFrame, y: pd.Series, kinds: dict, feature: str, seed: int) -> dict:
    """Change the feature-target relationship for rows above the feature's median while keeping
    every feature unchanged. Shows the model's degradation and that feature-only tests see nothing."""
    metric = PRIMARY[task]
    base = score(model, task, X, y)[metric]
    mask = (X[feature] > X[feature].median()).to_numpy() if feature in kinds["numerical"] else (X[feature] == X[feature].mode().iloc[0]).to_numpy()
    y2 = y.copy()
    if task == "classification":
        classes = sorted(y.unique().tolist(), key=str)
        mapping = {c: classes[(i + 1) % len(classes)] for i, c in enumerate(classes)}
        y2[mask] = y[mask].map(mapping)
        change = "labels rotated to the next class"
    else:
        y2[mask] = 2 * y[mask].mean() - y[mask]
        change = "target reflected around its mean"
    after = score(model, task, X, y2)[metric]
    return {"feature": feature, "affected_rows": int(mask.sum()), "change": change, "metric": metric,
            "before": base, "after": after, "degradation": degradation(metric, base, after),
            "feature_distribution_changed": False,
            "note": "Features are identical before and after, so covariate tests cannot detect this; only labelled monitoring can."}


def calibration(model: LoadedModel, X: pd.DataFrame, y: pd.Series, bins: int = 10) -> dict | None:
    proba = model.predict_proba(X)
    if proba is None or model.classes is None:
        return None
    classes = np.asarray(model.classes)
    conf = proba.max(1)
    correct = classes[proba.argmax(1)] == np.asarray(y)
    edges = np.linspace(0, 1, bins + 1)
    rows, ece = [], 0.0
    for lo, hi in zip(edges[:-1], edges[1:]):
        m = (conf > lo) & (conf <= hi)
        if m.sum():
            gap = abs(correct[m].mean() - conf[m].mean())
            ece += m.mean() * gap
            rows.append({"bin": f"{lo:.1f}–{hi:.1f}", "count": int(m.sum()), "confidence": float(conf[m].mean()), "accuracy": float(correct[m].mean())})
    out = {"ece": float(ece), "bins": rows}
    if proba.shape[1] == 2:
        yb = (np.asarray(y) == classes[1]).astype(float)
        out["brier"] = float(np.mean((proba[:, 1] - yb) ** 2))
    return out


def confidence_under_shift(model: LoadedModel, y_by_scenario: list[tuple[str, pd.DataFrame, pd.Series]]) -> pd.DataFrame:
    """Mean top-class confidence vs accuracy per scenario: a widening gap means overconfidence."""
    rows = []
    for sid, Xs, ys in y_by_scenario:
        try:
            proba = model.predict_proba(Xs)
        except Exception:  # noqa: BLE001
            continue
        if proba is None:
            return pd.DataFrame()
        pred = np.asarray(model.classes)[proba.argmax(1)]
        acc = float((pred == np.asarray(ys)).mean())
        c = float(proba.max(1).mean())
        rows.append({"scenario": sid, "mean_confidence": c, "accuracy": acc, "overconfidence": c - acc})
    return pd.DataFrame(rows)


def counterfactuals(model: LoadedModel, task: str, X: pd.DataFrame, kinds: dict, seed: int, n: int = 100) -> pd.DataFrame:
    """For sampled rows, the smallest single-feature change (in std units, within ±3 std) that flips
    a classification or moves a regression prediction by more than 10% of the target's spread."""
    rng = np.random.default_rng(seed)
    sample = X.iloc[rng.choice(len(X), min(n, len(X)), replace=False)].reset_index(drop=True)
    base = model.predict(sample)
    spread = float(np.std(base)) if task == "regression" else 0.0
    steps = np.array([0.25, 0.5, 1.0, 1.5, 2.0, 3.0])
    rows = []
    for c in kinds["numerical"]:
        sd = float(X[c].std() or 0)
        if sd == 0:
            continue
        found = np.full(len(sample), np.nan)
        for s in steps:
            for sign in (1, -1):
                Xp = sample.copy()
                Xp[c] = sample[c] + sign * s * sd
                p = model.predict(Xp)
                changed = (p != base) if task == "classification" else (np.abs(p - base) > 0.1 * max(spread, 1e-12))
                found = np.where(np.isnan(found) & changed, s, found)
            if not np.isnan(found).any():
                break
        flipped = ~np.isnan(found)
        rows.append({"feature": c, "share_changed": float(flipped.mean()), "median_std_needed": float(np.nanmedian(found)) if flipped.any() else np.nan})
    return pd.DataFrame(rows).sort_values("share_changed", ascending=False).reset_index(drop=True) if rows else pd.DataFrame()
