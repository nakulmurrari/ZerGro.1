
from pathlib import Path
import pandas as pd

ROOT = Path(__file__).resolve().parent

DATA_DIR = (
    ROOT / "data" / "raw"
    / "price_response"
    / "dunnhumby"
    / "Price-response prediction"
)

transaction_path = DATA_DIR / "transaction_data.csv"
product_path = DATA_DIR / "product.csv"
causal_path = DATA_DIR / "causal_data.csv"

# ==========================================
# 1. CHECK FILES
# ==========================================

print("\n===== DATASET FILES =====")

for path in [
    transaction_path,
    product_path,
    causal_path
]:

    if not path.exists():
        raise FileNotFoundError(path)

    print(
        path.name,
        "| Size:",
        round(path.stat().st_size / 1024**2, 2),
        "MB"
    )

# ==========================================
# 2. LOAD PRODUCT DATA
# ==========================================

products = pd.read_csv(product_path)

print("\n===== PRODUCT DATASET =====")

print("Total products:", len(products))

print("Columns:", products.columns.tolist())

print("\nMissing values:")
print(products.isnull().sum())

print(
    "\nDuplicate product IDs:",
    products["PRODUCT_ID"].duplicated().sum()
)

print("\n===== PRODUCT DEPARTMENTS =====")

print(
    products["DEPARTMENT"]
    .value_counts()
    .to_string()
)

# ==========================================
# 3. FIND PERISHABLE PRODUCT CATEGORIES
# ==========================================

keywords = (
    r"\b(?:MILK|BREAD|BANANA|TOMATO|APPLE|"
    r"YOGURT|SPINACH|STRAWBERR|CARROT|MUSHROOM)"
)

commodity = (
    products["COMMODITY_DESC"]
    .fillna("")
    .astype(str)
)

subcommodity = (
    products["SUB_COMMODITY_DESC"]
    .fillna("")
    .astype(str)
)

mask = (
    commodity.str.contains(
        keywords, case=False, regex=True
    )
    |
    subcommodity.str.contains(
        keywords, case=False, regex=True
    )
)

candidates = products[mask]

print("\n===== POTENTIAL PERISHABLE PRODUCTS =====")

print("Candidate products:", len(candidates))

print(
    candidates.groupby([
        "DEPARTMENT",
        "COMMODITY_DESC"
    ])
    .size()
    .sort_values(ascending=False)
    .to_string()
)

# ==========================================
# 4. INSPECT TRANSACTION SAMPLE
# ==========================================

transactions = pd.read_csv(
    transaction_path,
    nrows=100000
)

print("\n===== TRANSACTION SAMPLE =====")

print("Sample records:", len(transactions))

print("Columns:", transactions.columns.tolist())

print("\nMissing values:")
print(transactions.isnull().sum())

print("\n===== TRANSACTION STATISTICS =====")

columns = [
    "QUANTITY",
    "SALES_VALUE",
    "RETAIL_DISC",
    "COUPON_DISC",
    "COUPON_MATCH_DISC"
]

print(
    transactions[columns]
    .describe()
    .to_string()
)

print("\n===== DATA QUALITY CHECKS =====")

print(
    "Non-positive quantities:",
    (transactions["QUANTITY"] <= 0).sum()
)

print(
    "Negative sales values:",
    (transactions["SALES_VALUE"] < 0).sum()
)

print(
    "Negative retail discounts:",
    (transactions["RETAIL_DISC"] < 0).sum()
)

print(
    "Positive retail discounts:",
    (transactions["RETAIL_DISC"] > 0).sum()
)

print(
    "Zero retail discounts:",
    (transactions["RETAIL_DISC"] == 0).sum()
)

print(
    "Sample day range:",
    transactions["DAY"].min(),
    "to",
    transactions["DAY"].max()
)

# ==========================================
# 5. MATCH PRODUCT AND TRANSACTION DATA
# ==========================================

matched = transactions[
    transactions["PRODUCT_ID"].isin(
        candidates["PRODUCT_ID"]
    )
]

print("\n===== MATCHED TRANSACTIONS =====")

print(
    "Candidate perishable transactions:",
    len(matched)
)

print(
    "Unique matched products:",
    matched["PRODUCT_ID"].nunique()
)

print(
    "Unique matched stores:",
    matched["STORE_ID"].nunique()
)

print("\nSample matched transactions:")

print(
    matched.head(10).to_string(index=False)
)

# ==========================================
# 6. INSPECT PROMOTIONAL DATA
# ==========================================

causal = pd.read_csv(
    causal_path,
    nrows=10000
)

print("\n===== PROMOTIONAL DATA SAMPLE =====")

print("Sample records:", len(causal))

print("Columns:", causal.columns.tolist())

print("\nDisplay values:")
print(causal["display"].value_counts())

print("\nMailer values:")
print(causal["mailer"].value_counts())

print("\n===== PRICE DATA VALIDATION COMPLETED =====")
