
import math
import json
import pandas as pd

from copy import deepcopy
from pathlib import Path

from src.simulation.inventory_simulator import InventorySimulator
from src.agents.demand_agent import DemandAgent
from src.agents.freshness_agent import FreshnessAgent
from src.agents.inventory_agent import InventoryRiskAgent
from src.agents.replenishment_agent import ReplenishmentAgent


print("\n===== ADAPTIVE REPLENISHMENT TEST =====")

# Initialize simulator and agents

simulator = InventorySimulator()

demand_agent = DemandAgent()

freshness_agent = FreshnessAgent(simulator)

inventory_agent = InventoryRiskAgent(simulator)

replenishment_agent = ReplenishmentAgent(simulator)


# TEST 1: Historical forecast errors

print("\n===== TEST 1: FORECAST ERROR DATA =====")

errors = replenishment_agent.forecast_errors

assert not errors.empty, "Historical predictions are missing."

assert "forecast_error" in errors.columns

assert not errors["forecast_error"].isna().any()

assert (
    errors["forecast_error"]
    == errors["actual_demand"] - errors["predicted_demand"]
).all()

print("Historical records:", len(errors))

print(
    "Historical MAE:",
    round(errors["forecast_error"].abs().mean(), 2)
)

print("PASS: Historical forecast errors loaded")


# TEST 2: Adaptive safety stock

print("\n===== TEST 2: ADAPTIVE SAFETY STOCK =====")

milk_buffer = replenishment_agent.calculate_safety_stock(
    "S001",
    "P001",
    60,
    1,
    5
)

fixed_buffer = math.ceil(60 * 0.10)

print("Product: Milk")
print("Predicted demand:", 60)
print("Fixed safety stock:", fixed_buffer)
print("Adaptive safety stock:", milk_buffer)

assert milk_buffer >= fixed_buffer

assert milk_buffer <= math.ceil(60 * 0.40)

print("PASS: Adaptive safety stock")


# TEST 3: Shelf-life protection

print("\n===== TEST 3: SHELF-LIFE PROTECTION =====")

bread_buffer = replenishment_agent.calculate_safety_stock(
    "S001",
    "P002",
    50,
    1,
    3
)

print("Product: Bread")
print("Predicted demand:", 50)
print("Adaptive safety stock:", bread_buffer)
print("Maximum allowed:", math.ceil(50 * 0.25))

assert bread_buffer <= math.ceil(50 * 0.25)

print("PASS: Short shelf-life protection")


# TEST 4: Lead-time uncertainty

print("\n===== TEST 4: LEAD-TIME UNCERTAINTY =====")

one_day_buffer = replenishment_agent.calculate_safety_stock(
    "S001",
    "P001",
    60,
    1,
    5
)

two_day_buffer = replenishment_agent.calculate_safety_stock(
    "S001",
    "P001",
    60,
    2,
    5
)

print("One-day buffer:", one_day_buffer)
print("Two-day buffer:", two_day_buffer)

assert two_day_buffer >= one_day_buffer

print("PASS: Lead-time uncertainty")


# TEST 5: Zero demand

print("\n===== TEST 5: ZERO DEMAND =====")

zero_buffer = replenishment_agent.calculate_safety_stock(
    "S001",
    "P001",
    0,
    1,
    5
)

assert zero_buffer == 0

print("PASS: Zero demand does not create safety stock")


# TEST 6: Missing forecast error fallback

print("\n===== TEST 6: FALLBACK SAFETY STOCK =====")

original_errors = replenishment_agent.forecast_errors

try:

    replenishment_agent.forecast_errors = pd.DataFrame()

    fallback_buffer = replenishment_agent.calculate_safety_stock(
        "S001",
        "P001",
        60,
        1,
        5
    )

    assert fallback_buffer == 6

finally:

    replenishment_agent.forecast_errors = original_errors

print("Fallback safety stock:", fallback_buffer)

print("PASS: Fixed buffer fallback")


# TEST 7: Future data leakage protection

print("\n===== TEST 7: DATA LEAKAGE PROTECTION =====")

original_errors = replenishment_agent.forecast_errors

original_buffer = replenishment_agent.calculate_safety_stock(
    "S001",
    "P001",
    60,
    1,
    5
)

future_errors = pd.DataFrame([
    {
        "date": simulator.current_date + pd.Timedelta(days=1),
        "store_id": "S001",
        "sku_id": "P001",
        "forecast_error": 10000
    }
    for _ in range(100)
])

try:

    replenishment_agent.forecast_errors = pd.concat(
        [original_errors, future_errors],
        ignore_index=True
    )

    new_buffer = replenishment_agent.calculate_safety_stock(
        "S001",
        "P001",
        60,
        1,
        5
    )

    assert new_buffer == original_buffer

finally:

    replenishment_agent.forecast_errors = original_errors

print("PASS: Future forecast errors ignored")


# TEST 8: Controlled replenishment recommendation

print("\n===== TEST 8: REPLENISHMENT RECOMMENDATION =====")

controlled_simulator = deepcopy(simulator)

controlled_simulator.inventory[("S004", "P001")] = []

controlled_simulator.pending_orders = []

controlled_agent = ReplenishmentAgent(
    controlled_simulator
)

risk_result = {
    "date": str(controlled_simulator.current_date.date()),
    "store_id": "S004",
    "sku_id": "P001",
    "predicted_daily_demand": 70,
    "sellable_inventory": 0
}

recommendation = controlled_agent.recommend(
    risk_result
)

print(json.dumps(recommendation, indent=2, default=str))

assert recommendation["status"] == "success"

assert recommendation["recommended_quantity"] > 0

assert recommendation["requires_approval"] is True

assert (
    recommendation["recommended_quantity"]
    <= recommendation["available_storage_capacity"]
)

assert (
    recommendation["recommended_quantity"]
    <= recommendation["shelf_life_limit"]
)

assert (
    recommendation["recommended_quantity"]
    <= recommendation["required_quantity"]
)

print("PASS: Valid replenishment recommendation")


# TEST 9: Duplicate order prevention

print("\n===== TEST 9: DUPLICATE ORDER PREVENTION =====")

quantity = recommendation["recommended_quantity"]

controlled_simulator.replenish(
    "S004",
    "P001",
    quantity
)

second_recommendation = controlled_agent.recommend(
    risk_result
)

print(
    "Existing pending quantity:",
    second_recommendation["pending_quantity"]
)

print(
    "Additional recommended quantity:",
    second_recommendation["recommended_quantity"]
)

assert second_recommendation["pending_quantity"] == quantity

# If the first order fully satisfies the requirement,
# the agent must not place another order.

if quantity == recommendation["required_quantity"]:

    assert second_recommendation["recommended_quantity"] == 0

else:

    remaining_requirement = max(
        0,
        recommendation["required_quantity"] - quantity
    )

    assert (
        second_recommendation["recommended_quantity"]
        <= remaining_requirement
    )

print("PASS: Duplicate orders prevented")


# TEST 10: Storage capacity restriction

print("\n===== TEST 10: STORAGE CAPACITY =====")

capacity_simulator = deepcopy(simulator)

capacity_agent = ReplenishmentAgent(
    capacity_simulator
)

capacity_agent.stores["S004"]["storage_capacity"] = 0

capacity_result = capacity_agent.recommend(
    risk_result
)

assert capacity_result["recommended_quantity"] == 0

assert capacity_result["available_storage_capacity"] == 0

print("PASS: Storage capacity respected")


# TEST 11: Network-wide recommendations

print("\n===== TEST 11: NETWORK RECOMMENDATIONS =====")

inventory_before = deepcopy(simulator.inventory)

pending_before = deepcopy(simulator.pending_orders)

logs_before = deepcopy(simulator.action_logs)

results = []

for store_id in simulator.stores["store_id"]:

    for sku_id in simulator.products["sku_id"]:

        demand = demand_agent.predict(
            store_id=store_id,
            sku_id=sku_id,
            forecast_date=simulator.current_date,
            temperature=32,
            event_flag=0,
            promotion_flag=0
        )

        freshness = freshness_agent.analyze(
            store_id,
            sku_id
        )

        risk = inventory_agent.analyze(
            demand,
            freshness
        )

        result = replenishment_agent.recommend(risk)

        assert result["status"] == "success"

        assert result["recommended_quantity"] >= 0

        assert (
            result["recommended_quantity"]
            <= result["available_storage_capacity"]
        )

        assert (
            result["recommended_quantity"]
            <= result["shelf_life_limit"]
        )

        assert (
            result["recommended_quantity"]
            <= result["required_quantity"]
        )

        assert result["requires_approval"] == (
            result["recommended_quantity"] > 0
        )

        results.append(result)

        print(
            store_id,
            result["product_name"],
            "| Demand:", result["predicted_daily_demand"],
            "| Fixed buffer:", result["fixed_safety_stock"],
            "| Adaptive buffer:", result["safety_stock"],
            "| Order:", result["recommended_quantity"]
        )

expected_positions = (
    len(simulator.stores)
    * len(simulator.products)
)

assert len(results) == expected_positions

print("PASS: All network positions analyzed")


# TEST 12: Live inventory safety

print("\n===== TEST 12: LIVE INVENTORY SAFETY =====")

assert simulator.inventory == inventory_before

assert simulator.pending_orders == pending_before

assert simulator.action_logs == logs_before

print("PASS: Recommendations did not modify live inventory")


# NETWORK SUMMARY

df = pd.DataFrame(results)

proposed_orders = df[
    df["recommended_quantity"] > 0
]

improved_buffers = df[
    df["additional_safety_stock"] > 0
]

print("\n===== NETWORK SUMMARY =====")

print(
    "Inventory positions:",
    len(df)
)

print(
    "Positions with increased safety stock:",
    len(improved_buffers)
)

print(
    "Proposed replenishment orders:",
    len(proposed_orders)
)

print(
    "Total fixed safety stock:",
    int(df["fixed_safety_stock"].sum())
)

print(
    "Total adaptive safety stock:",
    int(df["safety_stock"].sum())
)

print(
    "Additional safety stock:",
    int(df["additional_safety_stock"].sum())
)

print(
    "Total recommended order quantity:",
    int(df["recommended_quantity"].sum())
)

print(
    "Estimated purchase cost:",
    round(df["estimated_purchase_cost"].sum(), 2)
)


# Save results

output_dir = Path("results")

output_dir.mkdir(
    parents=True,
    exist_ok=True
)

output_path = (
    output_dir / "adaptive_replenishment_results.csv"
)

df.to_csv(
    output_path,
    index=False
)

print("\nResults saved:", output_path)

print("\n===== ALL ADAPTIVE REPLENISHMENT TESTS PASSED =====")
