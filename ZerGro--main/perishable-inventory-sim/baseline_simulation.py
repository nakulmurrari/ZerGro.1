import pandas as pd
import math


from src.simulation.inventory_simulator import InventorySimulator
from src.utils.performance_metrics import calculate_metrics
from src.config.settings import SIMULATION_DAYS, TRAINING_DAYS


sim = InventorySimulator()

print("=" * 60)
print("ZERGRO - BASELINE SIMULATION")
print("=" * 60)

# Use only historical training dates
training_dates = sorted(
    sim.history["date"].unique()
)[:TRAINING_DAYS]

training_data = sim.history[
    sim.history["date"].isin(training_dates)
]

# Calculate average historical demand
average_demand = training_data.groupby(
    ["store_id", "sku_id"]
)["actual_demand"].mean().to_dict()

daily_summaries = []

# Run 14-day simulation
for day in range(SIMULATION_DAYS):

    print("\n" + "-" * 60)
    print("DAY:", day + 1)
    print("DATE:", sim.current_date.date())
    print("-" * 60)

    # Conventional replenishment policy
    for store_id, sku_id in sim.inventory:

        stock = sim.get_inventory(
            store_id, sku_id
        )

        demand = average_demand[
            (store_id, sku_id)
        ]

        lead_time = int(
            sim.stores.loc[
                sim.stores["store_id"] == store_id,
                "lead_time_days"
            ].iloc[0]
        )

        # Include pending replenishment orders
        pending_quantity = sum(
            order["quantity"]
            for order in sim.pending_orders
            if order["store_id"] == store_id
            and order["sku_id"] == sku_id
        )

        inventory_position = (
            stock + pending_quantity
        )

        # Reorder point
        reorder_point = math.ceil(
            demand * (lead_time + 0.5)
        )

        # Target stock level
        target_stock = math.ceil(
            demand * (lead_time + 1.5)
        )

        # Schedule replenishment
        if inventory_position <= reorder_point:

            order_quantity = max(
                0,
                target_stock - inventory_position
            )

            if order_quantity > 0:

                sim.replenish(
                    store_id,
                    sku_id,
                    order_quantity
                )

        # Conventional markdown policy
        near_expiry = sim.get_near_expiry(
            store_id, sku_id
        )

        if near_expiry > 0:

            sim.markdown(
                store_id,
                sku_id,
                20
            )

    # Execute daily simulation
    result = sim.simulate_day()

    daily_summaries.append(result)

    print("Received:", result["received"])
    print("Demand:", result["demand"])
    print("Sales:", result["sales"])
    print("Waste:", result["waste"])
    print("Stockouts:", result["stockouts"])
    print("Revenue:", result["revenue"])
    print("Closing inventory:", result["closing_inventory"])


# Calculate final performance
metrics = calculate_metrics(sim)

print("\n" + "=" * 60)
print("BASELINE PERFORMANCE METRICS")
print("=" * 60)

for key, value in metrics.items():

    print(f"{key}: {value}")


# Validate inventory balance
expected_inventory = (
    sim.initial_inventory
    + sim.total_received
    - sim.total_sales
    - sim.total_waste
    - sim.donated_units
)

assert expected_inventory == sim.get_total_inventory()

assert (
    sim.total_sales + sim.total_stockouts
    == sim.total_demand
)

assert sim.day == SIMULATION_DAYS

assert len(sim.daily_records) == (
    SIMULATION_DAYS * len(sim.inventory)
)

print("\nInventory balance: PASSED")
print("Demand balance: PASSED")
print("Simulation duration: PASSED")
print("Daily records: PASSED")


# Save results
results_dir = sim.root / "results" / "tables"

results_dir.mkdir(
    parents=True,
    exist_ok=True
)

pd.DataFrame(daily_summaries).to_csv(
    results_dir / "baseline_daily_summary.csv",
    index=False
)

pd.DataFrame(sim.daily_records).to_csv(
    results_dir / "baseline_detailed_results.csv",
    index=False
)

pd.DataFrame([metrics]).to_csv(
    results_dir / "baseline_metrics.csv",
    index=False
)

pd.DataFrame(sim.action_logs).to_csv(
    results_dir / "baseline_action_logs.csv",
    index=False
)

print("\nBaseline results saved successfully!")

print("\nPhase 2 baseline simulation completed!")