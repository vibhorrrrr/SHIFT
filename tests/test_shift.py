import json
import pickle

import numpy as np
import pandas as pd
import pytest
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LinearRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder

from shift import analysis, data, model, pipeline, report, scenarios
from shift.metrics import degradation


@pytest.fixture(scope="module")
def mixed():
    """Classification data with numerical, categorical and timestamp columns, and a pipeline that handles NaN."""
    rng = np.random.default_rng(0)
    n = 600
    df = pd.DataFrame({
        "age": rng.integers(18, 80, n),
        "income": rng.normal(50, 15, n),
        "city": rng.choice(["a", "b", "c"], n, p=[0.5, 0.3, 0.2]),
        "when": pd.date_range("2024-01-01", periods=n, freq="D").astype(str),
    })
    df["label"] = ((df["income"] + (df["city"] == "a") * 10 + rng.normal(0, 5, n)) > 55).astype(int)
    pre = ColumnTransformer([("num", SimpleImputer(), ["age", "income"]),
                             ("cat", make_pipeline(SimpleImputer(strategy="most_frequent"), OneHotEncoder(handle_unknown="ignore")), ["city"])])
    est = make_pipeline(pre, RandomForestClassifier(n_estimators=50, random_state=0)).fit(df[["age", "income", "city"]], df["label"])
    return df, model.LoadedModel(est, "sklearn", ["age", "income", "city"], list(est.classes_))


def test_profile_kinds_task_and_target(mixed):
    df, _ = mixed
    p = data.profile(df, "label")
    assert p.task == "classification"
    assert p.kinds == {"numerical": ["age", "income"], "categorical": ["city"], "datetime": ["when"]}
    assert data.guess_target(df) == "label"
    assert data.task_type(pd.Series(np.linspace(0, 1, 100))) == "regression"


def test_leakage_flags_a_copy_of_the_target(mixed):
    df, _ = mixed
    leaky = df.assign(leak=df["label"] * 2 + 1)
    assert any(d["feature"] == "leak" for d in data.profile(leaky, "label").leakage)
    assert not data.profile(df, "label").leakage


def test_scenarios_do_not_mutate_and_are_reproducible(mixed):
    df, _ = mixed
    X, y = data.split_xy(df, "label")
    kinds = data.column_kinds(df, "label")
    before = X.copy()
    a = scenarios.generate(X, y, kinds, "classification", seed=7)
    b = scenarios.generate(X, y, kinds, "classification", seed=7)
    pd.testing.assert_frame_equal(X, before)
    assert [s.id for s in a] == [s.id for s in b]
    for sa, sb in zip(a, b):
        pd.testing.assert_frame_equal(sa.X, sb.X)
    fams = {s.family for s in a}
    assert {"missing_values", "numeric_noise", "categorical_swap", "class_prior", "subgroup_shift", "temporal"} <= fams
    assert {s.kind for s in a if s.family == "temporal"} == {"observed"}


def test_noise_respects_observed_range_and_integer_type(mixed):
    df, _ = mixed
    X, y = data.split_xy(df, "label")
    Xs, *_ = scenarios.numeric_noise(X, y, data.column_kinds(df, "label"), np.random.default_rng(1), "high")
    assert Xs["age"].between(X["age"].min(), X["age"].max()).all()
    assert np.allclose(Xs["age"], np.round(Xs["age"]))


def test_degradation_direction():
    assert degradation("f1", 0.8, 0.6) == pytest.approx(0.25)
    assert degradation("rmse", 10, 12) == pytest.approx(0.2)
    assert degradation("rmse", 10, 8) < 0


def test_covariate_shift_detects_shift_and_not_noise(mixed):
    df, _ = mixed
    X, y = data.split_xy(df, "label")
    kinds = data.column_kinds(df, "label")
    rng = np.random.default_rng(3)
    idx = rng.permutation(len(X))
    same = analysis.covariate_shift(X.iloc[idx[:300]], X.iloc[idx[300:]], kinds, seed=0)
    assert not same["shifted_features"]
    assert same["domain_auc"] < 0.65
    shifted = X.assign(income=X["income"] + 20)
    res = analysis.covariate_shift(X, shifted, kinds, seed=0)
    assert "income" in res["shifted_features"] and res["domain_auc"] > 0.7


def test_concept_shift_leaves_features_unchanged(mixed):
    df, m = mixed
    X, y = data.split_xy(df, "label")
    res = analysis.concept_shift_experiment(m, "classification", X, y, data.column_kinds(df, "label"), "income", 0)
    assert res["degradation"] > 0 and res["feature_distribution_changed"] is False


def test_untrusted_pickle_is_refused(tmp_path):
    p = tmp_path / "m.pkl"
    p.write_bytes(pickle.dumps(LinearRegression().fit([[0], [1]], [0, 1])))
    with pytest.raises(model.ModelError, match="arbitrary code"):
        model.load_model(p)
    assert model.load_model(p, trusted=True).kind == "sklearn"


def test_torch_model(tmp_path):
    """torch.export (.pt2) everywhere; TorchScript too where this PyTorch still ships it."""
    torch = pytest.importorskip("torch")
    net = torch.nn.Sequential(torch.nn.Linear(2, 2), torch.nn.Softmax(dim=1)).eval()
    X = pd.DataFrame({"a": [0.1, 2.0], "b": [1.0, -1.0]})
    paths = []
    p2 = tmp_path / "net.pt2"
    torch.export.save(torch.export.export(net, (torch.zeros(2, 2),)), str(p2))
    paths.append(p2)
    if hasattr(torch.jit, "script"):
        pt = tmp_path / "net.pt"
        torch.jit.script(net).save(str(pt))
        paths.append(pt)
    for path in paths:
        m = model.load_model(path)
        m.feature_names, m.classes = ["a", "b"], [0, 1]
        assert m.predict_proba(X).shape == (2, 2) and set(m.predict(X)) <= {0, 1}


def test_end_to_end_report(mixed):
    df, m = mixed
    r = pipeline.run(df, m, pipeline.Config(target="label", seed=1, sensitivity_repeats=2))
    rep = json.loads(report.to_json(r))
    assert rep["summary"]["scenarios_tested"] >= 20
    assert rep["reproducibility"]["dataset_sha256"] == data.dataset_hash(df)
    assert r.observed_shift and r.observed_shift["kind"].startswith("observed")
    assert list(r.scenarios["degradation"]) == sorted(r.scenarios["degradation"], reverse=True)
    assert rep["mitigations"]
    assert len(report.to_csv_zip(r)) > 100


def test_model_crash_is_recorded_as_failure():
    rng = np.random.default_rng(0)
    df = pd.DataFrame({"x": rng.normal(size=200), "z": rng.normal(size=200)})
    df["y"] = 3 * df["x"] + rng.normal(size=200)
    est = LinearRegression().fit(df[["x", "z"]], df["y"])
    r = pipeline.run(df, model.LoadedModel(est, "sklearn", ["x", "z"]), pipeline.Config(target="y", families=["missing_values"], sensitivity_repeats=1))
    crashed = r.scenarios[r.scenarios["family"] == "missing_values"]
    assert (crashed["error"] != "").all() and np.isinf(crashed["degradation"]).all()
    assert any("imputation" in t for t in report.mitigations(r))


def test_api_stress_test():
    from fastapi.testclient import TestClient
    from api import app

    rng = np.random.default_rng(0)
    df = pd.DataFrame({"x": rng.normal(size=120), "z": rng.normal(size=120)})
    df["y"] = 2 * df["x"] + rng.normal(size=120)
    blob = pickle.dumps(LinearRegression().fit(df[["x", "z"]], df["y"]))
    c = TestClient(app)
    files = {"dataset": ("d.csv", df.to_csv(index=False)), "model_file": ("m.pkl", blob)}
    assert c.post("/stress-test", files=files, data={"target": "y"}).status_code == 400  # untrusted pickle
    r = c.post("/stress-test", files=files, data={"target": "y", "trust_model": "true"})
    assert r.status_code == 200 and r.json()["summary"]["task"] == "regression"


def test_api_job_flow_on_example():
    import time as _t
    from fastapi.testclient import TestClient
    from api import app

    c = TestClient(app)
    assert c.get("/api/meta").json()["examples"]["diabetes"]["task"] == "regression"
    assert c.post("/api/profile", data={"example": "diabetes"}).json()["profile"]["task"] == "regression"
    jid = c.post("/api/jobs", data={"example": "diabetes", "target": "progression", "repeats": "1", "levels": '["high"]'}).json()["id"]
    for _ in range(240):
        j = c.get(f"/api/jobs/{jid}").json()
        if j["status"] != "running":
            break
        _t.sleep(0.5)
    assert j["status"] == "done", j.get("error")
    assert j["result"]["summary"]["scenarios_tested"] > 5
    assert c.get(f"/api/jobs/{jid}/report.zip").status_code == 200
