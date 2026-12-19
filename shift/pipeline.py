"""End-to-end run: profile -> baseline -> scenarios -> robustness -> analysis -> report."""
from __future__ import annotations

import platform
import time
from dataclasses import asdict, dataclass, field
from typing import Callable

import numpy as np
import pandas as pd

from . import __version__, analysis, data, robustness, scenarios
from .metrics import PRIMARY
from .model import LoadedModel


@dataclass
class Config:
    target: str
    seed: int = 42
    families: list[str] | None = None
    levels: tuple[str, ...] = ("low", "medium", "high")
    sensitivity_repeats: int = 5
    max_rows: int = 20_000  # evaluation sample cap, keeps CPU runs fast


@dataclass
class Results:
    config: dict
    profile: dict
    baseline: dict
    scenarios: pd.DataFrame
    sensitivity: pd.DataFrame
    subgroups: pd.DataFrame
    covariate: dict
    concept: dict | None
    calibration: dict | None
    confidence: pd.DataFrame
    counterfactuals: pd.DataFrame
    reproducibility: dict
    observed_shift: dict | None = None
    timings: dict = field(default_factory=dict)


def run(df: pd.DataFrame, model: LoadedModel, cfg: Config, reference: pd.DataFrame | None = None,
        progress: Callable[[str, float, str], None] | None = None) -> Results:
    """`progress(stage, fraction, detail)` is called as the run advances (used by the web UI)."""
    t0 = time.perf_counter()
    say = progress or (lambda *_: None)
    say("profile", 0.02, "Profiling the dataset")
    prof = data.profile(df, cfg.target)
    X, y = data.split_xy(df, cfg.target)
    if len(X) > cfg.max_rows:
        idx = np.random.default_rng(cfg.seed).choice(len(X), cfg.max_rows, replace=False)
        X, y = X.iloc[idx].reset_index(drop=True), y.iloc[idx].reset_index(drop=True)
    else:
        X, y = X.reset_index(drop=True), y.reset_index(drop=True)
    task, kinds = prof.task, prof.kinds
    timings = {}

    say("baseline", 0.06, "Scoring the untouched evaluation set")
    base = robustness.score(model, task, X, y)
    timings["baseline"] = time.perf_counter() - t0
    say("sensitivity", 0.1, "Permuting features one at a time")
    sens = robustness.feature_sensitivity(model, task, X, y, kinds, cfg.seed, cfg.sensitivity_repeats,
                                          lambda i, n, f: say("sensitivity", 0.1 + 0.35 * i / n, f"Permuting {f}"))
    timings["sensitivity"] = time.perf_counter() - t0
    scen = scenarios.generate(X, y, kinds, task, cfg.seed, cfg.families, cfg.levels)
    if not cfg.families or "feature_removal" in cfg.families:
        scen += robustness.removal_scenarios(X, y, kinds, sens)
    table = robustness.run_scenarios(model, task, base, scen, lambda i, n, sid: say("scenarios", 0.45 + 0.3 * i / n, f"Scenario {i}/{n}: {sid}"))
    timings["scenarios"] = time.perf_counter() - t0
    say("analysis", 0.76, "Measuring subgroups and running shift tests")
    groups = robustness.vulnerable_subgroups(model, task, X, y, kinds)

    worst_numeric = next((s for s in scen if s.family == "mean_shift" and s.severity == "medium"), None) or (scen[0] if scen else None)
    cov = analysis.covariate_shift(X, worst_numeric.X, kinds, cfg.seed) if worst_numeric is not None else {}
    cov["compared_with"] = worst_numeric.id if worst_numeric is not None else None
    observed = None
    if reference is not None:
        Xr, _ = data.split_xy(reference, cfg.target) if cfg.target in reference.columns else (reference, None)
        observed = analysis.covariate_shift(Xr, X, kinds, cfg.seed)
        observed["kind"] = "observed"
    temporal = next((s for s in scen if s.family == "temporal"), None)
    if temporal is not None and observed is None:
        t = pd.to_datetime(X[temporal.params["column"]], errors="coerce", format="mixed")
        earlier = X[(t < pd.Timestamp(temporal.params["cutoff"])).to_numpy()]
        observed = analysis.covariate_shift(earlier, temporal.X, kinds, cfg.seed)
        observed["kind"] = "observed (temporal: earlier 70% vs latest 30% of rows)"
    top = sens["feature"].iloc[0] if len(sens) else None
    concept = analysis.concept_shift_experiment(model, task, X, y, kinds, top, cfg.seed) if top else None
    calib = analysis.calibration(model, X, y) if task == "classification" else None
    conf = analysis.confidence_under_shift(model, [("baseline", X, y)] + [(s.id, s.X, s.y) for s in scen]) if task == "classification" else pd.DataFrame()
    say("analysis", 0.9, "Searching counterfactual perturbations")
    cf = analysis.counterfactuals(model, task, X, kinds, cfg.seed)
    timings["total"] = time.perf_counter() - t0
    say("report", 0.98, "Assembling the report")

    repro = {"shift_version": __version__, "python": platform.python_version(), "seed": cfg.seed,
             "dataset_sha256": data.dataset_hash(df), "evaluation_rows": len(X), "model_type": type(model.estimator).__name__,
             "libraries": _versions(), "primary_metric": PRIMARY[task]}
    return Results(asdict(cfg), prof.to_dict(), base, table, sens, groups, cov, concept, calib, conf, cf, repro, observed, timings)


def _versions() -> dict:
    import scipy
    import sklearn

    return {"numpy": np.__version__, "pandas": pd.__version__, "scipy": scipy.__version__, "scikit-learn": sklearn.__version__}
