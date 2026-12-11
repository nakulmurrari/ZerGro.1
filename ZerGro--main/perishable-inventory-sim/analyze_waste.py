
from pathlib import Path
import pandas as pd

ROOT = Path(__file__).resolve().parent

DATA_DIR = ROOT / "results" / "digital_twin" / "7_days"

OUTPUT_DIR = ROOT / "results" / "waste_analysis"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

# Load simulation results
baseline = pd.read_csv(
    DATA_DIR / "baseline_detailed_results.csv"
)

zergro = pd.read_csv(
    DATA_DIR / "zergro_detailed_results.csv"
)

products = pd.read_csv(
    ROOT / "data" / "synthetic" / "product_master.csv"
)

# Add product names
product_names = products[["sku_id", "product_name"]]

baseline = baseline.merge(product_names, on="sku_id", how="left")
zergro = zergro.merge(product_names, on="sku_id", how="left")


def compare_waste(columns):

    b = baseline.groupby(columns)["waste"].sum()
    z = zergro.groupby(columns)["waste"].sum()

    result = pd.concat(
        [b.rename("baseline_waste"),
         z.rename("zergro_waste")],
        axis=1
    ).fillna(0).reset_index()

    result["extra_waste"] = (
        result["zergro_waste"] -
        result["baseline_waste"]
    )

    return result.sort_values(
        "extra_waste", ascending=False
    )


# 1. Overall waste
baseline_waste = baseline["waste"].sum()
zergro_waste = zergro["waste"].sum()

print("\n===== OVERALL WASTE ANALYSIS =====")

print("Baseline waste:", baseline_waste)
print("ZerGro waste:", zergro_waste)
print("Extra waste:", zergro_waste - baseline_waste)

if baseline_waste > 0:
    change = (
        (zergro_waste - baseline_waste)
        / baseline_waste * 100
    )

    print(f"Waste change: {change:.2f}%")


# 2. Waste by product
product_waste = compare_waste(
    ["sku_id", "product_name"]
)

print("\n===== WASTE BY PRODUCT =====")
print(product_waste.to_string(index=False))


# 3. Waste by store
store_waste = compare_waste(["store_id"])

print("\n===== WASTE BY STORE =====")
print(store_waste.to_string(index=False))


# 4. Daily waste
daily_waste = compare_waste(["date"])
daily_waste = daily_waste.sort_values("date")

print("\n===== DAILY WASTE =====")
print(daily_waste.to_string(index=False))


# 5. Store-product waste
position_waste = compare_waste(
    ["store_id", "sku_id", "product_name"]
)

print("\n===== STORE-PRODUCT WASTE =====")

print(
    position_waste[
        position_waste["extra_waste"] > 0
    ].to_string(index=False)
)


# 6. Detailed comparison
keys = ["date", "store_id", "sku_id", "product_name"]

comparison = baseline.merge(
    zergro,
    on=keys,
    suffixes=("_baseline", "_zergro"),
    validate="one_to_one"
)

comparison["extra_waste"] = (
    comparison["waste_zergro"] -
    comparison["waste_baseline"]
)

problem_cases = comparison[
    comparison["extra_waste"] > 0
].copy()

problem_cases = problem_cases.sort_values(
    "extra_waste", ascending=False
)

display_columns = [
    "date",
    "store_id",
    "product_name",
    "opening_inventory_baseline",
    "opening_inventory_zergro",
    "demand_baseline",
    "demand_zergro",
    "sales_baseline",
    "sales_zergro",
    "markdown_percentage_baseline",
    "markdown_percentage_zergro",
    "waste_baseline",
    "waste_zergro",
    "extra_waste"
]

print("\n===== EXACT WASTE PROBLEM CASES =====")

print(
    problem_cases[display_columns]
    .to_string(index=False)
)


# 7. Potential missed markdown opportunities
missed_markdowns = problem_cases[
    problem_cases["markdown_percentage_zergro"] <
    problem_cases["markdown_percentage_baseline"]
]

print("\n===== POTENTIAL MISSED MARKDOWNS =====")

print(
    missed_markdowns[display_columns]
    .to_string(index=False)
)


# 8. Potential excess inventory
excess_inventory = zergro[
    (zergro["waste"] > 0) &
    (zergro["opening_inventory"] > zergro["demand"])
].copy()

print("\n===== POTENTIAL EXCESS INVENTORY =====")

print(
    excess_inventory[
        [
            "date",
            "store_id",
            "product_name",
            "opening_inventory",
            "demand",
            "sales",
            "waste",
            "markdown_percentage"
        ]
    ].to_string(index=False)
)


# 9. Potential transfer opportunities
transfer_opportunities = []

for row in zergro[zergro["waste"] > 0].itertuples():

    destinations = zergro[
        (zergro["date"] == row.date) &
        (zergro["sku_id"] == row.sku_id) &
        (zergro["store_id"] != row.store_id) &
        (zergro["stockouts"] > 0)
    ]

    for destination in destinations.itertuples():

        transfer_opportunities.append({
            "date": row.date,
            "product_name": row.product_name,
            "source_store": row.store_id,
            "destination_store": destination.store_id,
            "source_waste": row.waste,
            "destination_stockout": destination.stockouts,
            "potential_transfer_upper_bound": min(
                row.waste,
                destination.stockouts
            )
        })

transfer_columns = [
    "date",
    "product_name",
    "source_store",
    "destination_store",
    "source_waste",
    "destination_stockout",
    "potential_transfer_upper_bound"
]

transfer_df = pd.DataFrame(
    transfer_opportunities,
    columns=transfer_columns
)

print("\n===== POTENTIAL TRANSFER OPPORTUNITIES =====")

if transfer_df.empty:
    print("No potential opportunities found.")
else:
    print(transfer_df.to_string(index=False))


# 10. Save all analysis reports
product_waste.to_csv(
    OUTPUT_DIR / "product_waste.csv", index=False
)

store_waste.to_csv(
    OUTPUT_DIR / "store_waste.csv", index=False
)

daily_waste.to_csv(
    OUTPUT_DIR / "daily_waste.csv", index=False
)

position_waste.to_csv(
    OUTPUT_DIR / "store_product_waste.csv", index=False
)

problem_cases.to_csv(
    OUTPUT_DIR / "waste_problem_cases.csv", index=False
)

missed_markdowns.to_csv(
    OUTPUT_DIR / "potential_missed_markdowns.csv", index=False
)

excess_inventory.to_csv(
    OUTPUT_DIR / "potential_excess_inventory.csv", index=False
)

transfer_df.to_csv(
    OUTPUT_DIR / "potential_transfers.csv", index=False
)

print("\n===== ANALYSIS COMPLETED =====")
print("Reports saved to:", OUTPUT_DIR)
