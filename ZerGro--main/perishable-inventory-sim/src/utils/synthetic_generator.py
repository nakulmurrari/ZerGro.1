import pandas as pd
import numpy as np
from pathlib import Path

from src.config.settings import (
    HISTORICAL_DAYS,
    NUM_STORES,
    NUM_SKUS,
    RANDOM_SEED
)

rng = np.random.default_rng(RANDOM_SEED)

# Dataset location
ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT / "data" / "synthetic"

# Load master datasets
products = pd.read_csv(DATA_DIR / "product_master.csv")
stores = pd.read_csv(DATA_DIR / "store_master.csv")

# Historical dates
dates = pd.date_range(
    start="2026-01-01",
    periods=HISTORICAL_DAYS,
    freq="D"
)

records = []
batch_records = []
inventory = {}
batch_counter = 0

# Initialize inventory
for store in stores.itertuples(index=False):
    for product in products.itertuples(index=False):

        key = (store.store_id, product.sku_id)

        inventory[key] = []

# Generate daily historical records
for date in dates:

    day_of_week = date.dayofweek
    weekend = day_of_week >= 5

    temperature = round(
        rng.uniform(24, 35), 2
    )

    event_flag = int(rng.random() < 0.08)

    for store in stores.itertuples(index=False):

        for product in products.itertuples(index=False):

            key = (store.store_id, product.sku_id)
            batches = inventory[key]

            opening_inventory = sum(
                b["quantity"] for b in batches
            )

            # Base demand
            base_demand = (
                product.base_daily_demand
                * store.demand_multiplier
            )

            # Weekly demand variation
            weekend_factor = 1.15 if weekend else 1.0

            if store.store_type == "Commercial":
                weekend_factor = 0.8 if weekend else 1.15

            # Event-related demand variation
            event_factor = 1.25 if event_flag else 1.0

            # Weather-related demand variation
            weather_factor = 1.0

            if product.category == "Dairy":
                weather_factor += (temperature - 28) * 0.015

            # Historical promotion
            promotion_flag = int(rng.random() < 0.12)

            # Simulated historical replenishment
            stock_factor = rng.choice(
                         [0.8, 1.5, 2.5, 4.0, 5.0],
                         p=[0.10, 0.30, 0.30, 0.20, 0.10]
            )

            target_stock = int(base_demand * stock_factor)

            received_quantity = max(
                0, target_stock - opening_inventory
            )

            if received_quantity > 0:

                batch_counter += 1

                batches.append({
                    "batch_id": f"B{batch_counter:06d}",
                    "quantity": received_quantity,
                   "remaining_life": max(
                             1,
                      int(product.shelf_life_days)
                     - int(rng.choice(
                     [0, 1, 2],
                      p=[0.50, 0.30, 0.20]
    ))
)
                })

            # Identify near-expiry stock
            near_expiry = sum(
                b["quantity"]
                for b in batches
                if b["remaining_life"] <= 2
            )

            # Historical markdown policy
            if near_expiry > 0 and rng.random() < 0.25:
                markdown_percentage = int(
                    rng.choice([10, 20, 30])
                )
            elif promotion_flag:
                markdown_percentage = 10
            else:
                markdown_percentage = 0

            # Simulated price response
            price_factor = (
                1 + 1.5 * markdown_percentage / 100
            )

            # Expected demand
            expected_demand = (
                base_demand
                * weekend_factor
                * event_factor
                * weather_factor
                * price_factor
            )

            demand_shock = rng.choice(
                [0.4, 0.7, 1.0, 1.3, 1.6],
                p=[0.08, 0.12, 0.60, 0.12, 0.08]
          )

            actual_demand = int(
                rng.poisson(
                    max(1, expected_demand * demand_shock)
                )
            )
              
            available_inventory = sum(
                b["quantity"] for b in batches
            )

            sales_quantity = min(
                actual_demand,
                available_inventory
            )

            stockout_quantity = max(
                0, actual_demand - sales_quantity
            )

            # FEFO: First Expired, First Out
            batches.sort(
                key=lambda b: b["remaining_life"]
            )

            units_to_sell = sales_quantity

            for batch in batches:

                sold = min(
                    batch["quantity"],
                    units_to_sell
                )

                batch["quantity"] -= sold
                units_to_sell -= sold

                if units_to_sell == 0:
                    break

            # Separate discounted and full-price sales
            if markdown_percentage > 0:
                discounted_sales = sales_quantity
                full_price_sales = 0
            else:
                discounted_sales = 0
                full_price_sales = sales_quantity

            # Age inventory and calculate waste
            waste_quantity = 0

            for batch in batches:

                batch["remaining_life"] -= 1

                if batch["remaining_life"] <= 0:
                    waste_quantity += batch["quantity"]
                    batch["quantity"] = 0

            # Remove empty and expired batches
            batches[:] = [
                b for b in batches
                if b["quantity"] > 0
                and b["remaining_life"] > 0
            ]

            closing_inventory = sum(
                b["quantity"] for b in batches
            )

            # Weighted average remaining shelf life
            if closing_inventory > 0:

                remaining_shelf_life = sum(
                    b["quantity"] * b["remaining_life"]
                    for b in batches
                ) / closing_inventory

            else:
                remaining_shelf_life = 0

            # Financial calculations
            effective_price = (
                product.selling_price
                * (1 - markdown_percentage / 100)
            )

            revenue = sales_quantity * effective_price

            net_contribution = (
                revenue
                - sales_quantity * product.cost_price
                - waste_quantity * product.cost_price
            )

            # Save daily record
            records.append({
                "date": date.strftime("%Y-%m-%d"),
                "store_id": store.store_id,
                "sku_id": product.sku_id,
                "product_name": product.product_name,
                "day_of_week": day_of_week,
                "temperature": temperature,
                "event_flag": event_flag,
                "promotion_flag": promotion_flag,
                "opening_inventory": opening_inventory,
                "received_quantity": received_quantity,
                "actual_demand": actual_demand,
                "sales_quantity": sales_quantity,
                "full_price_sales": full_price_sales,
                "discounted_sales": discounted_sales,
                "markdown_percentage": markdown_percentage,
                "waste_quantity": waste_quantity,
                "closing_inventory": closing_inventory,
                "remaining_shelf_life": round(
                    remaining_shelf_life, 2
                ),
                "stockout_quantity": stockout_quantity,
                "cost_price": product.cost_price,
                "selling_price": product.selling_price,
                "revenue": round(revenue, 2),
                "net_contribution": round(
                    net_contribution, 2
                )
            })

            # Save batch-level inventory snapshot
            for batch in batches:

                batch_records.append({
                    "date": date.strftime("%Y-%m-%d"),
                    "store_id": store.store_id,
                    "sku_id": product.sku_id,
                    "batch_id": batch["batch_id"],
                    "quantity": batch["quantity"],
                    "remaining_shelf_life":
                        batch["remaining_life"]
                })

# Convert records into DataFrames
df = pd.DataFrame(records)
batch_df = pd.DataFrame(batch_records)

# Validate total records
expected_records = (
    NUM_STORES * NUM_SKUS * HISTORICAL_DAYS
)

assert len(df) == expected_records

# Validate inventory balance
assert (
    df["opening_inventory"]
    + df["received_quantity"]
    - df["sales_quantity"]
    - df["waste_quantity"]
    == df["closing_inventory"]
).all()

# Save datasets
df.to_csv(
    DATA_DIR / "synthetic_perishables.csv",
    index=False
)

batch_df.to_csv(
    DATA_DIR / "batch_inventory.csv",
    index=False
)

# Display summary
print("=" * 50)
print("ZERGRO - SYNTHETIC DATA GENERATION")
print("=" * 50)

print("Total historical records:", len(df))
print("Total batch records:", len(batch_df))
print("Number of stores:", df["store_id"].nunique())
print("Number of products:", df["sku_id"].nunique())
print("Historical days:", df["date"].nunique())

print("\nTotal demand:", df["actual_demand"].sum())
print("Total sales:", df["sales_quantity"].sum())
print("Total waste:", df["waste_quantity"].sum())
print("Total stockouts:", df["stockout_quantity"].sum())

print("\nInventory balance validation passed!")

print("\nGenerated files:")
print("1. synthetic_perishables.csv")
print("2. batch_inventory.csv")

print("\nSynthetic data generation successful!")