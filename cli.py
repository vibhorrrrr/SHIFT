"""Command line: python cli.py DATA MODEL --target COL [--trust] [--out report.json]"""
import argparse
from pathlib import Path

from shift import data, model, pipeline, report


def main() -> None:
    p = argparse.ArgumentParser(description="SHIFT: stress-test a trained model")
    p.add_argument("data"); p.add_argument("model")
    p.add_argument("--target", required=True); p.add_argument("--seed", type=int, default=42)
    p.add_argument("--trust", action="store_true", help="allow loading pickle/joblib models (they can run code)")
    p.add_argument("--out", default="shift_report.json")
    a = p.parse_args()
    r = pipeline.run(data.load_dataset(a.data), model.load_model(a.model, trusted=a.trust), pipeline.Config(target=a.target, seed=a.seed))
    Path(a.out).write_text(report.to_json(r), encoding="utf-8")
    s = report.build(r)["summary"]
    print(f"{s['scenarios_tested']} scenarios · baseline {s['primary_metric']} {s['baseline']:.4g} · {s['scenarios_failing_over_10pct']} >10% worse · {s['scenarios_that_crash_the_model']} crash")
    print(r.scenarios[["scenario", "degradation", "error"]].head(5).to_string(index=False))
    print("Report:", a.out)


if __name__ == "__main__":
    main()
