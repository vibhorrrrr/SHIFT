"""Minimal HTTP API for automation. Run: uvicorn api:app --port 8001"""
from __future__ import annotations

import json

from fastapi import FastAPI, File, Form, HTTPException, UploadFile

from shift import data, model, pipeline, report

app = FastAPI(title="SHIFT", version="0.1.0")


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/stress-test")
async def stress_test(dataset: UploadFile = File(...), model_file: UploadFile = File(...), target: str = Form(...),
                      seed: int = Form(42), trust_model: bool = Form(False)) -> dict:
    """Upload a dataset and a model; returns the full JSON report. Pickle models need trust_model=true."""
    try:
        df = data.load_dataset(await dataset.read(), dataset.filename)
        m = model.load_model(await model_file.read(), model_file.filename or "", trusted=trust_model)
        r = pipeline.run(df, m, pipeline.Config(target=target, seed=seed, sensitivity_repeats=3))
    except (data.DataError, model.ModelError) as e:
        raise HTTPException(400, str(e)) from e
    return json.loads(report.to_json(r))
