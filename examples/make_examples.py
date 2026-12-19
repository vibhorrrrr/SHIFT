"""Build reproducible examples from datasets bundled with scikit-learn (no download needed).

Writes, per example, an evaluation split (never used for training) and a trained pipeline:
  breast_cancer_test.csv + breast_cancer_model.joblib   (classification)
  diabetes_test.csv      + diabetes_model.joblib        (regression)
"""
from pathlib import Path

import joblib
from sklearn.datasets import load_breast_cancer, load_diabetes
from sklearn.ensemble import GradientBoostingRegressor, RandomForestClassifier
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

OUT = Path(__file__).parent
SEED = 42


def build(out: Path = OUT) -> None:
    bc = load_breast_cancer(as_frame=True).frame.rename(columns={"target": "diagnosis"})
    tr, te = train_test_split(bc, test_size=0.3, random_state=SEED, stratify=bc["diagnosis"])
    clf = RandomForestClassifier(n_estimators=200, random_state=SEED).fit(tr.drop(columns="diagnosis"), tr["diagnosis"])
    te.to_csv(out / "breast_cancer_test.csv", index=False)
    joblib.dump(clf, out / "breast_cancer_model.joblib")

    db = load_diabetes(as_frame=True, scaled=False).frame.rename(columns={"target": "progression"})
    tr, te = train_test_split(db, test_size=0.3, random_state=SEED)
    reg = make_pipeline(StandardScaler(), GradientBoostingRegressor(random_state=SEED)).fit(tr.drop(columns="progression"), tr["progression"])
    te.to_csv(out / "diabetes_test.csv", index=False)
    joblib.dump(reg, out / "diabetes_model.joblib")


if __name__ == "__main__":
    build()
    print("Examples written to", OUT)
