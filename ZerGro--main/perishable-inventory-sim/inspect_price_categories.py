
from pathlib import Path
import pandas as pd

ROOT = Path(__file__).resolve().parent

DATA_DIR = (
    ROOT / "data" / "raw"
    / "price_response"
    / "dunnhumby"
    / "Price-response prediction"
)

products = pd.read_csv(
    DATA_DIR / "product.csv"
)

text_columns = [
    "DEPARTMENT",
    "COMMODITY_DESC",
    "SUB_COMMODITY_DESC",
    "CURR_SIZE_OF_PRODUCT"
]

for column in text_columns:

    products[column] = (
        products[column]
        .fillna("")
        .astype(str)
        .str.strip()
        .str.upper()
    )


# ==========================================
# 1. PRELIMINARY PRODUCT MAPPING
# ==========================================

category_mapping = {

    "Milk": [
        "FLUID MILK PRODUCTS"
    ],

    "Bread": [
        "BAKED BREAD/BUNS/ROLLS",
        "BREAD"
    ],

    "Banana": [
        "TROPICAL FRUIT"
    ],

    "Tomato": [
        "TOMATOES"
    ],

    "Apple": [
        "APPLES"
    ],

    "Yogurt": [
        "YOGURT"
    ],

    "Spinach": [
        "SALAD MIX",
        "VEGETABLES SALAD",
        "VEGETABLES - ALL OTHERS"
    ],

    "Strawberry": [
        "BERRIES"
    ],

    "Carrot": [
        "CARROTS"
    ],

    "Mushroom": [
        "MUSHROOMS"
    ]
}

allowed_departments = [
    "GROCERY",
    "PRODUCE",
    "PASTRY",
    "DAIRY DELI",
    "GRO BAKERY"
]


# ==========================================
# 2. INSPECT SUBCATEGORIES
# ==========================================

for product_name, categories in (
    category_mapping.items()
):

    matched = products[
        products["COMMODITY_DESC"].isin(
            categories
        )
        &
        products["DEPARTMENT"].isin(
            allowed_departments
        )
    ]

    print(
        f"\n===== {product_name.upper()} ====="
    )

    print(
        "Candidate products:",
        len(matched)
    )

    print("\nSubcategories:")

    print(
        matched.groupby([
            "DEPARTMENT",
            "COMMODITY_DESC",
            "SUB_COMMODITY_DESC"
        ])
        .size()
        .sort_values(ascending=False)
        .to_string()
    )


# ==========================================
# 3. SEARCH EXACT PRODUCT KEYWORDS
# ==========================================

keywords = {
    "Banana": "BANANA",
    "Spinach": "SPINACH",
    "Strawberry": "STRAWBERR"
}

for product_name, keyword in keywords.items():

    matched = products[
        (
            products["COMMODITY_DESC"]
            .str.contains(keyword, regex=False)
            |
            products["SUB_COMMODITY_DESC"]
            .str.contains(keyword, regex=False)
        )
        &
        (products["DEPARTMENT"] == "PRODUCE")
    ]

    print(
        f"\n===== EXACT SEARCH: "
        f"{product_name.upper()} ====="
    )

    print(
        "Matched products:",
        len(matched)
    )

    print(
        matched.groupby([
            "COMMODITY_DESC",
            "SUB_COMMODITY_DESC"
        ])
        .size()
        .to_string()
    )


# ==========================================
# 4. INSPECT PRODUCT SIZE AND UNITS
# ==========================================

print("\n===== PRODUCT SIZE EXAMPLES =====")

selected_categories = [
    "FLUID MILK PRODUCTS",
    "TROPICAL FRUIT",
    "TOMATOES",
    "APPLES",
    "BERRIES",
    "CARROTS",
    "MUSHROOMS"
]

for category in selected_categories:

    matched = products[
        products["COMMODITY_DESC"] == category
    ]

    print(f"\nCategory: {category}")

    print(
        matched["CURR_SIZE_OF_PRODUCT"]
        .value_counts()
        .head(10)
        .to_string()
    )


print(
    "\n===== CATEGORY INSPECTION COMPLETED ====="
)
