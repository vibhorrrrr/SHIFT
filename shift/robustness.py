"""Run a model against scenarios, rank failures, measure feature sensitivity and subgroup gaps."""
from __future__ import annotations

import numpy as np
import pandas as pd

from .metrics import PRIMARY, degradation, evaluate
from .model import LoadedModel
from .scenarios import Scenario, feature_removal, subgroups


def score(model: LoadedModel, task: str, X: pd.DataFrame, y: pd.Series) -> dict:
    pred = model.predict(X)
    proba = model.predict_proba(X) if task == "classification" else None
    return evaluate(task, y, pred, proba, model.classes)


def run_scenarios(model: LoadedModel, task: str, baseline: dict, scenarios: list[Scenario], tick=None) -> pd.DataFrame:
    """One row per scenario. A model that raises on a scenario is a finding, recorded as a failure."""
    metric = PRIMARY[task]
    rows = []
    for i, s in enumerate(scenarios):
        if tick:
            tick(i + 1, len(scenarios), s.id)
        row = {"scenario": s.id, "family": s.family, "severity": s.severity, "kind": s.kind, "description": s.description, "rows": len(s.X)}
        try:
            res = score(model, task, s.X, s.y)
            row.update({k: v for k, v in res.items() if isinstance(v, float)})
            row["degradation"] = degradation(metric, baseline[metric], res[metric])
            row["error"] = ""
        except Exception as e:  # noqa: BLE001 - the failure itself is the result
            row["degradation"] = float("inf")
            row["error"] = f"{type(e).__name__}: {str(e)[:160]}"
        rows.append(row)
    df = pd.DataFrame(rows)
    return df.sort_values("degradation", ascending=False, kind="stable").reset_index(drop=True)


def feature_sensitivity(model: LoadedModel, task: str, X: pd.DataFrame, y: pd.Series, kinds: dict, seed: int, repeats: int = 5, tick=None) -> pd.DataFrame:
    """Permutation importance and noise sensitivity per feature, on the primary metric."""
    metric = PRIMARY[task]
    base = score(model, task, X, y)[metric]
    rng = np.random.default_rng(seed)
    rows = []
    feats = kinds["numerical"] + kinds["categorical"]
    for i, c in enumerate(feats):
        if tick:
            tick(i + 1, len(feats), c)
        perm = []
        for _ in range(repeats):
            Xp = X.copy()
            Xp[c] = rng.permutation(X[c].to_numpy())
            perm.append(degradation(metric, base, score(model, task, Xp, y)[metric]))
        noise = np.nan
        if c in kinds["numerical"] and float(X[c].std() or 0) > 0:
            Xn = X.copy()
            Xn[c] = X[c] + rng.normal(0, 0.5 * float(X[c].std()), len(X))
            noise = degradation(metric, base, score(model, task, Xn, y)[metric])
        rows.append({"feature": c, "permutation_degradation": float(np.mean(perm)), "permutation_std": float(np.std(perm)), "noise_degradation": noise})
    return pd.DataFrame(rows).sort_values("permutation_degradation", ascending=False).reset_index(drop=True)


def removal_scenarios(X, y, kinds, sensitivity: pd.DataFrame, top: int = 3) -> list[Scenario]:
    return feature_removal(X, y, kinds, sensitivity["feature"].head(top).tolist())


def vulnerable_subgroups(model: LoadedModel, task: str, X: pd.DataFrame, y: pd.Series, kinds: dict, min_rows: int = 30) -> pd.DataFrame:
    """Metric per subgroup vs the whole evaluation set. Classification uses accuracy here: F1 for one
    class is undefined in subgroups that contain only the other class and would show false failures."""
    metric = "accuracy" if task == "classification" else PRIMARY[task]
    overall = score(model, task, X, y)[metric]
    rows = []
    for col, name, mask in subgroups(X, kinds):
        n = int(mask.sum())
        if n < min_rows or (task == "classification" and y[mask].nunique() < 1):
            continue
        val = score(model, task, X[mask], y[mask])[metric]
        rows.append({"column": col, "group": name, "rows": n, metric: val, "gap": degradation(metric, overall, val)})
    df = pd.DataFrame(rows)
    return df.sort_values("gap", ascending=False).reset_index(drop=True) if len(df) else df
