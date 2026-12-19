"""Report assembly, rule-based mitigation advice, JSON and CSV export."""
from __future__ import annotations

import io
import json
import math
import zipfile

import numpy as np
import pandas as pd

from .metrics import PRIMARY
from .pipeline import Results


def mitigations(r: Results) -> list[str]:
    """Advice triggered by specific findings; nothing is suggested without evidence in the results."""
    tips: list[str] = []
    s = r.scenarios
    crashed = s[s["error"] != ""]
    for fam in crashed["family"].unique():
        err = crashed[crashed["family"] == fam]["error"].iloc[0]
        if fam == "missing_values":
            tips.append(f"The model fails on missing values ({err}). Add imputation to the pipeline, or validate inputs before prediction.")
        elif fam == "unseen_category":
            tips.append(f"The model fails on unseen categories ({err}). Use OneHotEncoder(handle_unknown='ignore') or map rare values to an 'other' bucket.")
        else:
            tips.append(f"Scenario family {fam!r} makes the model raise ({err}). Add input validation for this case.")
    ok = s[np.isfinite(s["degradation"])]
    def worst(fam):
        x = ok[ok["family"] == fam]["degradation"]
        return float(x.max()) if len(x) else 0.0
    if worst("missing_values") > 0.1:
        tips.append("Missing values cost over 10% of the primary metric. Train with missing-value augmentation or a model that handles NaN natively.")
    if max(worst("numeric_noise"), worst("outliers")) > 0.1:
        tips.append("Noise or outliers cost over 10%. Consider robust scaling, winsorising inputs at training-set quantiles, or noise augmentation during training.")
    if max(worst("mean_shift"), worst("scale_shift")) > 0.1:
        tips.append("Covariate or unit shifts cost over 10%. Monitor feature distributions in production (KS/PSI, domain classifier) and alert on drift; check unit conventions at ingestion.")
    if worst("class_prior") > 0.1:
        tips.append("Performance is sensitive to class proportions. Re-tune the decision threshold for the expected prior, or recalibrate on recent data.")
    if worst("feature_removal") > 0.2:
        feats = ok[(ok["family"] == "feature_removal") & (ok["degradation"] > 0.2)]["scenario"].str.split(":").str[1].tolist()
        tips.append(f"Losing {', '.join(feats)} costs over 20%. Add fallbacks for these inputs or reduce reliance through regularisation or feature redundancy.")
    if len(r.subgroups) and r.subgroups["gap"].iloc[0] > 0.1:
        g = r.subgroups.iloc[0]
        tips.append(f"Subgroup {g['column']} = {g['group']} is {g['gap']:.0%} worse than overall. Collect more data for it, re-weight training, or report per-group metrics.")
    if r.calibration and r.calibration["ece"] > 0.05:
        tips.append(f"Probabilities are miscalibrated (ECE {r.calibration['ece']:.3f}). Apply Platt scaling or isotonic calibration (CalibratedClassifierCV).")
    if len(r.confidence) and (r.confidence["overconfidence"] > 0.15).any():
        tips.append("Under some shifts the model stays confident while accuracy drops. Do not use raw confidence as a reliability signal; add drift detection or abstention.")
    if r.concept and r.concept["degradation"] > 0.1:
        tips.append("A changed feature-target relationship degrades the model without any change in features. Keep a stream of labelled production data to detect concept drift.")
    if r.profile.get("leakage"):
        tips.append("Possible leakage: " + "; ".join(f"{d['feature']} ({d['reason']})" for d in r.profile["leakage"]) + ". Verify these features are available at prediction time.")
    return tips or ["No scenario degraded the primary metric by more than 10%. Keep the stress suite in CI to catch regressions."]


def _clean(o):
    if isinstance(o, dict):
        return {str(k): _clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [_clean(v) for v in o]
    if isinstance(o, (np.floating, float)):
        return None if not math.isfinite(float(o)) else float(o)
    if isinstance(o, np.integer):
        return int(o)
    if isinstance(o, np.bool_):
        return bool(o)
    if isinstance(o, pd.DataFrame):
        return _clean(o.to_dict(orient="records"))
    return o


def build(r: Results) -> dict:
    metric = PRIMARY[r.profile["task"]]
    s = r.scenarios
    return _clean({
        "summary": {"task": r.profile["task"], "primary_metric": metric, "baseline": r.baseline[metric],
                    "scenarios_tested": len(s), "scenarios_failing_over_10pct": int((s["degradation"] > 0.1).sum()),
                    "scenarios_that_crash_the_model": int((s["error"] != "").sum())},
        "baseline": r.baseline,
        "dataset_profile": r.profile,
        "scenarios": s,
        "worst_conditions": s.head(5),
        "vulnerable_subgroups": r.subgroups.head(10) if len(r.subgroups) else [],
        "feature_sensitivity": r.sensitivity,
        "statistical_findings": {"synthetic_covariate_shift": r.covariate, "observed_shift": r.observed_shift,
                                 "concept_shift_experiment": r.concept, "calibration": r.calibration,
                                 "confidence_under_shift": r.confidence, "counterfactuals": r.counterfactuals},
        "mitigations": mitigations(r),
        "reproducibility": {**r.reproducibility, "config": r.config, "timings_seconds": r.timings},
        "notes": ["Scenarios marked 'synthetic' are generated perturbations of the evaluation data, not observed production shifts.",
                  "Concept drift cannot be detected from unlabeled data; the concept shift result is a labelled experiment."],
    })


def to_json(r: Results) -> str:
    return json.dumps(build(r), indent=2, default=str)


def to_csv_zip(r: Results) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, df in {"scenarios": r.scenarios, "feature_sensitivity": r.sensitivity, "subgroups": r.subgroups,
                         "counterfactuals": r.counterfactuals, "confidence": r.confidence}.items():
            if isinstance(df, pd.DataFrame) and len(df):
                z.writestr(f"{name}.csv", df.to_csv(index=False))
        z.writestr("report.json", to_json(r))
    return buf.getvalue()
