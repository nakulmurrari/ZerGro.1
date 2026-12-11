
import json

from src.simulation.inventory_simulator import InventorySimulator

from src.agents.demand_agent import DemandAgent

from src.agents.freshness_agent import FreshnessAgent

from src.agents.inventory_agent import InventoryRiskAgent


# Initialize all components

simulator = InventorySimulator()

demand_agent = DemandAgent()

freshness_agent = FreshnessAgent(simulator)

inventory_agent = InventoryRiskAgent(simulator)


forecast_date = str(
    simulator.current_date.date()
)


# TEST 1: Agent communication

print("\n===== MULTI-AGENT COMMUNICATION TEST =====")

demand = demand_agent.predict(
    store_id="S001",
    sku_id="P001",
    forecast_date=forecast_date,
    temperature=32
)

freshness = freshness_agent.analyze(
    store_id="S001",
    sku_id="P001"
)

risk = inventory_agent.analyze(
    demand,
    freshness
)

print(json.dumps(risk, indent=4))

assert risk["status"] == "success"

assert risk["expected_stockout"] >= 0

assert risk["expected_waste"] >= 0

assert risk["expected_waste"] <= (
    risk["sellable_inventory"]
)

assert risk["near_expiry_waste"] <= (
    risk["near_expiry_quantity"]
)

print("\nPASS: Multi-agent communication")


# TEST 2: Controlled waste risk

print("\n===== CONTROLLED WASTE TEST =====")

test_demand = {
    "store_id": "S001",
    "sku_id": "P001",
    "forecast_date": forecast_date,
    "predicted_demand": 65
}

test_freshness = {
    "date": forecast_date,
    "store_id": "S001",
    "sku_id": "P001",
    "product_name": "Milk",
    "sellable_quantity": 136,
    "near_expiry_quantity": 136,
    "expired_quantity": 0,
    "batches": [
        {
            "batch_id": "TEST001",
            "quantity": 136,
            "remaining_shelf_life": 2
        }
    ]
}

result = inventory_agent.analyze(
    test_demand,
    test_freshness
)

assert result["expected_waste"] == 6

assert result["near_expiry_waste"] == 6

assert result["expected_stockout"] == 0

print("Expected waste:", result["expected_waste"])

print("PASS: Waste risk calculation")


# TEST 3: Controlled stockout risk

print("\n===== CONTROLLED STOCKOUT TEST =====")

test_demand["predicted_demand"] = 100

test_freshness["sellable_quantity"] = 40

test_freshness["near_expiry_quantity"] = 0

test_freshness["batches"] = [
    {
        "batch_id": "TEST002",
        "quantity": 40,
        "remaining_shelf_life": 5
    }
]

result = inventory_agent.analyze(
    test_demand,
    test_freshness
)

assert result["expected_stockout"] == 60

assert result["expected_waste"] == 0

print(
    "Expected stockout:",
    result["expected_stockout"]
)

print("PASS: Stockout risk calculation")


# TEST 4: Entire grocery network

print("\n===== NETWORK RISK ANALYSIS =====")

network_results = []

for store_id, sku_id in simulator.inventory:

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

    risk = inventory_agent.analyze(
        demand,
        freshness
    )

    network_results.append(risk)

    if risk["risk_types"] != ["Healthy Inventory"]:

        print(
            store_id,
            "|", risk["product_name"],
            "| Demand:", risk["predicted_daily_demand"],
            "| Inventory:", risk["sellable_inventory"],
            "| Stockout:", risk["expected_stockout"],
            "| Waste:", risk["expected_waste"],
            "| Actions:", risk["candidate_actions"]
        )


print("\n===== NETWORK SUMMARY =====")

print(
    "Inventory positions:",
    len(network_results)
)

print(
    "Total predicted demand:",
    sum(
        r["predicted_daily_demand"]
        for r in network_results
    )
)

print(
    "Total expected stockouts:",
    sum(
        r["expected_stockout"]
        for r in network_results
    )
)

print(
    "Total expected waste:",
    sum(
        r["expected_waste"]
        for r in network_results
    )
)

print(
    "Near-expiry waste risk:",
    sum(
        r["near_expiry_waste"]
        for r in network_results
    )
)

assert len(network_results) == 40

for result in network_results:

    assert result["expected_stockout"] >= 0

    assert result["expected_waste"] >= 0

    assert result["expected_waste"] <= (
        result["sellable_inventory"]
    )

print("\nPASS: Network risk analysis")

print("\n===== ALL INVENTORY AGENT TESTS PASSED =====")
