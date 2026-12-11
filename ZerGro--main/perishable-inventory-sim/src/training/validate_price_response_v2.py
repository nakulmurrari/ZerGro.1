
from pathlib import Path

import pandas as pd
import numpy as np
import joblib


ROOT = Path(__file__).resolve().parents[2]

DATA_PATH = (
    ROOT / "data" / "processed"
    / "price_response_weekly_training.csv"
)

MODEL_PATH = (
    ROOT / "models"
    / "price_response_model_v2.joblib"
)

RESULTS_DIR = ROOT / "results"


# ==========================================
# 1. LOAD DATA AND MODEL
# ==========================================

df = pd.read_csv(DATA_PATH)

artifact = joblib.load(MODEL_PATH)

model = artifact["model"]

features = artifact["features"]

for column in artifact["categorical_features"]:
    df[column] = df[column].astype(str)

train = df[df["split"] == "train"].copy()

validation = df[
    df["split"] == "validation"
].copy()

print("\n===== MODEL INFORMATION =====")

print("Model:", artifact["model_name"])

print("Baseline passed:", artifact["passed_baseline"])

print("Training records:", len(train))

print("Validation records:", len(validation))


# ==========================================
# 2. SCREENING THRESHOLDS
# ==========================================

DISCOUNTS = [5, 10, 15, 20, 25, 30]

MIN_RECORDS = 100

MIN_PAIRS = 10

MIN_VALIDATION_RECORDS = 100

MIN_NORMAL_WEEKS = 3

MIN_DISCOUNT_WEEKS = 3

LARGE_RESPONSE = 50.0

RESPONSE_DROP_LIMIT = 10.0

results = []


# ==========================================
# 3. PREDICTION FUNCTION
# ==========================================

def predict_sales(frame, discount):

    inputs = frame[features].copy()

    inputs["discount_percentage"] = float(
        discount
    )

    predictions = model.predict(inputs)

    return np.maximum(
        1.0,
        predictions
    )


# ==========================================
# 4. PRODUCT-WISE AUDIT
# ==========================================

for sku_id, group in train.groupby("sku_id"):

    product_name = group["product_name"].iloc[0]

    validation_group = validation[
        validation["sku_id"] == sku_id
    ].copy()

    normal = group[
        np.isclose(
            group["discount_percentage"],
            0
        )
    ]

    normal_pairs = normal.groupby([
        "STORE_ID",
        "PRODUCT_ID"
    ]).size()

    normal_pairs = normal_pairs[
        normal_pairs >= MIN_NORMAL_WEEKS
    ]

    print(f"\n===== {product_name.upper()} =====")

    print("Training records:", len(group))

    print(
        "Validation records:",
        len(validation_group)
    )

    previous_supported_change = None

    for discount in DISCOUNTS:

        discounted = group[

            (group["discount_percentage"] > 0)

            &

            (
                np.abs(
                    group["discount_percentage"]
                    - discount
                ) <= 2.5
            )
        ]

        discount_pairs = discounted.groupby([
            "STORE_ID",
            "PRODUCT_ID"
        ]).size()

        discount_pairs = discount_pairs[
            discount_pairs >= MIN_DISCOUNT_WEEKS
        ]

        common_pairs = normal_pairs.index.intersection(
            discount_pairs.index
        )

        support = len(discounted)

        pair_count = len(common_pairs)

        matched_validation = validation_group.merge(

            common_pairs.to_frame(index=False),

            on=[
                "STORE_ID",
                "PRODUCT_ID"
            ],

            how="inner"
        )

        reasons = []

        if support < MIN_RECORDS:
            reasons.append("Low discount support")

        if pair_count < MIN_PAIRS:
            reasons.append("Low matched pair coverage")

        if len(matched_validation) < MIN_VALIDATION_RECORDS:
            reasons.append("Low validation coverage")

        change = np.nan

        baseline_sales = np.nan

        discounted_sales = np.nan

        response_std = np.nan

        positive_response_share = np.nan

        if not reasons:

            sample = matched_validation.sample(

                n=min(
                    500,
                    len(matched_validation)
                ),

                random_state=42
            )

            base = predict_sales(
                sample,
                0
            )

            adjusted = predict_sales(
                sample,
                discount
            )

            baseline_sales = float(
                base.mean()
            )

            discounted_sales = float(
                adjusted.mean()
            )

            change = float(

                (
                    discounted_sales
                    / baseline_sales
                    - 1
                ) * 100
            )

            individual_changes = (

                (adjusted / base - 1)

                * 100
            )

            response_std = float(
                individual_changes.std()
            )

            positive_response_share = float(

                (individual_changes > 0).mean()

                * 100
            )

            if change > LARGE_RESPONSE:
                reasons.append("Large estimated response")

            if change < 0:
                reasons.append("Negative estimated response")

            if previous_supported_change is not None:

                if (

                    previous_supported_change - change

                    > RESPONSE_DROP_LIMIT
                ):

                    reasons.append(
                        "Sharp response decrease"
                    )

            previous_supported_change = change

        screening_passed = len(reasons) == 0

        status = (

            "EXPERIMENTAL_CANDIDATE"

            if screening_passed

            else "REVIEW_REQUIRED"
        )

        result = {

            "sku_id": sku_id,

            "product_name": product_name,

            "discount_percentage": discount,

            "training_support": support,

            "matched_store_product_pairs":
                pair_count,

            "matched_validation_records":
                len(matched_validation),

            "baseline_sales": baseline_sales,

            "discounted_sales": discounted_sales,

            "estimated_change_percentage":
                change,

            "response_std": response_std,

            "positive_response_share":
                positive_response_share,

            "screening_passed":
                screening_passed,

            "status": status,

            "reason": (

                "; ".join(reasons)

                if reasons

                else "Preliminary screening passed"
            ),

            "causal_effect_validated": False,

            "approved_for_integration": False
        }

        results.append(result)

        print(

            f"Discount: {discount:2d}% | "

            f"Records: {support:4d} | "

            f"Matched pairs: {pair_count:3d} | "

            f"Validation: {len(matched_validation):4d} | "

            f"Change: {change:+.2f}% | "

            f"{status}"
        )

        if reasons:

            print(
                "Reason:",
                "; ".join(reasons)
            )


# ==========================================
# 5. FINAL AUDIT SUMMARY
# ==========================================

audit = pd.DataFrame(results)

assert len(audit) == 60

assert not audit.duplicated([
    "sku_id",
    "discount_percentage"
]).any()

print("\n===== RELIABILITY AUDIT SUMMARY =====")

print("Total scenarios:", len(audit))

print(

    "Experimental candidates:",

    audit["screening_passed"].sum()
)

print(

    "Scenarios requiring review:",

    (~audit["screening_passed"]).sum()
)

print("\n===== PRODUCT-WISE SUMMARY =====")

summary = audit.groupby("product_name").agg(

    scenarios=("status", "size"),

    candidates=("screening_passed", "sum")
)

summary["requires_review"] = (

    summary["scenarios"]

    - summary["candidates"]
)

print(summary.to_string())


# ==========================================
# 6. SAVE RESULTS
# ==========================================

RESULTS_DIR.mkdir(
    parents=True,
    exist_ok=True
)

output_path = (

    RESULTS_DIR

    / "price_v2_reliability_audit.csv"
)

audit.to_csv(
    output_path,
    index=False
)

print("\nAudit saved:", output_path)

print("Causal effect validated: NO")

print("Model modified: NO")

print("Ready for operational integration: NO")

print("\n===== PRICE RESPONSE AUDIT COMPLETED =====")
