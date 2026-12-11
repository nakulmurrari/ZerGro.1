
from pathlib import Path

import pandas as pd
import numpy as np


ROOT = Path(__file__).resolve().parents[2]

DATA_DIR = ROOT / "data" / "processed"

DATA_PATH = DATA_DIR / "price_response_weekly.csv"


# ==========================================
# 1. LOAD WEEKLY DATA
# ==========================================

df = pd.read_csv(DATA_PATH)

print("\n===== WEEKLY DATASET =====")

print("Total records:", len(df))

print("Products:", df["sku_id"].nunique())

print("Stores:", df["STORE_ID"].nunique())

print("Weeks:", df["WEEK_NO"].nunique())


# ==========================================
# 2. CHRONOLOGICAL SPLIT
# ==========================================

weeks = np.sort(df["WEEK_NO"].unique())

train_cutoff = weeks[int(len(weeks) * 0.70)]

validation_cutoff = weeks[int(len(weeks) * 0.85)]

df["split"] = np.select(

    [
        df["WEEK_NO"] < train_cutoff,

        df["WEEK_NO"] < validation_cutoff
    ],

    [
        "train",

        "validation"
    ],

    default="test"
)

train = df[df["split"] == "train"].copy()

print("\n===== INITIAL DATA SPLIT =====")

print(df["split"].value_counts().to_string())


# ==========================================
# 3. TRAINING-ONLY ELIGIBILITY
# ==========================================

train["discounted"] = (

    train["discount_percentage"] > 0

).astype(int)

history = train.groupby([

    "STORE_ID",

    "PRODUCT_ID"

]).agg(

    observed_weeks=("WEEK_NO", "nunique"),

    discounted_weeks=("discounted", "sum")
)

history["normal_price_weeks"] = (

    history["observed_weeks"]

    - history["discounted_weeks"]
)

eligible = history[

    (history["observed_weeks"] >= 10)

    &

    (history["discounted_weeks"] >= 3)

    &

    (history["normal_price_weeks"] >= 3)
]

print("\n===== TRAINING ELIGIBILITY =====")

print("Eligible combinations:", len(eligible))

df = df.merge(

    eligible.reset_index()[[
        "STORE_ID",
        "PRODUCT_ID"
    ]],

    on=["STORE_ID", "PRODUCT_ID"],

    how="inner",

    validate="many_to_one"
)

print("Eligible records:", len(df))

if df.empty:

    raise ValueError(
        "No eligible training combinations."
    )


# ==========================================
# 4. SORT CHRONOLOGICALLY
# ==========================================

df = df.sort_values([

    "STORE_ID",

    "PRODUCT_ID",

    "WEEK_NO"

]).reset_index(drop=True)

groups = df.groupby([

    "STORE_ID",

    "PRODUCT_ID"
])


# ==========================================
# 5. HISTORICAL SALES FEATURES
# ==========================================

df["previous_observed_sales"] = (

    groups["weekly_sales"].shift(1)
)

df["previous_observed_week"] = (

    groups["WEEK_NO"].shift(1)
)

df["weeks_since_previous_sale"] = (

    df["WEEK_NO"]

    - df["previous_observed_week"]
)

df["previous_4_sales_average"] = (

    groups["weekly_sales"]

    .transform(
        lambda values:
        values.shift(1)
        .rolling(4, min_periods=1)
        .mean()
    )
)

df["previous_8_sales_average"] = (

    groups["weekly_sales"]

    .transform(
        lambda values:
        values.shift(1)
        .rolling(8, min_periods=1)
        .mean()
    )
)

df["previous_4_sales_std"] = (

    groups["weekly_sales"]

    .transform(
        lambda values:
        values.shift(1)
        .rolling(4, min_periods=1)
        .std(ddof=0)
    )
)

df["previous_4_sales_median"] = (

    groups["weekly_sales"]

    .transform(
        lambda values:
        values.shift(1)
        .rolling(4, min_periods=1)
        .median()
    )
)


# ==========================================
# 6. HISTORICAL PRICE FEATURES
# ==========================================

df["previous_observed_price"] = (

    groups["selling_price"].shift(1)
)

df["previous_regular_price"] = (

    groups["regular_price"].shift(1)
)

df["previous_discount"] = (

    groups["discount_percentage"].shift(1)
)

df["previous_4_discount_average"] = (

    groups["discount_percentage"]

    .transform(
        lambda values:
        values.shift(1)
        .rolling(4, min_periods=1)
        .mean()
    )
)

df["historical_regular_price"] = (

    groups["regular_price"]

    .transform(
        lambda values:
        values.shift(1)
        .rolling(4, min_periods=1)
        .median()
    )
)


# ==========================================
# 7. SEASONAL FEATURES
# ==========================================

df["week_sin"] = np.sin(

    2 * np.pi * df["WEEK_NO"] / 52
)

df["week_cos"] = np.cos(

    2 * np.pi * df["WEEK_NO"] / 52
)


# ==========================================
# 8. DEFINE FEATURES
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

features = (

    categorical_features

    + numeric_features
)

target = "weekly_sales"


# ==========================================
# 9. REMOVE UNAVAILABLE HISTORY
# ==========================================

print("\n===== MISSING FEATURE VALUES =====")

print(

    df[features]

    .isnull()

    .sum()

    .to_string()
)

before = len(df)

df = df.dropna(

    subset=features + [target]

).copy()

print("\nRows removed:", before - len(df))

print("Remaining rows:", len(df))


# ==========================================
# 10. FINAL VALIDATION
# ==========================================

assert not df.empty

assert df[features + [target]].notna().all().all()

assert np.isfinite(
    df[numeric_features].to_numpy()
).all()

assert (df[target] > 0).all()

assert (df["weeks_since_previous_sale"] > 0).all()

assert (df["historical_regular_price"] > 0).all()

assert (df["discount_percentage"] >= 0).all()

assert (df["discount_percentage"] < 100).all()

assert not df.duplicated([

    "STORE_ID",

    "PRODUCT_ID",

    "WEEK_NO"

]).any()


# ==========================================
# 11. FINAL DATA SPLIT
# ==========================================

print("\n===== FINAL DATA SPLIT =====")

for split in [

    "train",

    "validation",

    "test"
]:

    subset = df[df["split"] == split]

    assert not subset.empty

    print(

        split,

        "| Records:", len(subset),

        "| Weeks:",

        subset["WEEK_NO"].min(),

        "to",

        subset["WEEK_NO"].max()
    )

print("\n===== PRODUCT COVERAGE =====")

print(

    pd.crosstab(

        df["product_name"],

        df["split"]

    ).to_string()
)

print("\n===== TRAINING DISCOUNT COVERAGE =====")

train = df[df["split"] == "train"].copy()

train["discount_range"] = pd.cut(

    train["discount_percentage"],

    bins=[
        -0.001, 0, 5, 10,
        15, 20, 25, 30, 100
    ],

    labels=[
        "0%",
        "0-5%",
        "5-10%",
        "10-15%",
        "15-20%",
        "20-25%",
        "25-30%",
        "Above 30%"
    ]
)

print(

    pd.crosstab(

        train["product_name"],

        train["discount_range"]

    ).to_string()
)


# ==========================================
# 12. SAVE TRAINING DATASET
# ==========================================

output_path = (

    DATA_DIR

    / "price_response_weekly_training.csv"
)

df.to_csv(

    output_path,

    index=False
)

print("\n===== FINAL DATASET SUMMARY =====")

print("Total records:", len(df))

print("Features:", len(features))

print("Target:", target)

print("Products:", df["sku_id"].nunique())

print("Missing model values:",

      df[features + [target]]

      .isnull()

      .sum()

      .sum()
)

print("\nPASS: Weekly feature validation")

print("Dataset saved:", output_path)

print(

    "\n===== WEEKLY FEATURE PREPARATION COMPLETED ====="
)
