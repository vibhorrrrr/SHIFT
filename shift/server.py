"""HTTP API and web UI host. Run: uvicorn api:app --port 8000  (UI at http://localhost:8000)

Stateless by design so it also runs on serverless hosts: POST /api/run streams progress as
newline-delimited JSON and ends with the full report; /api/export turns a report into a CSV bundle.
"""
from __future__ import annotations

import json
import os
import queue
import tempfile
import threading
import time
import uuid
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi import Body
from fastapi.responses import FileResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles

from shift import data, model, pipeline, report
from shift.scenarios import GENERATORS

ROOT = Path(__file__).resolve().parent.parent
EXAMPLES = {
    "breast_cancer": {"title": "Breast cancer", "task": "classification", "target": "diagnosis",
                      "blurb": "Random forest on 30 tumour measurements · 171 held-out rows"},
    "diabetes": {"title": "Diabetes progression", "task": "regression", "target": "progression",
                 "blurb": "Gradient boosting on 10 clinical features · 133 held-out rows"},
}
FAMILIES = list(GENERATORS) + ["feature_removal", "subgroup_shift", "temporal"]
JOBS: dict[str, dict] = {}
app = FastAPI(title="SHIFT", version="0.2.0")


def _examples_dir() -> Path:
    """Bundled examples are built on first use; read-only hosts build them in a temp directory."""
    d = ROOT / "examples"
    if (d / "breast_cancer_test.csv").exists():
        return d
    try:
        probe = d / ".write-test"
        probe.touch(); probe.unlink()
        return d
    except OSError:
        t = Path(os.environ.get("SHIFT_EXAMPLES_DIR", Path(tempfile.gettempdir()) / "shift-examples"))
        t.mkdir(parents=True, exist_ok=True)
        return t


def _example(name: str):
    if name not in EXAMPLES:
        raise HTTPException(404, f"Unknown example {name!r}")
    ex = _examples_dir()
    if not (ex / f"{name}_test.csv").exists():
        from examples.make_examples import build
        build(ex)
    return data.load_dataset(ex / f"{name}_test.csv"), model.load_model(ex / f"{name}_model.joblib", trusted=True)


async def _inputs(example: str | None, dataset: UploadFile | None, model_file: UploadFile | None, trust: bool, need_model: bool = True):
    if example:
        return _example(example)
    if dataset is None:
        raise HTTPException(400, "Choose an example or upload a dataset.")
    df = data.load_dataset(await dataset.read(), dataset.filename)
    m = None
    if need_model:
        if model_file is None:
            raise HTTPException(400, "Upload a model file.")
        m = model.load_model(await model_file.read(), model_file.filename or "", trusted=trust)
    return df, m


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "version": app.version}


@app.get("/api/meta")
def meta() -> dict:
    return {"examples": EXAMPLES, "families": FAMILIES, "levels": ["low", "medium", "high"], "trust_warning": model.TRUST_WARNING,
            "hosted": bool(os.environ.get("VERCEL") or os.environ.get("SHIFT_HOSTED"))}


@app.post("/api/profile")
async def profile(example: str | None = Form(None), dataset: UploadFile | None = File(None), target: str | None = Form(None)) -> dict:
    try:
        df, _ = await _inputs(example, dataset, None, False, need_model=False)
        tgt = target or (EXAMPLES[example]["target"] if example else data.guess_target(df))
        p = data.profile(df, tgt)
    except data.DataError as e:
        raise HTTPException(400, str(e)) from e
    return {"profile": json.loads(json.dumps(p.to_dict(), default=str)), "columns": list(df.columns),
            "preview": json.loads(df.head(8).to_json(orient="records"))}


def _config(target: str, seed: int, families: str, levels: str, repeats: int) -> pipeline.Config:
    return pipeline.Config(target=target, seed=seed, families=json.loads(families) or None,
                           levels=tuple(json.loads(levels)) or ("medium",), sensitivity_repeats=max(1, min(repeats, 10)))


@app.post("/api/run")
async def run_stream(example: str | None = Form(None), dataset: UploadFile | None = File(None), model_file: UploadFile | None = File(None),
                     target: str = Form(...), seed: int = Form(42), families: str = Form("[]"), levels: str = Form('["low","medium","high"]'),
                     repeats: int = Form(3), trust_model: bool = Form(False)):
    """Runs the stress test and streams NDJSON: progress events, then {"type": "result", "report": ...}."""
    try:
        df, m = await _inputs(example, dataset, model_file, trust_model)
        cfg = _config(target, seed, families, levels, repeats)
        data.profile(df, target)
    except (data.DataError, model.ModelError, ValueError) as e:
        raise HTTPException(400, str(e)) from e
    q: queue.Queue = queue.Queue()

    def work() -> None:
        try:
            r = pipeline.run(df, m, cfg, progress=lambda st, f, d: q.put({"type": "progress", "stage": st, "progress": round(f, 3), "detail": d}))
            q.put({"type": "result", "report": json.loads(report.to_json(r))})
        except Exception as e:  # noqa: BLE001
            q.put({"type": "error", "error": f"{type(e).__name__}: {e}"})
        q.put(None)

    threading.Thread(target=work, daemon=True).start()

    def events():
        t0 = time.time()
        while True:
            try:
                item = q.get(timeout=10)
            except queue.Empty:
                yield json.dumps({"type": "heartbeat", "elapsed": round(time.time() - t0, 1)}) + "\n"
                continue
            if item is None:
                return
            item["elapsed"] = round(time.time() - t0, 1)
            yield json.dumps(item) + "\n"

    return StreamingResponse(events(), media_type="application/x-ndjson", headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})


@app.post("/api/export")
def export_zip(rep: dict = Body(...)) -> Response:
    """CSV bundle built from a report, so downloads need no server-side state."""
    import io
    import zipfile

    import pandas as pd

    tables = {"scenarios": rep.get("scenarios"), "feature_sensitivity": rep.get("feature_sensitivity"), "subgroups": rep.get("vulnerable_subgroups"),
              "counterfactuals": (rep.get("statistical_findings") or {}).get("counterfactuals"),
              "confidence": (rep.get("statistical_findings") or {}).get("confidence_under_shift")}
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, rows in tables.items():
            if rows:
                z.writestr(f"{name}.csv", pd.DataFrame(rows).to_csv(index=False))
        z.writestr("report.json", json.dumps(rep, indent=2))
    return Response(buf.getvalue(), media_type="application/zip", headers={"Content-Disposition": "attachment; filename=shift_report.zip"})


@app.post("/api/jobs")
async def create_job(example: str | None = Form(None), dataset: UploadFile | None = File(None), model_file: UploadFile | None = File(None),
                     target: str = Form(...), seed: int = Form(42), families: str = Form("[]"), levels: str = Form('["low","medium","high"]'),
                     repeats: int = Form(3), trust_model: bool = Form(False)) -> dict:
    try:
        df, m = await _inputs(example, dataset, model_file, trust_model)
        fams = json.loads(families) or None
        lv = tuple(json.loads(levels)) or ("medium",)
        cfg = pipeline.Config(target=target, seed=seed, families=fams, levels=lv, sensitivity_repeats=max(1, min(repeats, 10)))
        data.profile(df, target)
    except (data.DataError, model.ModelError, ValueError) as e:
        raise HTTPException(400, str(e)) from e
    jid = uuid.uuid4().hex[:12]
    JOBS[jid] = {"id": jid, "status": "running", "stage": "queued", "progress": 0.0, "detail": "Queued", "started": time.time(), "error": None, "result": None}

    def work() -> None:
        job = JOBS[jid]
        try:
            r = pipeline.run(df, m, cfg, progress=lambda st, f, d: job.update(stage=st, progress=round(f, 3), detail=d))
            job["_results"] = r
            job["result"] = json.loads(report.to_json(r))
            job.update(status="done", stage="done", progress=1.0, detail="Complete")
        except Exception as e:  # noqa: BLE001
            job.update(status="error", error=f"{type(e).__name__}: {e}")

    threading.Thread(target=work, daemon=True).start()
    return {"id": jid}


@app.get("/api/jobs/{jid}")
def job(jid: str) -> dict:
    j = JOBS.get(jid)
    if not j:
        raise HTTPException(404, "Unknown job")
    return {k: v for k, v in j.items() if not k.startswith("_")} | {"elapsed": round(time.time() - j["started"], 1)}


@app.get("/api/jobs/{jid}/report.{fmt}")
def export(jid: str, fmt: str):
    j = JOBS.get(jid)
    if not j or j["status"] != "done":
        raise HTTPException(404, "Report not ready")
    if fmt == "json":
        return Response(report.to_json(j["_results"]), media_type="application/json", headers={"Content-Disposition": "attachment; filename=shift_report.json"})
    if fmt == "zip":
        return Response(report.to_csv_zip(j["_results"]), media_type="application/zip", headers={"Content-Disposition": "attachment; filename=shift_report.zip"})
    raise HTTPException(400, "Use json or zip")


@app.post("/stress-test")
async def stress_test(dataset: UploadFile = File(...), model_file: UploadFile = File(...), target: str = Form(...),
                      seed: int = Form(42), trust_model: bool = Form(False)) -> dict:
    """Synchronous one-shot run for scripts: returns the full JSON report."""
    try:
        df = data.load_dataset(await dataset.read(), dataset.filename)
        m = model.load_model(await model_file.read(), model_file.filename or "", trusted=trust_model)
        r = pipeline.run(df, m, pipeline.Config(target=target, seed=seed, sensitivity_repeats=3))
    except (data.DataError, model.ModelError) as e:
        raise HTTPException(400, str(e)) from e
    return json.loads(report.to_json(r))


DIST = ROOT / "web" / "dist"
if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/{path:path}")
    def spa(path: str):
        f = DIST / path
        return FileResponse(f if path and f.is_file() else DIST / "index.html")
