
from pathlib import Path
import time

import pandas as pd
import numpy as np
import joblib

from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import OneHotEncoder
from sklearn.pipeline import Pipeline
from sklearn.ensemble import (
    RandomForestRegressor,
    GradientBoostingRegressor
)
from sklearn.metrics import (
    mean_absolute_error,
    mean_squared_error,
    r2_score
)


ROOT = Path(__file__).resolve().parents[2]

DATA_PATH = (
    ROOT / "data" / "processed"
    / "price_response_training.csv"
)

MODEL_DIR = ROOT / "models"

RESULTS_DIR = ROOT / "results"

MODEL_DIR.mkdir(parents=True, exist_ok=True)

RESULTS_DIR.mkdir(parents=True, exist_ok=True)


# ==========================================
# 1. LOAD DATASET
# ==========================================

print("\n===== LOADING DATASET =====")

df = pd.read_csv(DATA_PATH)

print("Total records:", len(df))

print("Products:", df["sku_id"].nunique())

print("Missing values:", df.isnull().sum().sum())


# ==========================================
# 2. DEFINE MODEL FEATURES
# ==========================================

categorical_features = [
    "sku_id",
    "PRODUCT_ID",
    "STORE_ID",
    "display",
    "mailer"
]

numeric_features = [
    "day_index_mod7",
    "WEEK_NO",
    "regular_price",
    "discount_percentage",
    "previous_observed_sales",
    "previous_5_sales_average",
    "previous_observed_price",
    "days_since_previous_sale",
    "promotion_data_available"
]

features = (
    categorical_features
    + numeric_features
)

target = "daily_sales"

for column in categorical_features:

    df[column] = df[column].astype(str)

assert df[features + [target]].notna().all().all()

print("\nInput features:", len(features))

print("Target:", target)


# ==========================================
# 3. CHRONOLOGICAL DATA SPLIT
# ==========================================

train = df[df["split"] == "train"].copy()

validation = df[
    df["split"] == "validation"
].copy()

test = df[df["split"] == "test"].copy()

assert not train.empty
assert not validation.empty
assert not test.empty

assert train["DAY"].max() < validation["DAY"].min()

assert validation["DAY"].max() < test["DAY"].min()

X_train = train[features]

y_train = train[target]

X_validation = validation[features]

y_validation = validation[target]

X_test = test[features]

y_test = test[target]

print("\n===== DATA SPLIT =====")

print("Training records:", len(train))

print("Validation records:", len(validation))

print("Testing records:", len(test))


# ==========================================
# 4. EVALUATION FUNCTION
# ==========================================

def evaluate(actual, predicted):

    actual = np.asarray(actual, dtype=float)

    predicted = np.maximum(
        0,
        np.asarray(predicted, dtype=float)
    )

    mae = mean_absolute_error(
        actual, predicted
    )

    rmse = np.sqrt(
        mean_squared_error(actual, predicted)
    )

    wape = (
        np.abs(actual - predicted).sum()
        / max(actual.sum(), 1)
        * 100
    )

    r2 = r2_score(actual, predicted)

    return {
        "MAE": float(mae),
        "RMSE": float(rmse),
        "WAPE": float(wape),
        "R2": float(r2)
    }


def print_metrics(name, metrics):

    print(f"\n{name}")

    print(f"MAE: {metrics['MAE']:.4f}")

    print(f"RMSE: {metrics['RMSE']:.4f}")

    print(f"WAPE: {metrics['WAPE']:.2f}%")

    print(f"R2: {metrics['R2']:.4f}")


# ==========================================
# 5. BASELINE MODEL
# ==========================================

print("\n===== HISTORICAL BASELINE =====")

baseline_validation_predictions = (
    validation["previous_5_sales_average"]
    .to_numpy()
)

baseline_validation = evaluate(
    y_validation,
    baseline_validation_predictions
)

print_metrics(
    "Baseline validation",
    baseline_validation
)


# ==========================================
# 6. PREPROCESSING PIPELINE
# ==========================================

def create_preprocessor():

    return ColumnTransformer(

        transformers=[

            (
                "categorical",

                OneHotEncoder(
                    handle_unknown="ignore",
                    sparse_output=True
                ),

                categorical_features
            ),

            (
                "numeric",

                "passthrough",

                numeric_features
            )
        ],

        sparse_threshold=1.0
    )


# ==========================================
# 7. DEFINE ML MODELS
# ==========================================

models = {

    "Random Forest": RandomForestRegressor(

        n_estimators=100,

        max_depth=14,

        min_samples_leaf=5,

        max_features=0.5,

        random_state=42,

        n_jobs=-1
    ),

    "Gradient Boosting": GradientBoostingRegressor(

        n_estimators=100,

        learning_rate=0.05,

        max_depth=3,

        min_samples_leaf=10,

        random_state=42
    )
}


# ==========================================
# 8. TRAIN AND VALIDATE MODELS
# ==========================================

trained_models = {}

validation_results = []

validation_results.append({
    "model": "Historical Baseline",
    **baseline_validation
})

for name, estimator in models.items():

    print(f"\n===== TRAINING {name.upper()} =====")

    start_time = time.time()

    pipeline = Pipeline([

        (
            "preprocessor",
            create_preprocessor()
        ),

        (
            "model",
            estimator
        )
    ])

    pipeline.fit(
        X_train,
        y_train
    )

    predictions = np.maximum(

        0,

        pipeline.predict(X_validation)
    )

    metrics = evaluate(
        y_validation,
        predictions
    )

    elapsed = time.time() - start_time

    print_metrics(name, metrics)

    print(
        "Training time:",
        round(elapsed, 2),
        "seconds"
    )

    trained_models[name] = pipeline

    validation_results.append({
        "model": name,
        **metrics
    })


# ==========================================
# 9. SELECT BEST ML MODEL
# ==========================================

comparison = pd.DataFrame(
    validation_results
).sort_values("MAE")

print("\n===== VALIDATION COMPARISON =====")

print(
    comparison.round(4)
    .to_string(index=False)
)

ml_comparison = comparison[
    comparison["model"] != "Historical Baseline"
]

best_name = ml_comparison.iloc[0]["model"]

best_model = trained_models[best_name]

best_validation_mae = float(
    ml_comparison.iloc[0]["MAE"]
)

print("\nSelected ML model:", best_name)

if best_validation_mae < baseline_validation["MAE"]:

    print("PASS: ML outperformed validation baseline")

else:

    print("WARNING: Baseline performed better")


# ==========================================
# 10. FINAL TEST EVALUATION
# ==========================================

print("\n===== FINAL TEST EVALUATION =====")

test_predictions = np.maximum(

    0,

    best_model.predict(X_test)
)

test_metrics = evaluate(
    y_test,
    test_predictions
)

baseline_test_predictions = (
    test["previous_5_sales_average"]
    .to_numpy()
)

baseline_test_metrics = evaluate(
    y_test,
    baseline_test_predictions
)

print_metrics(
    "Selected ML model",
    test_metrics
)

print_metrics(
    "Historical baseline",
    baseline_test_metrics
)

improvement = (

    (
        baseline_test_metrics["MAE"]
        - test_metrics["MAE"]
    )

    / max(
        baseline_test_metrics["MAE"],
        0.000001
    )

    * 100
)

print(
    "\nTest MAE improvement:",
    round(improvement, 2),
    "%"
)


# ==========================================
# 11. PRODUCT-WISE EVALUATION
# ==========================================

test["actual_sales"] = y_test.to_numpy()

test["predicted_sales"] = test_predictions

test["baseline_prediction"] = (
    baseline_test_predictions
)

product_results = []

for product_name, group in test.groupby(
    "product_name"
):

    metrics = evaluate(

        group["actual_sales"],

        group["predicted_sales"]
    )

    baseline_metrics = evaluate(

        group["actual_sales"],

        group["baseline_prediction"]
    )

    product_results.append({

        "product_name": product_name,

        "test_records": len(group),

        "MAE": metrics["MAE"],

        "RMSE": metrics["RMSE"],

        "WAPE": metrics["WAPE"],

        "R2": metrics["R2"],

        "baseline_MAE": baseline_metrics["MAE"],

        "beats_baseline": (
            metrics["MAE"]
            < baseline_metrics["MAE"]
        )
    })

product_results = pd.DataFrame(
    product_results
)

print("\n===== PRODUCT-WISE PERFORMANCE =====")

print(
    product_results.round(4)
    .to_string(index=False)
)


# ==========================================
# 12. TRAINING DISCOUNT COVERAGE
# ==========================================

discount_bins = [
    -0.001, 0, 5, 10,
    15, 20, 25, 30, 100
]

discount_labels = [
    "0%",
    "0-5%",
    "5-10%",
    "10-15%",
    "15-20%",
    "20-25%",
    "25-30%",
    "Above 30%"
]

train["discount_range"] = pd.cut(

    train["discount_percentage"],

    bins=discount_bins,

    labels=discount_labels
)

discount_coverage = pd.crosstab(

    train["sku_id"],

    train["discount_range"]
)

print("\n===== TRAINING DISCOUNT COVERAGE =====")

print(discount_coverage.to_string())


# ==========================================
# 13. SAVE TRAINED MODEL
# ==========================================

passed_baseline = (

    best_validation_mae < baseline_validation["MAE"]

    and

    test_metrics["MAE"]
    < baseline_test_metrics["MAE"]
)

artifact = {

    "model": best_model,

    "model_name": best_name,

    "features": features,

    "categorical_features":
        categorical_features,

    "numeric_features":
        numeric_features,

    "target": target,

    "validation_mae":
        best_validation_mae,

    "test_metrics":
        test_metrics,

    "baseline_metrics":
        baseline_test_metrics,

    "mae_improvement":
        float(improvement),

    "passed_baseline":
        bool(passed_baseline),

    "supported_skus":
        sorted(train["sku_id"].unique().tolist()),

    "discount_coverage":
        discount_coverage.to_dict("index"),

    "training_end_day":
        int(train["DAY"].max()),

    "target_description":
        "Observed sales quantity on purchase days",

    "causal_effect_validated":
        False,

    "approved_for_integration":
        False
}

model_path = (

    MODEL_DIR

    / "price_response_model.joblib"
)

joblib.dump(
    artifact,
    model_path,
    compress=3
)


# ==========================================
# 14. SAVE RESULTS
# ==========================================

comparison.to_csv(

    RESULTS_DIR
    / "price_model_comparison.csv",

    index=False
)

product_results.to_csv(

    RESULTS_DIR
    / "price_product_performance.csv",

    index=False
)

discount_coverage.to_csv(

    RESULTS_DIR
    / "price_discount_coverage.csv"
)

test[[
    "DAY",
    "STORE_ID",
    "PRODUCT_ID",
    "sku_id",
    "product_name",
    "regular_price",
    "discount_percentage",
    "actual_sales",
    "predicted_sales",
    "baseline_prediction"
]].to_csv(

    RESULTS_DIR
    / "price_response_predictions.csv",

    index=False
)

print("\n===== FILES SAVED =====")

print(model_path)

print(
    RESULTS_DIR
    / "price_model_comparison.csv"
)

print(
    RESULTS_DIR
    / "price_product_performance.csv"
)

print(
    RESULTS_DIR
    / "price_discount_coverage.csv"
)

print(
    RESULTS_DIR
    / "price_response_predictions.csv"
)


# ==========================================
# 15. FINAL TRAINING STATUS
# ==========================================

print("\n===== FINAL MODEL STATUS =====")

print("Selected model:", best_name)

print("Training completed: YES")

print("Baseline comparison passed:", passed_baseline)

print("Causal price response validated: NO")

print("Ready for Markdown integration: NO")

if passed_baseline:

    print(
        "PASS: Proceed to price-response "
        "behavior testing"
    )

else:

    print(
        "WARNING: Improve model before integration"
    )

print(
    "\n===== PRICE MODEL TRAINING COMPLETED ====="
)
