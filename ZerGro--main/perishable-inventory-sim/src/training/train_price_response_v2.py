
from pathlib import Path
import time

import pandas as pd
import numpy as np
import joblib

from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import OneHotEncoder
from sklearn.pipeline import Pipeline
from sklearn.ensemble import RandomForestRegressor

from sklearn.metrics import (
    mean_absolute_error,
    mean_squared_error,
    r2_score
)

from catboost import CatBoostRegressor


ROOT = Path(__file__).resolve().parents[2]

DATA_PATH = (
    ROOT / "data" / "processed"
    / "price_response_weekly_training.csv"
)

MODEL_DIR = ROOT / "models"
RESULTS_DIR = ROOT / "results"

MODEL_DIR.mkdir(parents=True, exist_ok=True)
RESULTS_DIR.mkdir(parents=True, exist_ok=True)


# ==========================================
# 1. LOAD DATASET
# ==========================================

df = pd.read_csv(DATA_PATH)

print("\n===== WEEKLY PRICE DATASET =====")

print("Records:", len(df))
print("Products:", df["sku_id"].nunique())


# ==========================================
# 2. DEFINE FEATURES
# ==========================================

categorical_features = [
    "sku_id",
    "PRODUCT_ID",
    "STORE_ID"
]

numeric_features = [
    "discount_percentage",
    "historical_regular_price",
    "previous_observed_sales",
    "previous_4_sales_average",
    "previous_8_sales_average",
    "previous_4_sales_std",
    "previous_4_sales_median",
    "previous_observed_price",
    "previous_regular_price",
    "previous_discount",
    "previous_4_discount_average",
    "weeks_since_previous_sale",
    "week_sin",
    "week_cos"
]

features = categorical_features + numeric_features

target = "weekly_sales"

assert df[features + [target]].notna().all().all()

for column in categorical_features:
    df[column] = df[column].astype(str)

print("Features:", len(features))
print("Target:", target)


# ==========================================
# 3. CHRONOLOGICAL SPLIT
# ==========================================

train = df[df["split"] == "train"].copy()

validation = df[
    df["split"] == "validation"
].copy()

test = df[df["split"] == "test"].copy()

assert not train.empty
assert not validation.empty
assert not test.empty

assert (
    train["WEEK_NO"].max()
    < validation["WEEK_NO"].min()
)

assert (
    validation["WEEK_NO"].max()
    < test["WEEK_NO"].min()
)

X_train = train[features]
y_train = train[target]

X_validation = validation[features]
y_validation = validation[target]

X_test = test[features]
y_test = test[target]

print("\n===== DATA SPLIT =====")

print("Training:", len(train))
print("Validation:", len(validation))
print("Testing:", len(test))


# ==========================================
# 4. EVALUATION FUNCTION
# ==========================================

def evaluate(actual, predicted):

    actual = np.asarray(actual, dtype=float)

    predicted = np.maximum(
        1.0,
        np.asarray(predicted, dtype=float)
    )

    return {

        "MAE": float(
            mean_absolute_error(
                actual, predicted
            )
        ),

        "RMSE": float(
            np.sqrt(
                mean_squared_error(
                    actual, predicted
                )
            )
        ),

        "WAPE": float(
            np.abs(actual - predicted).sum()
            / max(actual.sum(), 1)
            * 100
        ),

        "R2": float(
            r2_score(actual, predicted)
        )
    }


def print_metrics(name, metrics):

    print(f"\n{name}")

    print(f"MAE: {metrics['MAE']:.4f}")
    print(f"RMSE: {metrics['RMSE']:.4f}")
    print(f"WAPE: {metrics['WAPE']:.2f}%")
    print(f"R2: {metrics['R2']:.4f}")


# ==========================================
# 5. HISTORICAL BASELINES
# ==========================================

print("\n===== BASELINE EVALUATION =====")

baseline_columns = {

    "Historical Mean":
        "previous_4_sales_average",

    "Historical Median":
        "previous_4_sales_median"
}

validation_results = []

for name, column in baseline_columns.items():

    metrics = evaluate(

        y_validation,

        validation[column]
    )

    print_metrics(name, metrics)

    validation_results.append({

        "model": name,

        "type": "baseline",

        **metrics
    })


# ==========================================
# 6. RANDOM FOREST
# ==========================================

print("\n===== TRAINING RANDOM FOREST =====")

start = time.time()

preprocessor = ColumnTransformer(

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

random_forest = Pipeline([

    (
        "preprocessor",
        preprocessor
    ),

    (
        "model",

        RandomForestRegressor(

            n_estimators=150,

            max_depth=16,

            min_samples_leaf=5,

            max_features=0.7,

            random_state=42,

            n_jobs=-1
        )
    )
])

random_forest.fit(

    X_train,

    y_train
)

rf_predictions = random_forest.predict(
    X_validation
)

rf_metrics = evaluate(

    y_validation,

    rf_predictions
)

print_metrics(
    "Random Forest",
    rf_metrics
)

print(
    "Training time:",
    round(time.time() - start, 2),
    "seconds"
)

validation_results.append({

    "model": "Random Forest",

    "type": "ML",

    **rf_metrics
})


# ==========================================
# 7. CATBOOST
# ==========================================

print("\n===== TRAINING CATBOOST =====")

start = time.time()

catboost_model = CatBoostRegressor(

    iterations=500,

    depth=6,

    learning_rate=0.05,

    loss_function="MAE",

    eval_metric="MAE",

    l2_leaf_reg=5,

    random_seed=42,

    verbose=100,

    allow_writing_files=False,

    thread_count=-1,

    has_time=True
)

# Sort training rows chronologically for
# CatBoost's ordered categorical processing.

cat_train = train.sort_values(
    "WEEK_NO",
    kind="stable"
)

cat_validation = validation.sort_values(
    "WEEK_NO",
    kind="stable"
)

catboost_model.fit(

    cat_train[features],

    cat_train[target],

    cat_features=categorical_features,

    eval_set=(

        cat_validation[features],

        cat_validation[target]
    ),

    early_stopping_rounds=50,

    use_best_model=True
)

cat_predictions = catboost_model.predict(
    X_validation
)

cat_metrics = evaluate(

    y_validation,

    cat_predictions
)

print_metrics(
    "CatBoost",
    cat_metrics
)

print(
    "Training time:",
    round(time.time() - start, 2),
    "seconds"
)

print(
    "Best iteration:",
    catboost_model.get_best_iteration()
)

validation_results.append({

    "model": "CatBoost",

    "type": "ML",

    **cat_metrics
})


# ==========================================
# 8. VALIDATION COMPARISON
# ==========================================

comparison = pd.DataFrame(

    validation_results

).sort_values("MAE")

print("\n===== VALIDATION COMPARISON =====")

print(

    comparison.round(4)

    .to_string(index=False)
)

best_baseline = comparison[

    comparison["type"] == "baseline"

].iloc[0]

best_ml = comparison[

    comparison["type"] == "ML"

].iloc[0]

best_baseline_name = best_baseline["model"]

best_model_name = best_ml["model"]

models = {

    "Random Forest": random_forest,

    "CatBoost": catboost_model
}

best_model = models[best_model_name]

validation_passed = bool(

    best_ml["MAE"] < best_baseline["MAE"]
)

print("\nBest baseline:", best_baseline_name)

print("Best ML model:", best_model_name)

print("Validation passed:", validation_passed)


# ==========================================
# 9. FINAL TEST EVALUATION
# ==========================================

print("\n===== FINAL TEST EVALUATION =====")

test_predictions = np.maximum(

    1.0,

    best_model.predict(X_test)
)

baseline_predictions = test[

    baseline_columns[best_baseline_name]

].to_numpy()

test_metrics = evaluate(

    y_test,

    test_predictions
)

baseline_test_metrics = evaluate(

    y_test,

    baseline_predictions
)

print_metrics(

    best_model_name,

    test_metrics
)

print_metrics(

    best_baseline_name,

    baseline_test_metrics
)

mae_improvement = (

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

    round(mae_improvement, 2),

    "%"
)

test_passed = bool(

    test_metrics["MAE"]

    < baseline_test_metrics["MAE"]
)


# ==========================================
# 10. PRODUCT-WISE PERFORMANCE
# ==========================================

test["actual_sales"] = y_test.to_numpy()

test["predicted_sales"] = test_predictions

test["baseline_prediction"] = (
    baseline_predictions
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

        "baseline_MAE":
            baseline_metrics["MAE"],

        "beats_baseline": bool(

            metrics["MAE"]

            < baseline_metrics["MAE"]
        ),

        "sample_size_screen_passed":
            len(group) >= 100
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
# 11. DISCOUNT FEATURE ABLATION
# ==========================================

print("\n===== DISCOUNT FEATURE ABLATION =====")

from sklearn.base import clone

reduced_features = [

    column for column in features

    if column != "discount_percentage"
]

if best_model_name == "CatBoost":

    reduced_model = CatBoostRegressor(

        iterations=best_model.tree_count_,

        depth=6,

        learning_rate=0.05,

        loss_function="MAE",

        l2_leaf_reg=5,

        random_seed=42,

        verbose=False,

        allow_writing_files=False,

        has_time=True
    )

    reduced_model.fit(

        cat_train[reduced_features],

        cat_train[target],

        cat_features=categorical_features
    )

else:

    reduced_model = clone(random_forest)

    reduced_numeric = [

        column for column in numeric_features

        if column != "discount_percentage"
    ]

    reduced_model.named_steps[
        "preprocessor"
    ].set_params(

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

                reduced_numeric
            )
        ]
    )

    reduced_model.fit(

        train[reduced_features],

        y_train
    )

reduced_predictions = reduced_model.predict(

    validation[reduced_features]
)

reduced_metrics = evaluate(

    y_validation,

    reduced_predictions
)

ablation = pd.DataFrame([

    {
        "model": "With Discount",

        "MAE": float(best_ml["MAE"]),

        "RMSE": float(best_ml["RMSE"]),

        "WAPE": float(best_ml["WAPE"]),

        "R2": float(best_ml["R2"])
    },

    {
        "model": "Without Discount",

        **reduced_metrics
    }
])

print(

    ablation.round(4)

    .to_string(index=False)
)

discount_contribution = float(

    reduced_metrics["MAE"]

    - best_ml["MAE"]
)

print(

    "Discount feature contribution:",

    round(discount_contribution, 6)
)


# ==========================================
# 12. DISCOUNT RESPONSE TEST
# ==========================================

print("\n===== DISCOUNT RESPONSE TEST =====")

discount_options = [

    0, 5, 10, 15, 20, 25, 30
]

MIN_SUPPORT = 100

response_results = []

for sku_id, group in validation.groupby(
    "sku_id"
):

    product_name = group[
        "product_name"
    ].iloc[0]

    training_group = train[
        train["sku_id"] == sku_id
    ]

    sample = group.sample(

        n=min(500, len(group)),

        random_state=42
    )

    base_input = sample[features].copy()

    base_input["discount_percentage"] = 0.0

    base_sales = np.maximum(

        1.0,

        best_model.predict(base_input)

    ).mean()

    observed = training_group[
        "discount_percentage"
    ]

    zero_support = int(
        np.isclose(observed, 0).sum()
    )

    print(f"\n--- {product_name} ---")

    for discount in discount_options:

        if discount == 0:

            support = zero_support

        else:

            support = int(

                (

                    (observed > 0)

                    &

                    (
                        np.abs(
                            observed - discount
                        ) <= 2.5
                    )

                ).sum()
            )

        supported = bool(

            support >= MIN_SUPPORT

            and zero_support >= MIN_SUPPORT

            and len(group) >= MIN_SUPPORT
        )

        if supported:

            scenario = sample[features].copy()

            scenario["discount_percentage"] = (
                float(discount)
            )

            predicted = np.maximum(

                1.0,

                best_model.predict(scenario)

            ).mean()

            change = (

                predicted / base_sales - 1

            ) * 100

            print(

                f"Discount: {discount:2d}% | "

                f"Sales: {predicted:.4f} | "

                f"Change: {change:+.2f}% | "

                f"Support: {support}"
            )

        else:

            predicted = np.nan

            change = np.nan

            print(

                f"Discount: {discount:2d}% | "

                f"INSUFFICIENT DATA | "

                f"Support: {support}"
            )

        response_results.append({

            "sku_id": sku_id,

            "product_name": product_name,

            "discount_percentage": discount,

            "baseline_sales": base_sales,

            "predicted_sales": predicted,

            "estimated_change_percentage":
                change,

            "training_support": support,

            "zero_discount_support":
                zero_support,

            "validation_records": len(group),

            "supported": supported
        })

response_df = pd.DataFrame(
    response_results
)

positive_scenarios = response_df[

    response_df["discount_percentage"] > 0
]

print("\n===== DISCOUNT COVERAGE =====")

print(

    "Supported positive discounts:",

    positive_scenarios["supported"].sum()
)

print(

    "Unsupported positive discounts:",

    (~positive_scenarios["supported"]).sum()
)


# ==========================================
# 13. SAVE V2 MODEL
# ==========================================

passed_baseline = (

    validation_passed and test_passed
)

artifact = {

    "version": "V2",

    "model": best_model,

    "model_name": best_model_name,

    "features": features,

    "categorical_features":
        categorical_features,

    "numeric_features":
        numeric_features,

    "target": target,

    "aggregation": "weekly",

    "prediction_floor": 1.0,

    "best_baseline":
        best_baseline_name,

    "validation_mae":
        float(best_ml["MAE"]),

    "test_metrics": test_metrics,

    "baseline_metrics":
        baseline_test_metrics,

    "mae_improvement":
        float(mae_improvement),

    "passed_baseline":
        passed_baseline,

    "discount_feature_contribution":
        discount_contribution,

    "supported_skus":
        sorted(train["sku_id"].unique()),

    "training_end_week":
        int(train["WEEK_NO"].max()),

    "target_description":
        "Observed sales on purchase weeks",

    "causal_effect_validated": False,

    "approved_for_integration": False
}

model_path = (

    MODEL_DIR

    / "price_response_model_v2.joblib"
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
    / "price_v2_model_comparison.csv",

    index=False
)

product_results.to_csv(

    RESULTS_DIR
    / "price_v2_product_performance.csv",

    index=False
)

ablation.to_csv(

    RESULTS_DIR
    / "price_v2_feature_ablation.csv",

    index=False
)

response_df.to_csv(

    RESULTS_DIR
    / "price_v2_response_behavior.csv",

    index=False
)

test[[

    "WEEK_NO",

    "STORE_ID",

    "PRODUCT_ID",

    "sku_id",

    "product_name",

    "discount_percentage",

    "actual_sales",

    "predicted_sales",

    "baseline_prediction"

]].to_csv(

    RESULTS_DIR
    / "price_v2_predictions.csv",

    index=False
)


# ==========================================
# 15. FINAL STATUS
# ==========================================

print("\n===== FINAL V2 MODEL STATUS =====")

print("Selected model:", best_model_name)

print("Selected baseline:", best_baseline_name)

print("Training completed: YES")

print("Validation passed:", validation_passed)

print("Test passed:", test_passed)

print("Baseline comparison passed:", passed_baseline)

print(

    "Discount feature useful:",

    discount_contribution > 0
)

print("Causal price response validated: NO")

print("Ready for Markdown integration: NO")

print("\nModel saved:", model_path)

print("Results directory:", RESULTS_DIR)

print(

    "\n===== PRICE RESPONSE V2 TRAINING COMPLETED ====="
)
