
from pathlib import Path

import pandas as pd
import numpy as np
import joblib

from sklearn.base import clone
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

MODEL_PATH = (
    ROOT / "models"
    / "price_response_model.joblib"
)

RESULTS_DIR = ROOT / "results"

RESULTS_DIR.mkdir(
    parents=True,
    exist_ok=True
)


# ==========================================
# 1. LOAD DATA AND MODEL
# ==========================================

df = pd.read_csv(DATA_PATH)

artifact = joblib.load(MODEL_PATH)

model = artifact["model"]

features = artifact["features"]

categorical_features = (
    artifact["categorical_features"]
)

for column in categorical_features:

    df[column] = df[column].astype(str)

train = df[
    df["split"] == "train"
].copy()

validation = df[
    df["split"] == "validation"
].copy()

print("\n===== MODEL INFORMATION =====")

print("Model:", artifact["model_name"])

print("Training records:", len(train))

print("Validation records:", len(validation))


# ==========================================
# 2. EVALUATION FUNCTION
# ==========================================

def evaluate(actual, predicted):

    actual = np.asarray(actual)

    predicted = np.asarray(predicted)

    return {

        "MAE": mean_absolute_error(
            actual, predicted
        ),

        "RMSE": np.sqrt(
            mean_squared_error(
                actual, predicted
            )
        ),

        "WAPE": (
            np.abs(actual - predicted).sum()
            / max(actual.sum(), 1)
            * 100
        ),

        "R2": r2_score(
            actual, predicted
        )
    }


# ==========================================
# 3. HISTORICAL BASELINE
# ==========================================

actual = validation["daily_sales"]

baseline_predictions = (
    validation["previous_5_sales_average"]
)

baseline_metrics = evaluate(
    actual,
    baseline_predictions
)


# ==========================================
# 4. ORIGINAL MODEL PERFORMANCE
# ==========================================

original_predictions = model.predict(
    validation[features]
)

original_metrics = evaluate(
    actual,
    original_predictions
)


# ==========================================
# 5. TRAIN WITHOUT DISCOUNT FEATURES
# ==========================================

print(
    "\n===== TRAINING WITHOUT DISCOUNT ====="
)

removed_features = [
    "discount_percentage"
]

reduced_features = [

    feature

    for feature in features

    if feature not in removed_features
]

reduced_numeric = [

    feature

    for feature in artifact["numeric_features"]

    if feature not in removed_features
]

reduced_model = clone(model)

preprocessor = reduced_model.named_steps[
    "preprocessor"
]

preprocessor.set_params(

    transformers=[

        (
            "categorical",

            clone(
                model.named_steps[
                    "preprocessor"
                ].named_transformers_[
                    "categorical"
                ]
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

    train["daily_sales"]
)

reduced_predictions = reduced_model.predict(

    validation[reduced_features]
)

reduced_metrics = evaluate(

    actual,

    reduced_predictions
)


# ==========================================
# 6. COMPARE MODELS
# ==========================================

comparison = pd.DataFrame([

    {
        "model": "Historical Baseline",
        **baseline_metrics
    },

    {
        "model": "With Discount",
        **original_metrics
    },

    {
        "model": "Without Discount",
        **reduced_metrics
    }
])

print("\n===== FEATURE ABLATION RESULTS =====")

print(
    comparison.round(4)
    .to_string(index=False)
)

discount_contribution = (

    reduced_metrics["MAE"]

    - original_metrics["MAE"]
)

print(
    "\nDiscount feature MAE contribution:",
    round(discount_contribution, 6)
)

if discount_contribution > 0:

    print(
        "Discount feature improved "
        "validation MAE."
    )

else:

    print(
        "WARNING: Discount feature did not "
        "improve validation MAE."
    )


# ==========================================
# 7. DISCOUNT RESPONSE TEST
# ==========================================

print("\n===== DISCOUNT RESPONSE TEST =====")

discount_options = [
    0, 5, 10, 15, 20, 25, 30
]

response_results = []

# Minimum observations required within
# 2.5 percentage points of a discount.
MIN_SUPPORT = 100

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

    baseline_sales = model.predict(
        base_input
    ).mean()

    print(f"\n--- {product_name} ---")

    print(
        "Estimated sales at 0%:",
        round(baseline_sales, 4)
    )

    for discount in discount_options:

        observed = training_group[
            "discount_percentage"
        ]

        if discount == 0:

            support = int(
                np.isclose(
                    observed,
                    0
                ).sum()
            )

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

        supported = support >= MIN_SUPPORT

        if supported:

            input_data = sample[
                features
            ].copy()

            input_data[
                "discount_percentage"
            ] = float(discount)

            predicted_sales = model.predict(
                input_data
            ).mean()

            change = (

                (
                    predicted_sales
                    - baseline_sales
                )

                / max(
                    baseline_sales,
                    0.000001
                )

                * 100
            )

            print(

                f"Discount: {discount:2d}% | "

                f"Sales: {predicted_sales:.4f} | "

                f"Change: {change:+.2f}% | "

                f"Support: {support}"
            )

        else:

            predicted_sales = np.nan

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

            "baseline_sales": baseline_sales,

            "predicted_sales": predicted_sales,

            "estimated_change_percentage": change,

            "training_support": support,

            "supported": supported
        })


# ==========================================
# 8. SAVE ANALYSIS
# ==========================================

response_df = pd.DataFrame(
    response_results
)

comparison.to_csv(

    RESULTS_DIR
    / "price_feature_ablation.csv",

    index=False
)

response_df.to_csv(

    RESULTS_DIR
    / "price_response_behavior.csv",

    index=False
)

print("\n===== ANALYSIS SUMMARY =====")

print(

    "Supported discount scenarios:",

    response_df["supported"].sum()
)

print(

    "Unsupported discount scenarios:",

    (~response_df["supported"]).sum()
)

print("\nResults saved:")

print(
    RESULTS_DIR
    / "price_feature_ablation.csv"
)

print(
    RESULTS_DIR
    / "price_response_behavior.csv"
)

print(
    "\n===== PRICE MODEL ANALYSIS COMPLETED ====="
)
