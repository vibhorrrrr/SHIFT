"""SHIFT Streamlit interface. Run: streamlit run app.py"""
from __future__ import annotations

from pathlib import Path

import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
import streamlit as st

from shift import data, model, pipeline, report
from shift.metrics import PRIMARY
from shift.model import TRUST_WARNING
from shift.scenarios import GENERATORS

EX = Path(__file__).parent / "examples"
st.set_page_config(page_title="SHIFT · model stress testing", layout="wide")
ss = st.session_state
PAGES = ["1 · Upload", "2 · Baseline", "3 · Configure", "4 · Results", "5 · Failure analysis", "6 · Export"]
page = st.sidebar.radio("SHIFT", PAGES)
st.sidebar.caption("Local-first. No external APIs. Synthetic scenarios are labelled as such.")


def need(*keys: str) -> bool:
    missing = [k for k in keys if k not in ss]
    if missing:
        st.info("Complete the earlier steps first: " + ", ".join(missing))
    return not missing


if page == PAGES[0]:
    st.title("Dataset and model")
    src = st.radio("Source", ["Example: breast cancer (classification)", "Example: diabetes (regression)", "Upload my own"], horizontal=True)
    try:
        if src.startswith("Example"):
            name = "breast_cancer" if "breast" in src else "diabetes"
            if not (EX / f"{name}_test.csv").exists():
                import examples.make_examples as mk
                mk.build()
            df = data.load_dataset(EX / f"{name}_test.csv")
            m = model.load_model(EX / f"{name}_model.joblib", trusted=True)
            st.caption("Example models are built locally by examples/make_examples.py from datasets bundled with scikit-learn; the CSV is a held-out test split.")
        else:
            f = st.file_uploader("Dataset (.csv or .parquet)", type=["csv", "parquet"])
            mf = st.file_uploader("Model (.joblib/.pkl scikit-learn, .pt2 torch.export, or .pt TorchScript)", type=["joblib", "pkl", "pickle", "pt2", "pt", "pth"])
            path = st.text_input("…or a local model path")
            trusted = False
            if (mf and not mf.name.endswith((".pt", ".pth", ".pt2"))) or (path and not path.endswith((".pt", ".pth", ".pt2"))):
                st.warning(TRUST_WARNING)
                trusted = st.checkbox("I trust this model file")
            df = data.load_dataset(f.getvalue(), f.name) if f else None
            m = None
            if mf:
                m = model.load_model(mf.getvalue(), mf.name, trusted)
            elif path:
                m = model.load_model(path, trusted=trusted)
            if df is None or m is None:
                st.stop()
        target = st.selectbox("Target column", df.columns, index=list(df.columns).index(data.guess_target(df)))
        prof = data.profile(df, target)
        ss.update(df=df, model=m, target=target, profile=prof)
        ss.pop("results", None)
        c = st.columns(4)
        c[0].metric("Rows", f"{prof.rows:,}"); c[1].metric("Task", prof.task)
        c[2].metric("Numerical / categorical", f"{len(prof.kinds['numerical'])} / {len(prof.kinds['categorical'])}"); c[3].metric("Duplicates", prof.duplicates)
        for w in prof.warnings:
            st.warning(w)
        if prof.leakage:
            st.error("Possible leakage: " + "; ".join(f"{d['feature']} ({d['reason']})" for d in prof.leakage))
        col1, col2 = st.columns(2)
        if prof.missing:
            col1.plotly_chart(px.bar(x=list(prof.missing), y=list(prof.missing.values()), labels={"x": "", "y": "missing share"}, title="Missing values"), use_container_width=True)
        if prof.class_balance:
            col2.plotly_chart(px.pie(names=list(prof.class_balance), values=list(prof.class_balance.values()), title="Class balance"), use_container_width=True)
        st.dataframe(df.head(20), use_container_width=True)
    except (data.DataError, model.ModelError) as e:
        st.error(str(e))

elif page == PAGES[1]:
    st.title("Baseline evaluation")
    if need("df", "model"):
        X, y = data.split_xy(ss.df, ss.target)
        from shift.robustness import score
        try:
            base = score(ss.model, ss.profile.task, X, y)
        except Exception as e:  # noqa: BLE001
            st.error(f"The model cannot score this dataset: {e}"); st.stop()
        ss.baseline = base
        nums = {k: v for k, v in base.items() if isinstance(v, float)}
        cols = st.columns(len(nums))
        for c, (k, v) in zip(cols, nums.items()):
            c.metric(k.upper(), f"{v:.4g}")
        if "confusion_matrix" in base:
            cm = base["confusion_matrix"]
            st.plotly_chart(px.imshow(cm["matrix"], x=cm["labels"], y=cm["labels"], text_auto=True, labels={"x": "predicted", "y": "actual"}, title="Confusion matrix", color_continuous_scale="Blues"), use_container_width=True)

elif page == PAGES[2]:
    st.title("Stress test configuration")
    if need("df", "model"):
        fams = list(GENERATORS) + ["feature_removal", "subgroup_shift", "temporal"]
        chosen = st.multiselect("Scenario families", fams, default=fams)
        levels = st.multiselect("Severity levels", ["low", "medium", "high"], default=["low", "medium", "high"])
        seed = st.number_input("Random seed", 0, 2**31 - 1, 42)
        reps = st.slider("Permutation repeats (sensitivity)", 1, 10, 3)
        ref = st.file_uploader("Optional: reference dataset for observed-shift comparison (e.g. training data)", type=["csv", "parquet"])
        if st.button("Run stress test", type="primary"):
            cfg = pipeline.Config(target=ss.target, seed=int(seed), families=chosen, levels=tuple(levels) or ("medium",), sensitivity_repeats=reps)
            with st.spinner("Running scenarios…"):
                try:
                    refdf = data.load_dataset(ref.getvalue(), ref.name) if ref else None
                    ss.results = pipeline.run(ss.df, ss.model, cfg, refdf)
                    st.success(f"Done in {ss.results.timings['total']:.1f}s. Open Results.")
                except Exception as e:  # noqa: BLE001
                    st.error(f"Run failed: {e}")

elif page == PAGES[3]:
    st.title("Results")
    if need("results"):
        r = ss.results
        rep = report.build(r)
        s = rep["summary"]
        c = st.columns(4)
        c[0].metric(f"Baseline {s['primary_metric']}", f"{s['baseline']:.4g}"); c[1].metric("Scenarios", s["scenarios_tested"])
        c[2].metric(">10% worse", s["scenarios_failing_over_10pct"]); c[3].metric("Crash the model", s["scenarios_that_crash_the_model"])
        t = r.scenarios.copy()
        t["shown"] = t["degradation"].clip(upper=2.0).where(t["error"] == "", 2.0)
        top = t.head(25)
        fig = px.bar(top, x="shown", y="scenario", color="family", orientation="h", hover_data=["description", "error"],
                     labels={"shown": "degradation of primary metric (capped at 200%; crashes shown at cap)"}, title="Worst scenarios")
        fig.update_yaxes(categoryorder="array", categoryarray=top["scenario"].tolist()[::-1])
        fig.update_layout(height=700)
        st.plotly_chart(fig, use_container_width=True)
        fam = t[t["error"] == ""].groupby(["family", "severity"], as_index=False)["degradation"].max()
        if len(fam):
            st.plotly_chart(px.bar(fam, x="family", y="degradation", color="severity", barmode="group", title="Degradation by family and severity",
                                   category_orders={"severity": ["low", "medium", "high", "observed"]}), use_container_width=True)
        st.dataframe(r.scenarios, use_container_width=True)

elif page == PAGES[4]:
    st.title("Failure analysis")
    if need("results"):
        r = ss.results
        tab = st.tabs(["Sensitivity", "Subgroups", "Shift tests", "Concept shift", "Calibration & confidence", "Counterfactuals"])
        with tab[0]:
            st.plotly_chart(px.bar(r.sensitivity.head(20)[::-1], x="permutation_degradation", y="feature", error_x="permutation_std", orientation="h", title="Permutation sensitivity"), use_container_width=True)
            st.dataframe(r.sensitivity, use_container_width=True)
        with tab[1]:
            if len(r.subgroups):
                st.plotly_chart(px.bar(r.subgroups.head(15), x="gap", y=r.subgroups.head(15)["column"] + " = " + r.subgroups.head(15)["group"], orientation="h", title="Subgroup gap vs overall (accuracy for classification; positive = worse)"), use_container_width=True)
                st.dataframe(r.subgroups, use_container_width=True)
            else:
                st.info("No subgroup had enough rows.")
        with tab[2]:
            for label, cov in [("Synthetic shift (" + str(r.covariate.get("compared_with")) + ")", r.covariate), ("Observed shift", r.observed_shift)]:
                if not cov:
                    continue
                st.subheader(label)
                st.write(f"Domain classifier AUC: **{cov.get('domain_auc') and round(cov['domain_auc'], 3)}** (0.5 = indistinguishable). Shifted features after {cov.get('correction')} correction: {len(cov.get('shifted_features', []))}")
                st.dataframe(pd.DataFrame(cov.get("features", [])), use_container_width=True)
            if not r.observed_shift:
                st.caption("No observed shift: upload a reference dataset on the Configure page, or include a timestamp column.")
        with tab[3]:
            if r.concept:
                c = r.concept
                st.metric(f"{c['metric']} after changing the relationship for {c['affected_rows']} rows ({c['change']})", f"{c['after']:.4g}", f"{-c['degradation']:.0%}")
                st.info(c["note"])
        with tab[4]:
            if r.calibration:
                b = pd.DataFrame(r.calibration["bins"])
                fig = go.Figure([go.Scatter(x=[0, 1], y=[0, 1], mode="lines", name="perfect", line=dict(dash="dash")),
                                 go.Scatter(x=b["confidence"], y=b["accuracy"], mode="lines+markers", name="model")])
                fig.update_layout(title=f"Reliability (ECE {r.calibration['ece']:.3f})", xaxis_title="confidence", yaxis_title="accuracy")
                st.plotly_chart(fig, use_container_width=True)
            if len(r.confidence):
                st.plotly_chart(px.scatter(r.confidence, x="accuracy", y="mean_confidence", hover_name="scenario", title="Confidence vs accuracy per scenario (above the diagonal = overconfident)"), use_container_width=True)
            if not r.calibration:
                st.info("Calibration needs a classifier with predict_proba.")
        with tab[5]:
            if len(r.counterfactuals):
                st.caption("Share of sampled rows whose prediction changes with a single-feature change of at most 3 std, and the median change needed.")
                st.dataframe(r.counterfactuals, use_container_width=True)

elif page == PAGES[5]:
    st.title("Report export")
    if need("results"):
        r = ss.results
        rep = report.build(r)
        st.subheader("Recommended mitigations")
        for t in rep["mitigations"]:
            st.markdown(f"- {t}")
        st.subheader("Reproducibility")
        st.json(rep["reproducibility"], expanded=False)
        st.download_button("Download JSON report", report.to_json(r), "shift_report.json", "application/json")
        st.download_button("Download CSV bundle (zip)", report.to_csv_zip(r), "shift_report.zip", "application/zip")
