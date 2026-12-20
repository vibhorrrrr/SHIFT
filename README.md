# SHIFT: autonomous ML model stress testing

[![CI](https://github.com/vibhorrrrr/SHIFT/actions/workflows/ci.yml/badge.svg)](https://github.com/vibhorrrrr/SHIFT/actions/workflows/ci.yml)

SHIFT finds where a trained model breaks. Give it a dataset and a model; it profiles the data, generates controlled distribution shifts, re-evaluates the model under each one, ranks the failures, and exports a reproducible report.

Local-first: CPU only, no external APIs, no LLM calls, works offline once dependencies are installed.

### [▶ Try the live demo](https://shift-ml.vercel.app) · runs the bundled examples or your own files

![SHIFT results: the verdict with a breaking-point stamp, headline numbers, ranked failures and stress map](docs/results.webp)

The interface is set like a printed lab report: warm paper, black ink, one vermilion for failure, serif headings, numbered sections and figures, and a colophon with everything needed to reproduce the run.

## Quick start

```bash
pip install -r requirements.txt -r requirements-extra.txt
python examples/make_examples.py      # two example models from datasets bundled with scikit-learn
uvicorn api:app --port 8000           # web app at http://localhost:8000
```

The built web app ships in `web/dist`, so Python is all you need. Pick a bundled example (breast cancer classification or diabetes regression) or upload your own CSV/Parquet with a scikit-learn model (`.joblib`/`.pkl`) or a PyTorch model exported with `torch.export` (`.pt2`; TorchScript `.pt` also works on PyTorch versions that still include it).

| Pick a model | Live progress |
|---|---|
| ![Setup: seismograph hero, specimen choice and stress protocol](docs/setup.webp) | ![Running: a trace drawn as real progress streams from the engine, with timed pipeline stages](docs/running.webp) |
| **Ranked failures and stress map (red ink density)** | **Covariate shift tests** |
| ![Ranked failures and a family by severity heatmap](docs/results-ranked.webp) | ![Domain-classifier AUC and per-feature KS tests](docs/shift-tests.webp) |
| **Vulnerable subgroups** | **Recommendations and colophon** |
| ![Subgroup accuracy gaps](docs/subgroups.webp) | ![Rule-based recommendations and reproducibility colophon](docs/mitigations.webp) |

**On a phone.** The layout is mobile-first: nothing scrolls sideways or gets cut off, down to 360 px wide.

<p>
  <img src="docs/m-setup.webp" alt="SHIFT on a phone: setup" width="23%" />
  <img src="docs/m-running.webp" alt="SHIFT on a phone: live progress" width="23%" />
  <img src="docs/m-results.webp" alt="SHIFT on a phone: breaking point and headline numbers" width="23%" />
  <img src="docs/m-map.webp" alt="SHIFT on a phone: ranked failures and stress map" width="23%" />
</p>

Also available:

```bash
streamlit run app.py                  # the simpler Streamlit interface
python cli.py examples/diabetes_test.csv examples/diabetes_model.joblib --target progression --trust
python -m pytest -q                   # 13 tests
```

Frontend development (React, Vite, Tailwind, Motion; design rules in `CLAUDE.md`): `cd web && npm install && npm run dev` (proxies `/api` to port 8000); `npm run build` refreshes `web/dist`.

**API.** `GET /api/meta`, `POST /api/profile`, `POST /api/run` (streams progress as newline-delimited JSON, then the report), `POST /api/export` (CSV bundle from a report), background `POST /api/jobs` + `GET /api/jobs/{id}` for local use, and a one-shot `POST /stress-test`.

**Deployment.** The live demo runs on Vercel: the built web app is served statically and `api/index.py` runs the same FastAPI app as a Python function (see `vercel.json`). Runs are stateless, so nothing is stored between requests. Results on the demo can differ slightly from a local run because the example models are trained with the host's library versions. The hosted demo also counts anonymous page views with Vercel Web Analytics (no cookies, no personal data); uploads are processed in memory and never stored, and running locally collects nothing. For private data, run SHIFT locally.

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
web/                 React app (Vite, Tailwind, Motion, Recharts), built into web/dist
api.py               FastAPI: background jobs, reports, serves the web app
app.py · cli.py · tests/ · examples/
```

## Limits

- Models must accept the dataset's columns as a DataFrame (scikit-learn pipelines are ideal). PyTorch models receive numeric columns only, with non-numeric values set to 0.
- Evaluation is capped at 20,000 sampled rows to keep CPU runs fast; feature sensitivity dominates run time on wide datasets. The 30-feature example takes about 18 s on the live demo and 50 s on a laptop CPU.
- Synthetic shifts approximate real ones; they do not replace monitoring of production data.
