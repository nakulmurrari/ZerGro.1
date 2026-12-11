
import json

from src.simulation.inventory_simulator import InventorySimulator

from src.agents.demand_agent import DemandAgent

from src.agents.freshness_agent import FreshnessAgent

from src.agents.inventory_agent import InventoryRiskAgent

from src.agents.replenishment_agent import ReplenishmentAgent


# Initialize all agents

simulator = InventorySimulator()

demand_agent = DemandAgent()

freshness_agent = FreshnessAgent(simulator)

inventory_agent = InventoryRiskAgent(simulator)

replenishment_agent = ReplenishmentAgent(simulator)


forecast_date = str(
    simulator.current_date.date()
)


# Helper function for agent communication

def get_risk(store_id, sku_id):

    demand = demand_agent.predict(
        store_id=store_id,
        sku_id=sku_id,
        forecast_date=forecast_date,
        temperature=32
    )

    freshness = freshness_agent.analyze(
        store_id,
        sku_id
    )

    return inventory_agent.analyze(
        demand,
        freshness
    )


# TEST 1: Replenishment recommendation

print("\n===== REPLENISHMENT TEST =====")

risk = get_risk("S004", "P001")

result = replenishment_agent.recommend(risk)

print(json.dumps(result, indent=4))

assert result["status"] == "success"

assert result["recommended_quantity"] > 0

assert result["lead_time_days"] == 1

assert result["arrival_date"] == "2026-04-02"

assert result["recommended_quantity"] <= (
    result["available_storage_capacity"]
)

print("PASS: Replenishment recommendation")


# TEST 2: Pending order handling

print("\n===== PENDING ORDER TEST =====")

original_quantity = result["recommended_quantity"]

simulator.replenish(
    "S004",
    "P001",
    original_quantity
)

result = replenishment_agent.recommend(risk)

print("Pending quantity:", result["pending_quantity"])

print(
    "New recommended quantity:",
    result["recommended_quantity"]
)

assert result["pending_quantity"] == original_quantity

assert result["recommended_quantity"] == 0

print("PASS: Duplicate order prevention")


# Reset test simulator orders

simulator.pending_orders.clear()

simulator.action_logs.clear()


# TEST 3: Lead time validation

print("\n===== LEAD TIME TEST =====")

risk = get_risk("S003", "P006")

result = replenishment_agent.recommend(risk)

print("Store:", result["store_id"])

print("Lead time:", result["lead_time_days"])

print("Arrival date:", result["arrival_date"])

assert result["lead_time_days"] == 2

assert result["arrival_date"] == "2026-04-03"

print("PASS: Supplier lead time")


# TEST 4: Storage capacity constraint

print("\n===== STORAGE CAPACITY TEST =====")

original_capacity = (
    replenishment_agent.stores["S004"]["storage_capacity"]
)

try:

    replenishment_agent.stores["S004"][
        "storage_capacity"
    ] = 0

    risk = get_risk("S004", "P001")

    result = replenishment_agent.recommend(risk)

    assert result["recommended_quantity"] == 0

finally:

    replenishment_agent.stores["S004"][
        "storage_capacity"
    ] = original_capacity

print("PASS: Storage capacity constraint")


# TEST 5: Network-wide recommendations

print("\n===== NETWORK REPLENISHMENT ANALYSIS =====")

recommendations = []

for store_id, sku_id in simulator.inventory:

    risk = get_risk(store_id, sku_id)

    result = replenishment_agent.recommend(risk)

    recommendations.append(result)

    if result["recommended_quantity"] > 0:

        print(
            store_id,
            "|", result["product_name"],
            "| Demand:", result["predicted_daily_demand"],
            "| Stock:", result["current_inventory"],
            "| Order:", result["recommended_quantity"],
            "| Arrival:", result["arrival_date"],
            "| Cost:", result["estimated_purchase_cost"]
        )


# Validate all recommendations

assert len(recommendations) == 40

for result in recommendations:

    assert result["recommended_quantity"] >= 0

    assert result["recommended_quantity"] <= (
        result["available_storage_capacity"]
    )

    assert result["recommended_quantity"] <= (
        result["shelf_life_limit"]
    )


# Network summary

active_orders = [
    r for r in recommendations
    if r["recommended_quantity"] > 0
]

print("\n===== NETWORK SUMMARY =====")

print("Inventory positions:", len(recommendations))

print("Proposed orders:", len(active_orders))

print(
    "Total recommended units:",
    sum(
        r["recommended_quantity"]
        for r in active_orders
    )
)

print(
    "Total estimated purchase cost:",
    round(
        sum(
            r["estimated_purchase_cost"]
            for r in active_orders
        ),
        2
    )
)

# Ensure recommendations do not execute orders

assert len(simulator.pending_orders) == 0

print("PASS: Recommendation-only mode")

print("PASS: Network replenishment analysis")

print("\n===== ALL REPLENISHMENT AGENT TESTS PASSED =====")
