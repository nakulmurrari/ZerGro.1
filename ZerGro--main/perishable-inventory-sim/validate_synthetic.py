import pandas as pd
from pathlib import Path

from src.config.settings import (
    NUM_STORES,
    NUM_SKUS,
    HISTORICAL_DAYS
)

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data" / "synthetic"

# Load datasets
df = pd.read_csv(
    DATA_DIR / "synthetic_perishables.csv"
)

batches = pd.read_csv(
    DATA_DIR / "batch_inventory.csv"
)

print("=" * 50)
print("ZERGRO - DATA QUALITY VALIDATION")
print("=" * 50)

# 1. Check dataset size
expected = NUM_STORES * NUM_SKUS * HISTORICAL_DAYS

assert len(df) == expected
assert df["store_id"].nunique() == NUM_STORES
assert df["sku_id"].nunique() == NUM_SKUS
assert df["date"].nunique() == HISTORICAL_DAYS

print("Record count validation: PASSED")

# 2. Check missing values
assert not df.isnull().any().any()
assert not batches.isnull().any().any()

print("Missing value validation: PASSED")

# 3. Check duplicate records
assert not df.duplicated(
    subset=["date", "store_id", "sku_id"]
).any()

assert not batches.duplicated(
    subset=["date", "store_id", "sku_id", "batch_id"]
).any()

print("Duplicate validation: PASSED")

# 4. Check negative values
columns = [
    "opening_inventory",
    "received_quantity",
    "actual_demand",
    "sales_quantity",
    "waste_quantity",
    "closing_inventory",
    "stockout_quantity",
    "remaining_shelf_life"
]

assert (df[columns] >= 0).all().all()
assert (batches["quantity"] > 0).all()
assert (batches["remaining_shelf_life"] > 0).all()

print("Negative value validation: PASSED")

# 5. Check inventory balance
assert (
    df["opening_inventory"]
    + df["received_quantity"]
    - df["sales_quantity"]
    - df["waste_quantity"]
    == df["closing_inventory"]
).all()

print("Inventory balance validation: PASSED")

# 6. Check demand balance
assert (
    df["sales_quantity"]
    + df["stockout_quantity"]
    == df["actual_demand"]
).all()

print("Demand balance validation: PASSED")

# 7. Check sales balance
assert (
    df["full_price_sales"]
    + df["discounted_sales"]
    == df["sales_quantity"]
).all()

print("Sales balance validation: PASSED")

# 8. Check inventory continuity
keys = ["store_id", "sku_id"]

df = df.sort_values(keys + ["date"])

previous_closing = df.groupby(keys)[
    "closing_inventory"
].shift(1)

mask = previous_closing.notna()

assert (
    df.loc[mask, "opening_inventory"]
    == previous_closing[mask]
).all()

print("Inventory continuity validation: PASSED")

# 9. Check batch inventory consistency
batch_totals = batches.groupby(
    ["date", "store_id", "sku_id"]
)["quantity"].sum().reset_index()

batch_totals = batch_totals.rename(
    columns={"quantity": "batch_total"}
)

comparison = df.merge(
    batch_totals,
    on=["date", "store_id", "sku_id"],
    how="outer",
    validate="one_to_one"
)

comparison["batch_total"] = (
    comparison["batch_total"].fillna(0)
)

assert (
    comparison["closing_inventory"]
    == comparison["batch_total"]
).all()

print("Batch inventory validation: PASSED")

# 10. Calculate performance metrics
total_demand = df["actual_demand"].sum()
total_sales = df["sales_quantity"].sum()
total_waste = df["waste_quantity"].sum()
total_stockouts = df["stockout_quantity"].sum()
total_received = df["received_quantity"].sum()

initial_inventory = df.groupby(keys)[
    "opening_inventory"
].first().sum()

total_supply = initial_inventory + total_received

waste_rate = total_waste / total_supply * 100
availability = total_sales / total_demand * 100
stockout_rate = total_stockouts / total_demand * 100

total_revenue = df["revenue"].sum()
net_contribution = df["net_contribution"].sum()

print("\n" + "=" * 50)
print("HISTORICAL PERFORMANCE METRICS")
print("=" * 50)

print("Total demand:", total_demand)
print("Total sales:", total_sales)
print("Total received:", total_received)
print("Total waste:", total_waste)
print("Total stockouts:", total_stockouts)

print(f"Waste rate: {waste_rate:.2f}%")
print(f"Availability: {availability:.2f}%")
print(f"Stockout rate: {stockout_rate:.2f}%")

print(f"Total revenue: Rs. {total_revenue:,.2f}")
print(f"Net contribution: Rs. {net_contribution:,.2f}")

# 11. Product-wise waste analysis
product_waste = df.groupby(
    "product_name"
)["waste_quantity"].sum().sort_values(
    ascending=False
)

print("\nPRODUCT-WISE WASTE")
print(product_waste)

# 12. Store-wise waste analysis
store_waste = df.groupby(
    "store_id"
)["waste_quantity"].sum().sort_values(
    ascending=False
)

print("\nSTORE-WISE WASTE")
print(store_waste)

# 13. Check waste and stockout scenarios
waste_events = (df["waste_quantity"] > 0).sum()

stockout_events = (
    df["stockout_quantity"] > 0
).sum()

near_expiry_batches = (
    batches["remaining_shelf_life"] <= 2
).sum()

print("\nSCENARIO ANALYSIS")
print("Waste events:", waste_events)
print("Stockout events:", stockout_events)
print("Near-expiry batch snapshots:", near_expiry_batches)

print("\nAll data quality validations passed!")
print("Phase 1 completed successfully!")