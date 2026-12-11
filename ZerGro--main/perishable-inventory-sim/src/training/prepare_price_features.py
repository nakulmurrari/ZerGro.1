
from pathlib import Path
import pandas as pd
import numpy as np


ROOT = Path(__file__).resolve().parents[2]

DATA_DIR = (
    ROOT / "data" / "raw"
    / "price_response"
    / "dunnhumby"
    / "Price-response prediction"
)

PROCESSED_DIR = ROOT / "data" / "processed"


# ==========================================
# 1. LOAD PROCESSED SALES DATA
# ==========================================

daily = pd.read_csv(
    PROCESSED_DIR / "price_response_daily.csv"
)

print("\n===== DAILY SALES DATA =====")

print("Total records:", len(daily))

print("Products:", daily["PRODUCT_ID"].nunique())

print("Stores:", daily["STORE_ID"].nunique())

selected_ids = set(daily["PRODUCT_ID"])

selected_stores = set(daily["STORE_ID"])


# ==========================================
# 2. PROCESS PROMOTIONAL DATA
# ==========================================

print("\n===== PROCESSING PROMOTIONAL DATA =====")

promotion_chunks = []

total_scanned = 0

total_matched = 0

reader = pd.read_csv(

    DATA_DIR / "causal_data.csv",

    usecols=[
        "PRODUCT_ID",
        "STORE_ID",
        "WEEK_NO",
        "display",
        "mailer"
    ],

    dtype={
        "display": str,
        "mailer": str
    },

    chunksize=500000
)

for index, chunk in enumerate(reader, 1):

    total_scanned += len(chunk)

    chunk = chunk[
        chunk["PRODUCT_ID"].isin(selected_ids)
        &
        chunk["STORE_ID"].isin(selected_stores)
    ].copy()

    chunk["display"] = (
        chunk["display"]
        .fillna("UNKNOWN")
        .str.strip()
    )

    chunk["mailer"] = (
        chunk["mailer"]
        .fillna("UNKNOWN")
        .str.strip()
    )

    total_matched += len(chunk)

    promotion_chunks.append(chunk)

    print(
        f"Chunk {index} | "
        f"Scanned: {total_scanned:,} | "
        f"Matched: {total_matched:,}"
    )

if not promotion_chunks:

    raise ValueError(
        "No promotional chunks found."
    )

promotions = pd.concat(
    promotion_chunks,
    ignore_index=True
)


# ==========================================
# 3. HANDLE DUPLICATE PROMOTION RECORDS
# ==========================================

keys = [
    "PRODUCT_ID",
    "STORE_ID",
    "WEEK_NO"
]

promotions = promotions.drop_duplicates()

print("\n===== PROMOTION DATA QUALITY =====")

print("Matched promotion rows:", len(promotions))

print(
    "Duplicate promotion keys:",
    promotions.duplicated(keys).sum()
)


def combine_codes(values):

    codes = sorted(set(values.astype(str)))

    if len(codes) == 1:
        return codes[0]

    return "MIXED"


promotions = promotions.groupby(
    keys,
    as_index=False
).agg(

    display=("display", combine_codes),

    mailer=("mailer", combine_codes)
)

assert not promotions.duplicated(keys).any()


# ==========================================
# 4. MERGE SALES AND PROMOTIONAL DATA
# ==========================================

original_rows = len(daily)

daily = daily.merge(

    promotions,

    on=keys,

    how="left",

    validate="many_to_one",

    indicator=True
)

matched = (
    daily["_merge"] == "both"
).sum()

print("\n===== PROMOTION MERGE =====")

print("Original daily records:", original_rows)

print("Merged daily records:", len(daily))

print("Matched promotion records:", matched)

print(
    "Unmatched promotion records:",
    original_rows - matched
)

print(
    "Promotion coverage:",
    round(matched / original_rows * 100, 2),
    "%"
)

assert len(daily) == original_rows

daily["promotion_data_available"] = (
    daily["_merge"] == "both"
).astype(int)

daily = daily.drop(columns=["_merge"])

# Missing promotion information is unknown,
# not necessarily absence of promotion.

daily["display"] = (
    daily["display"].fillna("UNKNOWN")
)

daily["mailer"] = (
    daily["mailer"].fillna("UNKNOWN")
)


# ==========================================
# 5. FILTER MIXED-PRICE DAYS
# ==========================================

print("\n===== MIXED PRICE FILTER =====")

mixed_rows = (
    daily["mixed_price_flag"] == 1
).sum()

print("Mixed-price records:", mixed_rows)

daily = daily[
    daily["mixed_price_flag"] == 0
].copy()

print("Remaining records:", len(daily))


# ==========================================
# 6. CREATE HISTORICAL SALES FEATURES
# ==========================================

daily = daily.sort_values([

    "STORE_ID",

    "PRODUCT_ID",

    "DAY"

]).reset_index(drop=True)

groups = daily.groupby([
    "STORE_ID",
    "PRODUCT_ID"
])

# Previous observed purchase day.
# This is not necessarily yesterday.

daily["previous_observed_sales"] = (
    groups["daily_sales"].shift(1)
)

daily["previous_observed_day"] = (
    groups["DAY"].shift(1)
)

daily["days_since_previous_sale"] = (

    daily["DAY"]

    - daily["previous_observed_day"]
)

# Average sales across the previous
# five observed purchase days.
# Current-day sales are excluded.

daily["previous_5_sales_average"] = (

    groups["daily_sales"]

    .transform(
        lambda values:
        values.shift(1)
        .rolling(
            window=5,
            min_periods=1
        )
        .mean()
    )
)

daily["previous_observed_price"] = (

    groups["selling_price"].shift(1)
)

daily["previous_observation_available"] = (

    daily["previous_observed_sales"]

    .notna()

    .astype(int)
)


# ==========================================
# 7. HANDLE MISSING HISTORICAL FEATURES
# ==========================================

history_columns = [

    "previous_observed_sales",

    "previous_5_sales_average",

    "previous_observed_price",

    "days_since_previous_sale"
]

print("\n===== HISTORICAL FEATURE COVERAGE =====")

print(
    daily[history_columns]
    .isnull()
    .sum()
)

# Keep rows with available purchase history.

daily = daily.dropna(
    subset=history_columns
).copy()

daily = daily.drop(
    columns=["previous_observed_day"]
)

daily["discount_percentage"] = (
    daily["discount_percentage"]
    .clip(lower=0)
)


# ==========================================
# 8. DEFINE MODEL FEATURES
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

target = "daily_sales"

features = (

    categorical_features

    + numeric_features
)

print("\n===== MODEL FEATURES =====")

print("Categorical:", categorical_features)

print("Numeric:", numeric_features)

print("Target:", target)


# ==========================================
# 9. CHRONOLOGICAL DATA SPLIT
# ==========================================

unique_days = np.sort(
    daily["DAY"].unique()
)

train_cutoff = unique_days[
    int(len(unique_days) * 0.70)
]

validation_cutoff = unique_days[
    int(len(unique_days) * 0.85)
]

daily["split"] = np.select(

    [
        daily["DAY"] < train_cutoff,

        daily["DAY"] < validation_cutoff
    ],

    [
        "train",

        "validation"
    ],

    default="test"
)

print("\n===== DATA SPLIT =====")

for split in [
    "train",
    "validation",
    "test"
]:

    subset = daily[
        daily["split"] == split
    ]

    print(
        split,
        "| Records:", len(subset),
        "| Days:",
        subset["DAY"].min(),
        "to",
        subset["DAY"].max()
    )

print("\n===== PRODUCT COVERAGE BY SPLIT =====")

print(
    pd.crosstab(
        daily["product_name"],
        daily["split"]
    ).to_string()
)


# ==========================================
# 10. FINAL VALIDATION
# ==========================================

assert not daily.empty

assert daily[features + [target]].notna().all().all()

assert (daily[target] > 0).all()

assert (daily["regular_price"] > 0).all()

assert (daily["discount_percentage"] >= 0).all()

assert (daily["discount_percentage"] < 100).all()

assert (
    daily["days_since_previous_sale"] > 0
).all()

assert not daily.duplicated([

    "STORE_ID",

    "PRODUCT_ID",

    "DAY"

]).any()

print("\nPASS: Feature validation")

print("\n===== FINAL DATASET =====")

print("Records:", len(daily))

print("Features:", len(features))

print("Products:", daily["sku_id"].nunique())

print("Missing model values:",

      daily[features + [target]]
      .isnull()
      .sum()
      .sum()
)


# ==========================================
# 11. SAVE TRAINING DATASET
# ==========================================

output_path = (

    PROCESSED_DIR

    / "price_response_training.csv"
)

daily.to_csv(
    output_path,
    index=False
)

print("\nDataset saved:", output_path)

print(
    "\n===== PRICE FEATURE PREPARATION COMPLETED ====="
)
