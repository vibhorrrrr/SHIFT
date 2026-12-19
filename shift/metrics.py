"""Task-appropriate metrics."""
from __future__ import annotations

import numpy as np
from sklearn import metrics as m


def evaluate(task: str, y_true, y_pred, proba: np.ndarray | None = None, classes: list | None = None) -> dict:
    y_true = np.asarray(y_true)
    y_pred = np.asarray(y_pred)
    if task == "regression":
        return {"mae": float(m.mean_absolute_error(y_true, y_pred)),
                "rmse": float(np.sqrt(m.mean_squared_error(y_true, y_pred))),
                "r2": float(m.r2_score(y_true, y_pred)) if len(y_true) > 1 else float("nan")}
    labels = sorted(set(y_true.tolist()) | set(y_pred.tolist()), key=str)
    avg = "binary" if len(labels) == 2 else "macro"
    pos = labels[-1] if avg == "binary" else None
    kw = {"average": avg, "zero_division": 0, **({"pos_label": pos} if pos is not None else {})}
    out = {"accuracy": float(m.accuracy_score(y_true, y_pred)),
           "precision": float(m.precision_score(y_true, y_pred, **kw)),
           "recall": float(m.recall_score(y_true, y_pred, **kw)),
           "f1": float(m.f1_score(y_true, y_pred, **kw)),
           "confusion_matrix": {"labels": [str(l) for l in labels], "matrix": m.confusion_matrix(y_true, y_pred, labels=labels).tolist()}}
    if proba is not None and classes is not None and len(set(y_true.tolist())) > 1:
        try:
            if proba.shape[1] == 2:
                out["roc_auc"] = float(m.roc_auc_score(y_true == classes[1], proba[:, 1]))
            else:
                out["roc_auc"] = float(m.roc_auc_score(y_true, proba, multi_class="ovr", labels=classes))
        except ValueError:
            pass
    return out


PRIMARY = {"classification": "f1", "regression": "rmse"}
HIGHER_IS_BETTER = {"accuracy": True, "precision": True, "recall": True, "f1": True, "roc_auc": True, "r2": True, "mae": False, "rmse": False}


def degradation(metric: str, base: float, value: float) -> float:
    """Relative change in the bad direction: 0.2 means 20% worse than baseline (negative = better)."""
    if base == 0 or not np.isfinite(base) or not np.isfinite(value):
        return float(abs(value - base)) if np.isfinite(value) else float("inf")
    rel = (base - value) / abs(base)
    return float(rel if HIGHER_IS_BETTER[metric] else -rel)
