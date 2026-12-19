# SHIFT: autonomous ML model stress testing

[![CI](https://github.com/vibhorrrrr/SHIFT/actions/workflows/ci.yml/badge.svg)](https://github.com/vibhorrrrr/SHIFT/actions/workflows/ci.yml)

SHIFT finds where a trained model breaks. Give it a dataset and a model; it profiles the data, generates controlled distribution shifts, re-evaluates the model under each one, ranks the failures, and exports a reproducible report.

Local-first: CPU only, no external APIs, no LLM calls, works offline once dependencies are installed.

## Quick start

```bash
pip install -r requirements.txt
python examples/make_examples.py      # builds two example models from datasets bundled with scikit-learn
streamlit run app.py                  # http://localhost:8501
```

The app opens on a ready-to-run example (breast cancer classification; diabetes regression is one click away). Upload your own CSV/Parquet and a scikit-learn model (`.joblib`/`.pkl`) or a PyTorch model exported with `torch.export` (`.pt2`; TorchScript `.pt` also works on PyTorch versions that still include it).

Also available:

```bash
python cli.py examples/diabetes_test.csv examples/diabetes_model.joblib --target progression --trust
uvicorn api:app --port 8001           # POST /stress-test (multipart: dataset, model_file, target, trust_model)
python -m pytest -q                   # 12 tests
```

## What it does

| Step | Details |
|---|---|
| **Ingestion** | CSV/Parquet; numerical, categorical and timestamp columns; target and task detection; missing values, duplicates, outliers (3×IQR), class imbalance, and leakage flags (near-perfect correlation or class purity) |
| **Model loading** | scikit-learn estimators and pipelines; PyTorch `torch.export` programs and TorchScript modules, both loaded without pickle. Pickle/joblib files are refused unless the user explicitly confirms trust, because they can execute code |
| **Baseline** | Classification: accuracy, precision, recall, F1, ROC-AUC, confusion matrix. Regression: MAE, RMSE, R² |
| **Scenarios** | Missing values, Gaussian noise, mean shift, scale/unit shift, outliers, categorical swaps, unseen categories, class-prior shift, removal of the most important features, subgroup over-representation, and a temporal split when a timestamp exists. Three severity levels; values stay within realistic bounds (observed ranges, integer columns stay integer) |
| **Robustness** | Every scenario is scored; relative degradation of the primary metric (F1 or RMSE) is ranked. A scenario that makes the model raise is recorded as a failure, with the error |
| **Analysis** | Permutation and noise sensitivity per feature; subgroup gaps (categorical values and numerical quartiles); covariate shift tests (KS, chi-square with Bonferroni correction, PSI, domain-classifier AUC); a labelled concept-shift experiment; calibration (ECE, Brier, reliability curve); confidence vs accuracy under shift; counterfactual-style single-feature perturbations |
| **Report** | Baseline, every scenario, worst conditions, vulnerable subgroups, sensitivity, statistical findings, mitigations triggered by specific findings, and reproducibility data (seed, dataset SHA-256, library versions, configuration, timings). JSON or a CSV bundle |

## Honesty rules built in

- Every scenario is labelled **synthetic** (a generated perturbation of the evaluation data) or **observed** (the temporal split, or an uploaded reference dataset).
- Concept drift is never "detected" from unlabeled data. The concept-shift result is an experiment with changed labels, and the report states that feature-only tests cannot see it.
- Mitigations are rules tied to measured results (for example, "fails on missing values: add imputation"), not generated text.
- Scenarios never modify the original dataset; scenarios run on the evaluation data only, so no training data is involved.

## Example results (from the bundled examples, seed 42)

| Model | Baseline | Worst findings |
|---|---|---|
| Random forest, breast cancer (171 held-out rows) | F1 0.954 | Doubling feature scales drops F1 to 0; a 1-std covariate shift costs 82%; mid-sized tumours (mean perimeter 87–104) are the hardest subgroup at 83% accuracy vs 94% overall |
| Gradient boosting, diabetes (133 held-out rows) | RMSE 55.5 | The model raises on any missing value; scale shifts raise RMSE by up to 184% |

These come from running the tool; rerun `python cli.py ...` to reproduce them.

## Layout

```
shift/data.py        ingestion, profiling, leakage checks
shift/model.py       model loading (trust gate), predict / predict_proba wrapper
shift/metrics.py     task metrics and degradation
shift/scenarios.py   scenario generators (seeded, non-mutating)
shift/robustness.py  scenario runs, sensitivity, subgroups
shift/analysis.py    shift tests, concept-shift experiment, calibration, confidence, counterfactuals
shift/pipeline.py    end-to-end run with recorded configuration
shift/report.py      report, mitigations, JSON / CSV export
app.py · cli.py · api.py · tests/ · examples/
```

## Limits

- Models must accept the dataset's columns as a DataFrame (scikit-learn pipelines are ideal). PyTorch models receive numeric columns only, with non-numeric values set to 0.
- Evaluation is capped at 20,000 sampled rows to keep CPU runs fast; feature sensitivity dominates run time on wide datasets (about 50 s for the 30-feature example).
- Synthetic shifts approximate real ones; they do not replace monitoring of production data.
