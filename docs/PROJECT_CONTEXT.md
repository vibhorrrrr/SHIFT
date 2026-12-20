# Project Context

> Keep this file factual, concise, and current. Do not guess. Update it after inspecting the repository and whenever material project facts change.

## Product
- Name: SHIFT (`shift` package, version 0.1.0)
- Purpose: find where a trained ML model breaks. It profiles a dataset, applies seeded distribution shifts, re-scores the model under each one, ranks the failures and exports a reproducible report.
- Primary users: ML students and practitioners; the hosted demo is shared with a university class.
- Core workflows: pick a bundled example (breast cancer classification, diabetes regression) or upload CSV/Parquet plus a model (`.joblib`/`.pkl` behind a trust gate, `.pt2`, TorchScript) → configure stress families, severities, seed, repeats → watch streamed progress → read the report → download JSON or a CSV zip.
- Current task / immediate objective: see `docs/TASKS.md`.

## Technology
- Frontend: React 19, TypeScript 7, Vite 8, Tailwind 4, Motion 15, Recharts 3, lucide-react, `@vercel/analytics` (hosted only).
- Backend: Python 3.12 (`.python-version`), FastAPI, NumPy, Pandas, SciPy, scikit-learn, joblib; optional torch.
- Database: none. The API is stateless; reports exist only in the response.
- Runtime / package manager: pip (`requirements.txt` core, `requirements-extra.txt` dev/extras); npm in `web/`.
- Deployment target: Vercel project `shift-ml` (https://shift-ml.vercel.app). `api/index.py` is the Python function (maxDuration 300, 2048 MB); static files from `web/dist`. Pushes to `main` auto-deploy.

## Repository map
| Area | Path | Responsibility |
|---|---|---|
| Application entry point | `api.py` (local `uvicorn api:app`), `api/index.py` (Vercel) | Both import `shift.server:app` |
| UI / pages | `web/src/App.tsx`, `web/src/components/{Setup,Running,Results}.tsx` | Three views: setup, live run, report |
| Shared components | `web/src/components/ui.tsx`, `web/src/index.css` | Design primitives and tokens (lab-report style, see `CLAUDE.md`) |
| API / services | `shift/server.py` | `/api/meta`, `/api/profile`, `/api/run` (NDJSON stream), `/api/export`, `/api/jobs*` (local), SPA hosting |
| Engine | `shift/{data,model,scenarios,robustness,analysis,metrics,pipeline,report}.py` | Ingestion, trust gate, scenarios, scoring, statistics, report assembly |
| Data models / schema | `web/src/api.ts` (`Report`, `Meta` types); `shift/report.py` | Report JSON contract |
| Tests | `tests/test_shift.py` | 13 pytest tests (engine, API, job flow, torch export) |
| Configuration | `vercel.json`, `.python-version`, `requirements*.txt`, `.github/workflows/ci.yml` | Deploy, runtime, CI |
| Other front ends | `app.py` (Streamlit fallback), `cli.py` | Alternatives to the web app |

## Architecture and data flow
Browser posts a multipart form to `/api/run` → `shift.pipeline.run(..., progress=cb)` streams NDJSON progress lines and a final report → the UI renders it; downloads are built client-side (JSON) or by `/api/export` (CSV zip). `/api/meta` reports `hosted` (true when `VERCEL` is set) so the UI states honestly what happens to uploads.

## Local development
- Install: `pip install -r requirements.txt -r requirements-extra.txt`; `python examples/make_examples.py`; `cd web && npm install`
- Development: `uvicorn api:app --port 8000`; `cd web && npm run dev` (proxies `/api`)
- Build: `cd web && npm run build` (output committed in `web/dist`)
- Lint: `cd web && npm run lint` (oxlint)
- Type-check: `cd web && npx tsc -b`
- Test: `python -m pytest -q`

## Conventions and decisions
- No LLM or paid APIs, CPU only, zero budget. Every number shown is measured; illustrative graphics are captioned as such.
- Never claim concept drift is detectable from unlabelled data; concept shift is a labelled experiment.
- Pickle models load only after an explicit trust confirmation.
- Frontend design rules live in `CLAUDE.md`; follow them for any UI change.
- Commits carry no AI co-author attribution.

## Known issues and constraints
- Known bugs: none recorded.
- Technical constraints: Vercel functions are stateless (no background jobs; runs stream within one request, 300 s max). Evaluation capped at 20,000 rows. sklearn version differences shift metrics slightly between hosts.
- Analytics: Vercel Web Analytics (cookieless page views, visitors, referrers, countries, devices) must be enabled for the project in the Vercel dashboard; custom events need a paid plan.
- Deferred work: none.

## Update policy
- Keep this document short enough to scan quickly.
- Remove stale details instead of appending endless history.
- Put chronological decision history in `docs/DECISIONS.md` only if a real need emerges.
