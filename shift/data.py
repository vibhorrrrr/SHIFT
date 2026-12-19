"""Dataset ingestion and profiling. The original DataFrame is never modified."""
from __future__ import annotations

import hashlib
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import pandas as pd

MAX_ROWS = 2_000_000


class DataError(ValueError):
    pass


def load_dataset(source: str | Path | bytes, name: str | None = None) -> pd.DataFrame:
    """Load CSV or Parquet from a path or raw bytes (uploads)."""
    import io

    label = str(name or source)
    if isinstance(source, (bytes, bytearray)):
        buf = io.BytesIO(source)
        df = pd.read_parquet(buf) if label.lower().endswith(".parquet") else pd.read_csv(buf)
    else:
        path = Path(source)
        if not path.exists():
            raise DataError(f"File not found: {path}")
        suffix = path.suffix.lower()
        if suffix == ".csv":
            df = pd.read_csv(path)
        elif suffix in (".parquet", ".pq"):
            df = pd.read_parquet(path)
        else:
            raise DataError(f"Unsupported file type {suffix!r}: use .csv or .parquet")
    if df.empty or df.shape[1] < 2:
        raise DataError("Dataset needs at least one feature column and one target column.")
    if len(df) > MAX_ROWS:
        raise DataError(f"Dataset has {len(df):,} rows; the limit is {MAX_ROWS:,}.")
    df.columns = [str(c) for c in df.columns]
    return df


def dataset_hash(df: pd.DataFrame) -> str:
    """Stable SHA-256 of the data, used in reproducibility records."""
    h = hashlib.sha256(pd.util.hash_pandas_object(df, index=True).values.tobytes())
    h.update(",".join(df.columns).encode())
    return h.hexdigest()


def guess_target(df: pd.DataFrame) -> str:
    for name in ("target", "label", "y", "class", "outcome"):
        for c in df.columns:
            if c.lower() == name:
                return c
    return df.columns[-1]


def task_type(y: pd.Series) -> str:
    """classification for non-numeric or low-cardinality integer targets, otherwise regression."""
    if not pd.api.types.is_numeric_dtype(y) or pd.api.types.is_bool_dtype(y):
        return "classification"
    vals = y.dropna().unique()
    if len(vals) <= 20 and np.allclose(vals, np.round(vals)):
        return "classification"
    return "regression"


def column_kinds(df: pd.DataFrame, target: str) -> dict[str, list[str]]:
    kinds: dict[str, list[str]] = {"numerical": [], "categorical": [], "datetime": []}
    for c in df.columns:
        if c == target:
            continue
        s = df[c]
        if pd.api.types.is_datetime64_any_dtype(s):
            kinds["datetime"].append(c)
        elif pd.api.types.is_numeric_dtype(s) and not pd.api.types.is_bool_dtype(s):
            kinds["numerical"].append(c)
        elif (s.dtype == object or pd.api.types.is_string_dtype(s)) and _looks_like_dates(s):
            kinds["datetime"].append(c)
        else:
            kinds["categorical"].append(c)
    return kinds


def _looks_like_dates(s: pd.Series) -> bool:
    sample = s.dropna().astype(str).head(50)
    if sample.empty or not sample.str.contains(r"\d{4}-\d{1,2}-\d{1,2}|\d{1,2}/\d{1,2}/\d{2,4}").mean() > 0.9:
        return False
    parsed = pd.to_datetime(sample, errors="coerce", format="mixed")
    return parsed.notna().mean() > 0.9


@dataclass
class Profile:
    rows: int
    target: str
    task: str
    kinds: dict[str, list[str]]
    missing: dict[str, float]
    duplicates: int
    outliers: dict[str, int]
    class_balance: dict[str, float] = field(default_factory=dict)
    leakage: list[dict] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    def to_dict(self) -> dict:
        return self.__dict__.copy()


def profile(df: pd.DataFrame, target: str) -> Profile:
    if target not in df.columns:
        raise DataError(f"Target column {target!r} not in dataset.")
    y = df[target]
    if y.isna().all():
        raise DataError("Target column is empty.")
    kinds = column_kinds(df, target)
    task = task_type(y)
    missing = {c: round(float(v), 4) for c, v in df.isna().mean().items() if v > 0}
    outliers = {}
    for c in kinds["numerical"]:
        x = df[c].dropna()
        q1, q3 = x.quantile([0.25, 0.75])
        iqr = q3 - q1
        if iqr > 0:
            n = int(((x < q1 - 3 * iqr) | (x > q3 + 3 * iqr)).sum())
            if n:
                outliers[c] = n
    p = Profile(rows=len(df), target=target, task=task, kinds=kinds, missing=missing,
                duplicates=int(df.duplicated().sum()), outliers=outliers)
    if task == "classification":
        p.class_balance = {str(k): round(float(v), 4) for k, v in y.value_counts(normalize=True).items()}
        if p.class_balance and min(p.class_balance.values()) < 0.1:
            p.warnings.append("Class imbalance: the smallest class is under 10% of rows.")
    p.leakage = detect_leakage(df, target, kinds, task)
    if p.duplicates:
        p.warnings.append(f"{p.duplicates} duplicate rows.")
    if missing.get(target):
        p.warnings.append("Target has missing values; those rows are dropped for evaluation.")
    return p


def detect_leakage(df: pd.DataFrame, target: str, kinds: dict[str, list[str]], task: str) -> list[dict]:
    """Flag features that almost determine the target on their own (a common sign of leakage)."""
    y = df[target]
    out = []
    for c in kinds["numerical"]:
        pair = df[[c, target]].dropna()
        if len(pair) < 10 or pair[c].nunique() < 2:
            continue
        if task == "regression" or pd.api.types.is_numeric_dtype(y):
            yy = pair[target].astype("category").cat.codes if task == "classification" else pair[target]
            r = abs(np.corrcoef(pair[c], yy)[0, 1])
            if np.isfinite(r) and r > 0.98:
                out.append({"feature": c, "reason": f"|correlation| with target = {r:.3f}"})
    for c in kinds["categorical"] + kinds["numerical"]:
        if task != "classification":
            break
        pair = df[[c, target]].dropna()
        if pair[c].nunique() < 2 or pair[c].nunique() > 0.5 * len(pair):
            continue
        purity = pair.groupby(c)[target].agg(lambda s: s.value_counts(normalize=True).iloc[0])
        weight = pair[c].value_counts(normalize=True)
        score = float((purity * weight.reindex(purity.index)).sum())
        if score > 0.99 and not any(d["feature"] == c for d in out):
            out.append({"feature": c, "reason": f"each value maps to one class ({score:.1%} purity)"})
    if target.lower() in {c.lower() for c in df.columns if c != target}:
        out.append({"feature": target, "reason": "duplicate of target name"})
    return out


def split_xy(df: pd.DataFrame, target: str) -> tuple[pd.DataFrame, pd.Series]:
    d = df.dropna(subset=[target])
    return d.drop(columns=[target]).copy(), d[target].copy()
