"""Model loading behind a small predict/predict_proba interface."""
from __future__ import annotations

import io
import pickle
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

TRUST_WARNING = (
    "Pickle and joblib files can run arbitrary code when loaded. Only load models you created "
    "or obtained from a source you trust."
)


class ModelError(ValueError):
    pass


@dataclass
class LoadedModel:
    estimator: Any
    kind: str  # "sklearn" | "torch"
    feature_names: list[str] | None = None
    classes: list | None = None

    def predict(self, X: pd.DataFrame) -> np.ndarray:
        if self.kind == "torch":
            out = self._torch(X)
            if self.classes is not None:
                return np.asarray(self.classes)[out.argmax(1)] if out.ndim == 2 and out.shape[1] > 1 else np.asarray(self.classes)[(out.ravel() > 0.5).astype(int)]
            return out.ravel()
        return np.asarray(self.estimator.predict(self._align(X)))

    def predict_proba(self, X: pd.DataFrame) -> np.ndarray | None:
        if self.kind == "torch":
            if self.classes is None:
                return None
            out = self._torch(X)
            return out if out.ndim == 2 and out.shape[1] > 1 else np.column_stack([1 - out.ravel(), out.ravel()])
        if hasattr(self.estimator, "predict_proba"):
            try:
                return np.asarray(self.estimator.predict_proba(self._align(X)))
            except (AttributeError, NotImplementedError):
                return None
        return None

    def _align(self, X: pd.DataFrame) -> pd.DataFrame:
        if self.feature_names:
            missing = [c for c in self.feature_names if c not in X.columns]
            if missing:
                raise ModelError(f"Dataset lacks columns the model expects: {missing[:5]}")
            return X[self.feature_names]
        return X

    def _torch(self, X: pd.DataFrame) -> np.ndarray:
        import torch

        Xn = self._align(X).apply(pd.to_numeric, errors="coerce").fillna(0.0).to_numpy(np.float32)
        with torch.no_grad():
            out = self.estimator(torch.from_numpy(Xn))
        return (out[0] if isinstance(out, (tuple, list)) else out).cpu().numpy()


def load_model(source: str | Path | bytes, name: str = "", trusted: bool = False) -> LoadedModel:
    """Load a scikit-learn estimator (.pkl/.joblib), a torch.export program (.pt2) or a TorchScript
    module (.pt/.pth, on PyTorch versions that still ship it).

    Pickle-based files require `trusted=True`; PyTorch formats are loaded without pickle.
    """
    label = (name or str(source)).lower()
    data = source if isinstance(source, (bytes, bytearray)) else _read(source)
    if label.endswith(".pt2"):
        import torch

        try:
            program = torch.export.load(io.BytesIO(data))
        except Exception as e:  # noqa: BLE001
            raise ModelError(f"Not a torch.export program ({e}). Save with torch.export.save(torch.export.export(model, (example,)), path).") from e
        return LoadedModel(program.module(), "torch")
    if label.endswith((".pt", ".pth", ".ts")):
        import torch

        if not hasattr(torch.jit, "load"):
            raise ModelError("This PyTorch version has no TorchScript. Export the model with torch.export and upload the .pt2 file.")
        try:
            module = torch.jit.load(io.BytesIO(data), map_location="cpu").eval()
        except Exception as e:  # noqa: BLE001
            raise ModelError(f"Not a TorchScript module ({e}). Save with torch.jit.script(model).save(path), or use torch.export (.pt2).") from e
        return LoadedModel(module, "torch")
    if not trusted:
        raise ModelError(TRUST_WARNING + " Confirm trust to continue.")
    try:
        if label.endswith(".joblib"):
            import joblib

            est = joblib.load(io.BytesIO(data))
        else:
            est = pickle.loads(data)  # noqa: S301 - explicit user trust required above
    except Exception as e:  # noqa: BLE001
        raise ModelError(f"Could not load model: {e}") from e
    if not hasattr(est, "predict"):
        raise ModelError("Loaded object has no predict() method.")
    names = list(getattr(est, "feature_names_in_", [])) or None
    classes = list(getattr(est, "classes_", [])) or None
    return LoadedModel(est, "sklearn", names, classes)


def _read(path: str | Path) -> bytes:
    p = Path(path)
    if not p.exists():
        raise ModelError(f"Model file not found: {p}")
    return p.read_bytes()
