
from pathlib import Path
import pandas as pd
import joblib

from sklearn.model_selection import train_test_split
from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import OneHotEncoder
from sklearn.pipeline import Pipeline
from sklearn.ensemble import RandomForestClassifier
from sklearn.dummy import DummyClassifier

from sklearn.metrics import (
    accuracy_score,
    precision_score,
    recall_score,
    f1_score,
    roc_auc_score,
    classification_report,
    confusion_matrix
)

ROOT = Path(__file__).resolve().parents[2]

DATA_PATH = (
    ROOT / "data" / "raw"
    / "shelf_life"
    / "fruit_spoilage"
    / "Fruit Spoilage Prediction.csv"
)

MODEL_DIR = ROOT / "models"
RESULTS_DIR = ROOT / "results"
PROCESSED_DIR = ROOT / "data" / "processed"

MODEL_DIR.mkdir(parents=True, exist_ok=True)
RESULTS_DIR.mkdir(parents=True, exist_ok=True)
PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

# ==========================================
# 1. LOAD DATASET
# ==========================================

df = pd.read_csv(DATA_PATH)

print("\n===== ORIGINAL DATASET =====")
print("Total records:", len(df))

# ==========================================
# 2. CLEAN DATASET
# ==========================================

df = df.rename(columns={
    "Fruit": "fruit",
    "Temp": "temperature",
    "Humid (%)": "humidity",
    "Light (Fux)": "light",
    "CO2 (pmm)": "co2",
    "Class": "target"
})

df["fruit"] = df["fruit"].str.strip().str.lower()
df["target"] = df["target"].str.strip().str.lower()

df = df.dropna()

df = df[df["target"].isin(["good", "bad"])]

before = len(df)

df = df.drop_duplicates().reset_index(drop=True)

print("\n===== CLEANED DATASET =====")
print("Duplicates removed:", before - len(df))
print("Cleaned records:", len(df))
print("Missing values:", df.isnull().sum().sum())

print("\nClass distribution:")
print(df["target"].value_counts())

df["target"] = df["target"].map({
    "good": 0,
    "bad": 1
})

features = [
    "fruit",
    "temperature",
    "humidity",
    "light",
    "co2"
]

# Check that identical inputs cannot
# have conflicting target labels

conflicts = (
    df.groupby(features)["target"]
    .nunique()
)

if (conflicts > 1).any():
    raise ValueError(
        "Conflicting labels detected."
    )

df.to_csv(
    PROCESSED_DIR / "freshness_cleaned.csv",
    index=False
)

# ==========================================
# 3. INPUT FEATURES AND TARGET
# ==========================================

X = df[features]
y = df["target"]

categorical_features = ["fruit"]

numerical_features = [
    "temperature",
    "humidity",
    "light",
    "co2"
]

# ==========================================
# 4. TRAIN AND TEST SPLIT
# ==========================================

X_train, X_test, y_train, y_test = (
    train_test_split(
        X,
        y,
        test_size=0.20,
        random_state=42,
        stratify=y
    )
)

print("\n===== DATA SPLIT =====")
print("Training records:", len(X_train))
print("Testing records:", len(X_test))

# ==========================================
# 5. PREPROCESSING
# ==========================================

preprocessor = ColumnTransformer(
    transformers=[
        (
            "categorical",
            OneHotEncoder(
                handle_unknown="ignore"
            ),
            categorical_features
        ),
        (
            "numerical",
            "passthrough",
            numerical_features
        )
    ]
)

# ==========================================
# 6. RANDOM FOREST MODEL
# ==========================================

model = Pipeline([
    ("preprocessor", preprocessor),
    (
        "classifier",
        RandomForestClassifier(
            n_estimators=200,
            max_depth=12,
            min_samples_leaf=3,
            random_state=42,
            class_weight="balanced",
            n_jobs=-1
        )
    )
])

print("\n===== MODEL TRAINING =====")

model.fit(X_train, y_train)

print("Training completed successfully.")

# ==========================================
# 7. MODEL PREDICTIONS
# ==========================================

predictions = model.predict(X_test)

probabilities = model.predict_proba(
    X_test
)[:, 1]

# ==========================================
# 8. PERFORMANCE EVALUATION
# ==========================================

accuracy = accuracy_score(
    y_test, predictions
)

precision = precision_score(
    y_test, predictions, zero_division=0
)

recall = recall_score(
    y_test, predictions, zero_division=0
)

f1 = f1_score(
    y_test, predictions, zero_division=0
)

roc_auc = roc_auc_score(
    y_test, probabilities
)

baseline = DummyClassifier(
    strategy="most_frequent"
)

baseline.fit(X_train, y_train)

baseline_predictions = baseline.predict(
    X_test
)

baseline_accuracy = accuracy_score(
    y_test,
    baseline_predictions
)

print("\n===== MODEL PERFORMANCE =====")

print(f"Accuracy: {accuracy * 100:.2f}%")
print(f"Precision: {precision * 100:.2f}%")
print(f"Recall: {recall * 100:.2f}%")
print(f"F1 Score: {f1 * 100:.2f}%")
print(f"ROC-AUC: {roc_auc:.4f}")

print(
    f"Baseline Accuracy: "
    f"{baseline_accuracy * 100:.2f}%"
)

print("\n===== CLASSIFICATION REPORT =====")

print(
    classification_report(
        y_test,
        predictions,
        labels=[0, 1],
        target_names=["Good", "Bad"],
        zero_division=0
    )
)

print("\n===== CONFUSION MATRIX =====")

print(
    confusion_matrix(
        y_test,
        predictions,
        labels=[0, 1]
    )
)

# ==========================================
# 9. PERFORMANCE BY FRUIT
# ==========================================

results = X_test.copy()

results["actual_class"] = y_test
results["predicted_class"] = predictions
results["bad_class_probability"] = probabilities

print("\n===== FRUIT-WISE PERFORMANCE =====")

for fruit, group in results.groupby("fruit"):

    fruit_accuracy = accuracy_score(
        group["actual_class"],
        group["predicted_class"]
    )

    print(
        fruit,
        "| Test records:", len(group),
        "| Accuracy:",
        round(fruit_accuracy * 100, 2),
        "%"
    )

# ==========================================
# 10. SAVE MODEL
# ==========================================

artifact = {
    "model": model,
    "features": features,
    "accuracy": accuracy,
    "precision": precision,
    "recall": recall,
    "f1": f1,
    "roc_auc": roc_auc,
    "baseline_accuracy": baseline_accuracy,
    "supported_fruits": sorted(
        X_train["fruit"].unique().tolist()
    ),
    "feature_ranges": {
        column: {
            "min": float(X_train[column].min()),
            "max": float(X_train[column].max())
        }
        for column in numerical_features
    },
    "class_mapping": {
        0: "Good",
        1: "Bad"
    },
    "target_description":
        "Storage condition classification"
}

model_path = MODEL_DIR / "freshness_model.joblib"

joblib.dump(artifact, model_path)

results.to_csv(
    RESULTS_DIR / "freshness_predictions.csv",
    index=False
)

print("\n===== MODEL SAVED =====")
print("Model:", model_path)

print(
    "Predictions:",
    RESULTS_DIR / "freshness_predictions.csv"
)

if accuracy > baseline_accuracy:
    print("\nPASS: Model outperformed baseline.")
else:
    print("\nWARNING: Model did not outperform baseline.")

print("\n===== FRESHNESS TRAINING COMPLETED =====")

