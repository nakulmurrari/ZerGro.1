
from pathlib import Path

import pandas as pd
import numpy as np
import joblib

from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import OneHotEncoder
from sklearn.pipeline import Pipeline
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error


# 1. File paths

ROOT = Path(__file__).resolve().parents[2]

DATA_PATH = ROOT / "data" / "synthetic" / "synthetic_perishables.csv"
MODEL_DIR = ROOT / "models"
RESULT_DIR = ROOT / "results"

MODEL_DIR.mkdir(exist_ok=True)
RESULT_DIR.mkdir(exist_ok=True)


# 2. Load dataset

df = pd.read_csv(DATA_PATH)

df["date"] = pd.to_datetime(df["date"])

df = df.sort_values(
    ["store_id", "sku_id", "date"]
).reset_index(drop=True)

print("\n===== DATASET INFORMATION =====")
print("Total records:", len(df))
print("Stores:", df["store_id"].nunique())
print("Products:", df["sku_id"].nunique())


# 3. Feature engineering

group = df.groupby(
    ["store_id", "sku_id"]
)["actual_demand"]

df["demand_lag_1"] = group.shift(1)

df["demand_lag_7"] = group.shift(7)

df["demand_avg_7"] = group.transform(
    lambda x: x.shift(1).rolling(7).mean()
)

df = df.dropna(
    subset=[
        "demand_lag_1",
        "demand_lag_7",
        "demand_avg_7"
    ]
).copy()


# 4. Select input features

categorical_features = [
    "store_id",
    "sku_id"
]

numerical_features = [
    "day_of_week",
    "temperature",
    "event_flag",
    "promotion_flag",
    "selling_price",
    "demand_lag_1",
    "demand_lag_7",
    "demand_avg_7"
]

features = categorical_features + numerical_features

target = "actual_demand"


# 5. Chronological train-test split

dates = sorted(df["date"].unique())

split_index = int(len(dates) * 0.8)

split_date = dates[split_index]

train = df[df["date"] < split_date].copy()

test = df[df["date"] >= split_date].copy()

X_train = train[features]
y_train = train[target]

X_test = test[features]
y_test = test[target]

print("\n===== TRAIN-TEST SPLIT =====")
print("Training records:", len(train))
print("Testing records:", len(test))
print("Training end:", train["date"].max())
print("Testing start:", test["date"].min())


# 6. Preprocessing

preprocessor = ColumnTransformer(
    transformers=[
        (
            "categorical",
            OneHotEncoder(handle_unknown="ignore"),
            categorical_features
        ),
        (
            "numerical",
            "passthrough",
            numerical_features
        )
    ]
)


# 7. Create Random Forest model

model = Pipeline(
    steps=[
        ("preprocessor", preprocessor),
        (
            "regressor",
            RandomForestRegressor(
                n_estimators=200,
                max_depth=12,
                min_samples_leaf=3,
                random_state=42,
                n_jobs=-1
            )
        )
    ]
)


# 8. Train model

print("\nTraining demand forecasting model...")

model.fit(X_train, y_train)

print("Training completed!")


# 9. Generate predictions

predictions = model.predict(X_test)

predictions = np.maximum(
    0, np.rint(predictions)
).astype(int)


# 10. Calculate model performance

mae = mean_absolute_error(
    y_test, predictions
)

rmse = np.sqrt(
    mean_squared_error(y_test, predictions)
)

wape = (
    np.abs(y_test.to_numpy() - predictions).sum()
    / max(np.abs(y_test.to_numpy()).sum(), 1)
) * 100


# 11. Historical average baseline

baseline_predictions = np.rint(
    test["demand_avg_7"]
).astype(int)

baseline_mae = mean_absolute_error(
    y_test, baseline_predictions
)

improvement = (
    (baseline_mae - mae)
    / max(baseline_mae, 0.000001)
) * 100

print("\n===== MODEL PERFORMANCE =====")
print(f"Random Forest MAE: {mae:.2f} units")
print(f"Random Forest RMSE: {rmse:.2f} units")
print(f"Random Forest WAPE: {wape:.2f}%")
print(f"Baseline MAE: {baseline_mae:.2f} units")
print(f"MAE Improvement: {improvement:.2f}%")


# 12. Save model

model_path = MODEL_DIR / "demand_model.joblib"

joblib.dump(
    {
        "model": model,
        "features": features,
        "mae": float(mae),
        "rmse": float(rmse),
        "wape": float(wape),
        "baseline_mae": float(baseline_mae),
        "training_end": str(train["date"].max())
    },
    model_path
)

print("\nModel saved:", model_path)


# 13. Save prediction results

results = test[
    [
        "date",
        "store_id",
        "sku_id",
        "product_name",
        "actual_demand"
    ]
].copy()

results["predicted_demand"] = predictions

results["baseline_demand"] = baseline_predictions

results["absolute_error"] = abs(
    results["actual_demand"]
    - results["predicted_demand"]
)

results.to_csv(
    RESULT_DIR / "demand_predictions.csv",
    index=False
)

print("\n===== SAMPLE PREDICTIONS =====")
print(results.head(10).to_string(index=False))

print("\nPrediction results saved successfully.")

if mae < baseline_mae:
    print("\nPASS: Random Forest outperformed baseline.")
else:
    print("\nREVIEW: Baseline performed equally or better.")

print("\n===== DEMAND MODEL TRAINING COMPLETE =====")
