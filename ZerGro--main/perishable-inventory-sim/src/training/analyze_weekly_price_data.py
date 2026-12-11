
from pathlib import Path
import pandas as pd
import numpy as np

ROOT = Path(__file__).resolve().parents[2]

DATA_PATH = (
    ROOT / "data" / "processed"
    / "price_response_daily.csv"
)

df = pd.read_csv(DATA_PATH)

print("\n===== DAILY DATASET =====")

print("Records:", len(df))

print("Average daily sales:",
      round(df["daily_sales"].mean(), 4))

print("Single-unit sales records:",
      (df["daily_sales"] == 1).sum())

print("Single-unit percentage:",
      round((df["daily_sales"] == 1).mean() * 100, 2))


# ==========================================
# 1. WEEKLY AGGREGATION
# ==========================================

weekly = df.groupby([

    "STORE_ID",
    "PRODUCT_ID",
    "sku_id",
    "product_name",
    "WEEK_NO"

], as_index=False).agg(

    weekly_sales=("daily_sales", "sum"),

    sales_value=("sales_value", "sum"),

    regular_value=("regular_value", "sum"),

    observed_purchase_days=("DAY", "nunique"),

    minimum_price=("minimum_price", "min"),

    maximum_price=("maximum_price", "max")
)

weekly["regular_price"] = (

    weekly["regular_value"]
    / weekly["weekly_sales"]
)

weekly["selling_price"] = (

    weekly["sales_value"]
    / weekly["weekly_sales"]
)

weekly["discount_percentage"] = (

    (weekly["regular_value"]
     - weekly["sales_value"])

    / weekly["regular_value"]

    * 100
).clip(lower=0)

weekly["discount_flag"] = (

    weekly["discount_percentage"] > 0
).astype(int)

print("\n===== WEEKLY DATASET =====")

print("Records:", len(weekly))

print("Stores:", weekly["STORE_ID"].nunique())

print("Products:", weekly["PRODUCT_ID"].nunique())

print("Weeks:", weekly["WEEK_NO"].nunique())

print("Average weekly sales:",
      round(weekly["weekly_sales"].mean(), 4))

print("Single-unit weekly records:",
      (weekly["weekly_sales"] == 1).sum())

print("Single-unit percentage:",
      round((weekly["weekly_sales"] == 1).mean() * 100, 2))


# ==========================================
# 2. PRODUCT-WISE STATISTICS
# ==========================================

summary = weekly.groupby("product_name").agg(

    records=("weekly_sales", "size"),

    average_sales=("weekly_sales", "mean"),

    median_sales=("weekly_sales", "median"),

    maximum_sales=("weekly_sales", "max"),

    average_purchase_days=(
        "observed_purchase_days", "mean"
    ),

    discounted_weeks=("discount_flag", "sum")
)

print("\n===== WEEKLY PRODUCT SUMMARY =====")

print(summary.round(3).to_string())


# ==========================================
# 3. STORE-PRODUCT HISTORY COVERAGE
# ==========================================

history = weekly.groupby([

    "STORE_ID",
    "PRODUCT_ID"

]).agg(

    observed_weeks=("WEEK_NO", "nunique"),

    discounted_weeks=("discount_flag", "sum"),

    first_week=("WEEK_NO", "min"),

    last_week=("WEEK_NO", "max")
)

history["normal_price_weeks"] = (

    history["observed_weeks"]
    - history["discounted_weeks"]
)

history["week_span"] = (

    history["last_week"]
    - history["first_week"]
    + 1
)

history["observation_coverage"] = (

    history["observed_weeks"]
    / history["week_span"]
)

print("\n===== HISTORY COVERAGE =====")

print("Store-product combinations:",
      len(history))

for minimum in [5, 10, 20, 30]:

    eligible = history[
        history["observed_weeks"] >= minimum
    ]

    print(
        f"At least {minimum} observed weeks:",
        len(eligible)
    )


# ==========================================
# 4. PRICE COMPARISON ELIGIBILITY
# ==========================================

eligible = history[

    (history["observed_weeks"] >= 10)

    &

    (history["discounted_weeks"] >= 3)

    &

    (history["normal_price_weeks"] >= 3)
]

print("\n===== PRICE COMPARISON ELIGIBILITY =====")

print("Eligible store-product combinations:",
      len(eligible))

eligible_rows = weekly.merge(

    eligible.reset_index()[[
        "STORE_ID",
        "PRODUCT_ID"
    ]],

    on=["STORE_ID", "PRODUCT_ID"],

    how="inner"
)

print("Eligible weekly records:",
      len(eligible_rows))

print("\nEligible records by product:")

print(
    eligible_rows["product_name"]
    .value_counts()
    .to_string()
)


# ==========================================
# 5. DISCOUNT COVERAGE
# ==========================================

weekly["discount_range"] = pd.cut(

    weekly["discount_percentage"],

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

print("\n===== WEEKLY DISCOUNT COVERAGE =====")

print(
    pd.crosstab(
        weekly["product_name"],
        weekly["discount_range"]
    ).to_string()
)


# ==========================================
# 6. VALIDATION
# ==========================================

assert (weekly["weekly_sales"] > 0).all()

assert (weekly["regular_price"] > 0).all()

assert np.isclose(

    weekly["weekly_sales"].sum(),

    df["daily_sales"].sum()
)

assert not weekly.duplicated([

    "STORE_ID",
    "PRODUCT_ID",
    "WEEK_NO"

]).any()

print("\nPASS: Weekly aggregation validated")


# ==========================================
# 7. SAVE ANALYSIS
# ==========================================

OUTPUT_DIR = ROOT / "data" / "processed"

weekly.to_csv(

    OUTPUT_DIR / "price_response_weekly.csv",

    index=False
)

history.to_csv(

    OUTPUT_DIR / "price_weekly_history.csv"
)

print("\n===== FILES SAVED =====")

print(
    OUTPUT_DIR / "price_response_weekly.csv"
)

print(
    OUTPUT_DIR / "price_weekly_history.csv"
)

print("\n===== WEEKLY ANALYSIS COMPLETED =====")
