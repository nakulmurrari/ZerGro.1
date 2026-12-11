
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

OUTPUT_DIR = ROOT / "data" / "processed"

OUTPUT_DIR.mkdir(
    parents=True,
    exist_ok=True
)


# ==========================================
# 1. LOAD PRODUCT DATA
# ==========================================

products = pd.read_csv(
    DATA_DIR / "product.csv"
)

for column in [
    "DEPARTMENT",
    "COMMODITY_DESC",
    "SUB_COMMODITY_DESC"
]:

    products[column] = (
        products[column]
        .fillna("")
        .astype(str)
        .str.strip()
        .str.upper()
    )

department = products["DEPARTMENT"]

commodity = products["COMMODITY_DESC"]

subcategory = products["SUB_COMMODITY_DESC"]


# ==========================================
# 2. MAP ZERGRO PRODUCTS
# ==========================================

conditions = [

    # P001 - Milk
    (
        (department == "GROCERY")
        & (commodity == "FLUID MILK PRODUCTS")
        & (subcategory == "FLUID MILK WHITE ONLY")
    ),

    # P002 - Bread
    (
        (department == "GROCERY")
        & (commodity == "BAKED BREAD/BUNS/ROLLS")
        & subcategory.isin([
            "MAINSTREAM WHEAT/MULTIGRAIN BR",
            "PREMIUM BREAD",
            "MAINSTREAM WHITE BREAD",
            "DIET/LIGHT BREAD"
        ])
    ),

    # P003 - Banana
    (
        (department == "PRODUCE")
        & (commodity == "TROPICAL FRUIT")
        & (subcategory == "BANANAS")
    ),

    # P004 - Tomato
    (
        (department == "PRODUCE")
        & (commodity == "TOMATOES")
    ),

    # P005 - Apple
    (
        (department == "PRODUCE")
        & (commodity == "APPLES")
        & subcategory.str.startswith("APPLES")
    ),

    # P006 - Yogurt
    (
        (department == "GROCERY")
        & (commodity == "YOGURT")
    ),

    # P007 - Spinach
    (
        (department == "PRODUCE")
        & subcategory.isin([
            "SALAD SPINACH",
            "SPINACH BULK"
        ])
    ),

    # P008 - Strawberry
    (
        (department == "PRODUCE")
        & (commodity == "BERRIES")
        & (subcategory == "STRAWBERRIES")
    ),

    # P009 - Carrot
    (
        (department == "PRODUCE")
        & (commodity == "CARROTS")
    ),

    # P010 - Mushroom
    (
        (department == "PRODUCE")
        & (commodity == "MUSHROOMS")
        & (subcategory != "MUSHROOMS DRIED")
    )
]

sku_ids = [
    "P001", "P002", "P003",
    "P004", "P005", "P006",
    "P007", "P008", "P009",
    "P010"
]

product_names = {
    "P001": "Milk",
    "P002": "Bread",
    "P003": "Banana",
    "P004": "Tomato",
    "P005": "Apple",
    "P006": "Yogurt",
    "P007": "Spinach",
    "P008": "Strawberry",
    "P009": "Carrot",
    "P010": "Mushroom"
}

products["sku_id"] = np.select(
    conditions,
    sku_ids,
    default="OTHER"
)

selected = products[
    products["sku_id"] != "OTHER"
].copy()

selected["product_name"] = (
    selected["sku_id"].map(product_names)
)

print("\n===== SELECTED PRODUCTS =====")

print(
    selected.groupby([
        "sku_id",
        "product_name"
    ]).size()
)

print(
    "\nTotal selected products:",
    len(selected)
)

assert selected["PRODUCT_ID"].is_unique

selected.to_csv(
    OUTPUT_DIR / "price_product_mapping.csv",
    index=False
)

selected_ids = set(
    selected["PRODUCT_ID"]
)


# ==========================================
# 3. PROCESS TRANSACTIONS IN CHUNKS
# ==========================================

required_columns = [
    "DAY",
    "WEEK_NO",
    "PRODUCT_ID",
    "STORE_ID",
    "QUANTITY",
    "SALES_VALUE",
    "RETAIL_DISC",
    "COUPON_DISC",
    "COUPON_MATCH_DISC"
]

processed_chunks = []

total_rows = 0
matched_rows = 0
valid_rows = 0
coupon_rows = 0

print("\n===== PROCESSING TRANSACTIONS =====")

reader = pd.read_csv(
    DATA_DIR / "transaction_data.csv",
    usecols=required_columns,
    chunksize=200000
)

for index, chunk in enumerate(reader, 1):

    total_rows += len(chunk)

    chunk = chunk[
        chunk["PRODUCT_ID"].isin(selected_ids)
    ].copy()

    matched_rows += len(chunk)

    chunk = chunk.dropna()

    # Remove invalid purchases
    chunk = chunk[
        (chunk["QUANTITY"] > 0)
        & (chunk["SALES_VALUE"] > 0)
        & (chunk["RETAIL_DISC"] <= 0)
    ].copy()

    # Initially exclude coupon transactions
    # to isolate ordinary retail discounts.

    coupon_mask = (
        (chunk["COUPON_DISC"] != 0)
        | (chunk["COUPON_MATCH_DISC"] != 0)
    )

    coupon_rows += int(coupon_mask.sum())

    chunk = chunk[~coupon_mask].copy()

    # Provisional price reconstruction
    chunk["regular_value"] = (
        chunk["SALES_VALUE"]
        - chunk["RETAIL_DISC"]
    )

    chunk["selling_unit_price"] = (
        chunk["SALES_VALUE"]
        / chunk["QUANTITY"]
    )

    chunk["regular_unit_price"] = (
        chunk["regular_value"]
        / chunk["QUANTITY"]
    )

    chunk["discount_percentage"] = (
        -chunk["RETAIL_DISC"]
        / chunk["regular_value"]
        * 100
    )

    chunk = chunk[
        (chunk["regular_unit_price"] > 0)
        & (chunk["discount_percentage"] >= 0)
        & (chunk["discount_percentage"] < 100)
    ].copy()

    valid_rows += len(chunk)

    processed_chunks.append(chunk)

    print(
        f"Chunk {index} | "
        f"Total scanned: {total_rows:,} | "
        f"Valid matched: {valid_rows:,}"
    )

if not processed_chunks:

    raise ValueError(
        "No matching transactions found."
    )

transactions = pd.concat(
    processed_chunks,
    ignore_index=True
)

if transactions.empty:

    raise ValueError(
        "No valid transactions after cleaning."
    )

transactions = transactions.merge(
    selected[[
        "PRODUCT_ID",
        "sku_id",
        "product_name"
    ]],
    on="PRODUCT_ID",
    how="inner",
    validate="many_to_one"
)


# ==========================================
# 4. DATA CLEANING SUMMARY
# ==========================================

print("\n===== CLEANING SUMMARY =====")

print("Total scanned:", total_rows)

print("Matched transactions:", matched_rows)

print("Coupon transactions excluded:", coupon_rows)

print("Valid transactions:", len(transactions))

print(
    "Missing values:",
    transactions.isnull().sum().sum()
)

print("\n===== QUANTITY DISTRIBUTION =====")

print(
    transactions.groupby("product_name")[
        "QUANTITY"
    ].describe(
        percentiles=[0.95, 0.99]
    ).to_string()
)


# ==========================================
# 5. AGGREGATE DAILY SALES
# ==========================================

print("\n===== DAILY SALES AGGREGATION =====")

daily = transactions.groupby([

    "DAY",
    "WEEK_NO",
    "STORE_ID",
    "PRODUCT_ID",
    "sku_id",
    "product_name"

], as_index=False).agg(

    daily_sales=("QUANTITY", "sum"),

    sales_value=("SALES_VALUE", "sum"),

    regular_value=("regular_value", "sum"),

    transaction_count=("QUANTITY", "size"),

    minimum_price=("selling_unit_price", "min"),

    maximum_price=("selling_unit_price", "max")
)

daily["selling_price"] = (
    daily["sales_value"]
    / daily["daily_sales"]
)

daily["regular_price"] = (
    daily["regular_value"]
    / daily["daily_sales"]
)

daily["discount_percentage"] = (
    (
        daily["regular_value"]
        - daily["sales_value"]
    )
    / daily["regular_value"]
    * 100
)

daily["day_index_mod7"] = (
    (daily["DAY"] - 1) % 7
)

daily["discount_flag"] = (
    daily["discount_percentage"] > 0
).astype(int)

# Identify days with inconsistent selling prices.

daily["mixed_price_flag"] = (
    ~np.isclose(
        daily["minimum_price"],
        daily["maximum_price"],
        rtol=0.01,
        atol=0.001
    )
).astype(int)

daily = daily.sort_values([
    "STORE_ID",
    "PRODUCT_ID",
    "DAY"
]).reset_index(drop=True)


# ==========================================
# 6. DATASET STATISTICS
# ==========================================

print("\n===== PROCESSED DATASET =====")

print("Daily records:", len(daily))

print("Stores:", daily["STORE_ID"].nunique())

print("Products:", daily["PRODUCT_ID"].nunique())

print("ZerGro SKUs:", daily["sku_id"].nunique())

print(
    "Day range:",
    daily["DAY"].min(),
    "to",
    daily["DAY"].max()
)

print(
    "Discounted records:",
    daily["discount_flag"].sum()
)

print(
    "Non-discounted records:",
    (daily["discount_flag"] == 0).sum()
)

print(
    "Mixed-price daily records:",
    daily["mixed_price_flag"].sum()
)

print("\n===== PRODUCT-WISE SUMMARY =====")

summary = daily.groupby(
    "product_name"
).agg(

    records=("daily_sales", "size"),

    unique_products=("PRODUCT_ID", "nunique"),

    average_sales=("daily_sales", "mean"),

    maximum_sales=("daily_sales", "max"),

    discounted_days=("discount_flag", "sum"),

    average_discount=("discount_percentage", "mean")
)

print(summary.round(2).to_string())


# ==========================================
# 7. DISCOUNT COVERAGE
# ==========================================

daily["discount_range"] = pd.cut(

    daily["discount_percentage"],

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

print("\n===== DISCOUNT COVERAGE =====")

print(
    pd.crosstab(
        daily["product_name"],
        daily["discount_range"]
    ).to_string()
)


# ==========================================
# 8. VALIDATION
# ==========================================

assert (daily["daily_sales"] > 0).all()

assert (daily["selling_price"] > 0).all()

assert (
    daily["discount_percentage"] >= -0.000001
).all()

assert (
    daily["discount_percentage"] < 100
).all()

assert not daily.duplicated([
    "STORE_ID",
    "PRODUCT_ID",
    "DAY"
]).any()

assert np.isclose(
    daily["daily_sales"].sum(),
    transactions["QUANTITY"].sum()
)

print("\nPASS: Daily aggregation validated")


# ==========================================
# 9. SAVE PROCESSED DATA
# ==========================================

output_path = (
    OUTPUT_DIR / "price_response_daily.csv"
)

daily.to_csv(
    output_path,
    index=False
)

summary.to_csv(
    OUTPUT_DIR / "price_data_summary.csv"
)

print("\n===== FILES SAVED =====")

print(output_path)

print(
    OUTPUT_DIR / "price_product_mapping.csv"
)

print(
    OUTPUT_DIR / "price_data_summary.csv"
)

print(
    "\n===== PRICE DATA PREPROCESSING COMPLETED ====="
)
