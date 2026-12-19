"""Stress scenario generators. Each returns a new (X, y) pair and never mutates its inputs.

Synthetic scenarios perturb the evaluation data; observed scenarios (temporal) use real
structure already present in the data. Every scenario records which kind it is.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable

import numpy as np
import pandas as pd

SEVERITY = {"low": 0.1, "medium": 0.25, "high": 0.5}


@dataclass
class Scenario:
    id: str
    family: str
    description: str
    severity: str
    kind: str  # "synthetic" | "observed"
    X: pd.DataFrame
    y: pd.Series
    params: dict = field(default_factory=dict)


def _bounds(X: pd.DataFrame, c: str) -> tuple[float, float, bool]:
    s = X[c].dropna()
    integer = bool(len(s) and np.allclose(s, np.round(s)))
    return float(s.min()), float(s.max()), integer


def _clip(values: np.ndarray, lo: float, hi: float, integer: bool) -> np.ndarray:
    v = np.clip(values, lo, hi)
    return np.round(v) if integer else v


def missing_values(X, y, kinds, rng, level):
    rate = SEVERITY[level]
    Xs = X.copy()
    cols = kinds["numerical"] + kinds["categorical"]
    for c in cols:
        mask = rng.random(len(Xs)) < rate
        if pd.api.types.is_integer_dtype(Xs[c]):
            Xs[c] = Xs[c].astype(float)
        Xs.loc[mask, c] = np.nan
    return Xs, y, f"{rate:.0%} of values set to missing in every feature", {"rate": rate}


def numeric_noise(X, y, kinds, rng, level):
    scale = {"low": 0.1, "medium": 0.5, "high": 1.0}[level]
    Xs = X.copy()
    for c in kinds["numerical"]:
        lo, hi, integer = _bounds(X, c)
        sd = float(X[c].std()) or 0.0
        noisy = X[c].to_numpy(float) + rng.normal(0, scale * sd, len(X))
        Xs[c] = _clip(noisy, lo, hi, integer)
    return Xs, y, f"Gaussian noise of {scale}× each feature's std, clipped to the observed range", {"std_multiplier": scale}


def mean_shift(X, y, kinds, rng, level):
    k = {"low": 0.25, "medium": 0.5, "high": 1.0}[level]
    Xs = X.copy()
    for c in kinds["numerical"]:
        lo, hi, integer = _bounds(X, c)
        span = hi - lo
        Xs[c] = _clip(X[c].to_numpy(float) + k * float(X[c].std() or 0), lo - 0.5 * span, hi + 0.5 * span, integer)
    return Xs, y, f"Every numerical feature shifted up by {k}× its std (covariate shift)", {"shift_std": k}


def scale_shift(X, y, kinds, rng, level):
    f = {"low": 1.1, "medium": 1.5, "high": 2.0}[level]
    Xs = X.copy()
    for c in kinds["numerical"]:
        _, _, integer = _bounds(X, c)
        v = X[c].to_numpy(float) * f
        Xs[c] = np.round(v) if integer else v
    return Xs, y, f"Every numerical feature multiplied by {f} (unit or calibration change)", {"factor": f}


def outliers(X, y, kinds, rng, level):
    rate = SEVERITY[level] / 2
    Xs = X.copy()
    for c in kinds["numerical"]:
        q1, q3 = X[c].quantile([0.25, 0.75])
        iqr = float(q3 - q1) or float(X[c].std() or 1)
        mask = rng.random(len(X)) < rate
        sign = rng.choice([-1, 1], mask.sum())
        base = np.where(sign > 0, q3, q1)
        vals = base + sign * rng.uniform(3, 6, mask.sum()) * iqr
        if _bounds(X, c)[2]:
            vals = np.round(vals)
        Xs[c] = Xs[c].astype(float)
        Xs.loc[mask, c] = vals
    return Xs, y, f"{rate:.0%} of rows per feature replaced with outliers 3–6 IQR beyond the quartiles", {"rate": rate}


def categorical_swap(X, y, kinds, rng, level):
    rate = SEVERITY[level]
    Xs = X.copy()
    for c in kinds["categorical"]:
        freq = X[c].value_counts(normalize=True)
        if len(freq) < 2:
            continue
        mask = rng.random(len(X)) < rate
        Xs.loc[mask, c] = rng.choice(freq.index.to_numpy(), mask.sum(), p=freq.to_numpy())
    return Xs, y, f"{rate:.0%} of categorical values replaced by other observed categories", {"rate": rate}


def unseen_category(X, y, kinds, rng, level):
    rate = SEVERITY[level]
    Xs = X.copy()
    for c in kinds["categorical"]:
        mask = rng.random(len(X)) < rate
        Xs[c] = Xs[c].astype(object)
        Xs.loc[mask, c] = "__unseen__"
    return Xs, y, f"{rate:.0%} of categorical values replaced by a category the model never saw", {"rate": rate}


def class_prior(X, y, kinds, rng, level, task="classification"):
    counts = y.value_counts()
    minority = counts.idxmin()
    target_share = {"low": 0.5, "medium": 0.15, "high": 0.05}[level]
    n = len(y)
    idx_min = np.flatnonzero((y == minority).to_numpy())
    idx_rest = np.flatnonzero((y != minority).to_numpy())
    k_min = max(1, int(target_share * n))
    pick = np.concatenate([rng.choice(idx_min, k_min, replace=True), rng.choice(idx_rest, n - k_min, replace=True)])
    return X.iloc[pick].reset_index(drop=True), y.iloc[pick].reset_index(drop=True), \
        f"Class {minority!r} resampled to {target_share:.0%} of rows (label shift)", {"minority": str(minority), "share": target_share}


GENERATORS: dict[str, tuple[Callable, str]] = {
    "missing_values": (missing_values, "any"),
    "numeric_noise": (numeric_noise, "numerical"),
    "mean_shift": (mean_shift, "numerical"),
    "scale_shift": (scale_shift, "numerical"),
    "outliers": (outliers, "numerical"),
    "categorical_swap": (categorical_swap, "categorical"),
    "unseen_category": (unseen_category, "categorical"),
    "class_prior": (class_prior, "classification"),
}


def feature_removal(X, y, kinds, features: list[str]) -> list[Scenario]:
    out = []
    for c in features:
        Xs = X.copy()
        fill = X[c].median() if c in kinds["numerical"] else X[c].mode(dropna=True).iloc[0]
        Xs[c] = fill
        out.append(Scenario(f"feature_removal:{c}", "feature_removal", f"{c!r} unavailable: replaced by its median/mode", "high", "synthetic", Xs, y, {"feature": c}))
    return out


def subgroup_shift(X, y, kinds, rng, max_features: int = 4, share: float = 0.7) -> list[Scenario]:
    """Re-weight the evaluation set so one subgroup makes up `share` of rows."""
    out = []
    groups = subgroups(X, kinds, max_features)
    for col, name, mask in groups:
        idx_in, idx_out = np.flatnonzero(mask), np.flatnonzero(~mask)
        if len(idx_in) < 20 or len(idx_out) < 20:
            continue
        n = len(X)
        k = int(share * n)
        pick = np.concatenate([rng.choice(idx_in, k, replace=True), rng.choice(idx_out, n - k, replace=True)])
        out.append(Scenario(f"subgroup_shift:{col}={name}", "subgroup_shift", f"Subgroup {col} = {name} over-represented at {share:.0%} of rows",
                            "medium", "synthetic", X.iloc[pick].reset_index(drop=True), y.iloc[pick].reset_index(drop=True), {"column": col, "group": name}))
    return out


def subgroups(X: pd.DataFrame, kinds: dict, max_features: int = 4) -> list[tuple[str, str, np.ndarray]]:
    """Categorical values (top 6 per column) and numerical quartile bins."""
    groups = []
    for c in kinds["categorical"][:max_features]:
        for v in X[c].value_counts().head(6).index:
            groups.append((c, str(v), (X[c] == v).to_numpy()))
    for c in kinds["numerical"][:max_features]:
        if X[c].nunique() < 4:
            continue
        q = pd.qcut(X[c], 4, duplicates="drop")
        for b in q.cat.categories:
            groups.append((c, f"{b.left:.3g}–{b.right:.3g}", (q == b).to_numpy()))
    return groups


def temporal_split(X, y, kinds, frac: float = 0.3) -> Scenario | None:
    """Observed shift: the latest `frac` of rows by timestamp."""
    if not kinds["datetime"]:
        return None
    col = kinds["datetime"][0]
    t = pd.to_datetime(X[col], errors="coerce", format="mixed")
    if t.notna().sum() < 50:
        return None
    cut = t.quantile(1 - frac)
    mask = (t >= cut).to_numpy()
    return Scenario(f"temporal:{col}", "temporal", f"Latest {frac:.0%} of rows by {col} (from {cut.date()})", "observed", "observed",
                    X[mask].reset_index(drop=True), y[mask].reset_index(drop=True), {"column": col, "cutoff": str(cut)})


def generate(X: pd.DataFrame, y: pd.Series, kinds: dict, task: str, seed: int, families: list[str] | None = None,
             levels: tuple[str, ...] = ("low", "medium", "high")) -> list[Scenario]:
    rng = np.random.default_rng(seed)
    out: list[Scenario] = []
    for fam, (fn, needs) in GENERATORS.items():
        if families and fam not in families:
            continue
        if needs == "numerical" and not kinds["numerical"]:
            continue
        if needs == "categorical" and not kinds["categorical"]:
            continue
        if needs == "classification" and (task != "classification" or y.nunique() < 2):
            continue
        for lvl in levels:
            Xs, ys, desc, params = fn(X, y, kinds, rng, lvl)
            out.append(Scenario(f"{fam}:{lvl}", fam, desc, lvl, "synthetic", Xs, ys, params))
    if not families or "subgroup_shift" in families:
        out += subgroup_shift(X, y, kinds, rng)
    if not families or "temporal" in families:
        t = temporal_split(X, y, kinds)
        if t:
            out.append(t)
    return out
