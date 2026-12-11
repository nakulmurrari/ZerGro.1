
import json
import copy

from src.simulation.inventory_simulator import InventorySimulator

from src.agents.demand_agent import DemandAgent

from src.agents.freshness_agent import FreshnessAgent

from src.agents.inventory_agent import InventoryRiskAgent

from src.agents.transfer_agent import TransferAgent


# Initialize agents

simulator = InventorySimulator()

demand_agent = DemandAgent()

freshness_agent = FreshnessAgent(simulator)

inventory_agent = InventoryRiskAgent(simulator)

transfer_agent = TransferAgent(simulator)


forecast_date = str(
    simulator.current_date.date()
)


# Helper function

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


# TEST 1: Milk transfer recommendation

print("\n===== MILK TRANSFER TEST =====")

source = get_risk("S001", "P001")

destination = get_risk("S004", "P001")

result = transfer_agent.recommend(
    source,
    destination
)

print(json.dumps(result, indent=4))

assert result["status"] == "success"

assert result["recommended_quantity"] == 6

assert result["expected_waste_reduction"] == 6

assert result["expected_stockout_reduction"] == 6

assert result["transport_cost"] == 12

assert result["expected_profit_change"] == 180

print("PASS: Milk transfer recommendation")


# TEST 2: Bread transfer recommendation

print("\n===== BREAD TRANSFER TEST =====")

source = get_risk("S001", "P002")

destination = get_risk("S002", "P002")

result = transfer_agent.recommend(
    source,
    destination
)

print(
    "Source:", result["source_store"]
)

print(
    "Destination:", result["destination_store"]
)

print(
    "Recommended quantity:",
    result["recommended_quantity"]
)

print(
    "Expected waste reduction:",
    result["expected_waste_reduction"]
)

print(
    "Expected stockout reduction:",
    result["expected_stockout_reduction"]
)

assert result["recommended_quantity"] == 22

assert result["expected_waste_reduction"] == 22

assert result["expected_stockout_reduction"] == 22

print("PASS: Bread transfer recommendation")


# TEST 3: Truck capacity constraint

print("\n===== TRUCK CAPACITY TEST =====")

original_capacity = transfer_agent.truck_capacity

try:

    transfer_agent.truck_capacity = 3

    source = get_risk("S001", "P001")

    destination = get_risk("S004", "P001")

    result = transfer_agent.recommend(
        source,
        destination
    )

    assert result["recommended_quantity"] == 3

    print(
        "Truck capacity:",
        transfer_agent.truck_capacity
    )

    print(
        "Recommended quantity:",
        result["recommended_quantity"]
    )

finally:

    transfer_agent.truck_capacity = original_capacity

print("PASS: Truck capacity constraint")


# TEST 4: Shelf-life constraint

print("\n===== SHELF LIFE TEST =====")

key = ("S001", "P001")

original_batches = copy.deepcopy(
    simulator.inventory[key]
)

try:

    simulator.inventory[key] = [
        {
            "batch_id": "TEST001",
            "quantity": 200,
            "remaining_life": 1
        }
    ]

    source = get_risk("S001", "P001")

    destination = get_risk("S004", "P001")

    result = transfer_agent.recommend(
        source,
        destination
    )

    assert result["eligible_quantity"] == 0

    assert result["recommended_quantity"] == 0

finally:

    simulator.inventory[key] = original_batches

print("PASS: Shelf-life constraint")


# TEST 5: Destination capacity

print("\n===== DESTINATION CAPACITY TEST =====")

original_capacity = transfer_agent.stores[
    "S004"
]["storage_capacity"]

try:

    transfer_agent.stores[
        "S004"
    ]["storage_capacity"] = 0

    source = get_risk("S001", "P001")

    destination = get_risk("S004", "P001")

    result = transfer_agent.recommend(
        source,
        destination
    )

    assert result["recommended_quantity"] == 0

finally:

    transfer_agent.stores[
        "S004"
    ]["storage_capacity"] = original_capacity

print("PASS: Destination capacity constraint")


# TEST 6: Protect source store demand

print("\n===== SOURCE PROTECTION TEST =====")

source = get_risk("S001", "P001")

destination = get_risk("S004", "P001")

scenario = transfer_agent.evaluate_transfer(
    source,
    destination,
    30
)

assert scenario["source_stockouts_after"] > (
    scenario["source_stockouts_before"]
)

result = transfer_agent.recommend(
    source,
    destination
)

assert result["recommended_quantity"] == 6

print("Unsafe transfer quantity: 30")

print(
    "Safe recommended quantity:",
    result["recommended_quantity"]
)

print("PASS: Source demand protection")


# TEST 7: Network-wide transfer recommendations

print("\n===== NETWORK TRANSFER ANALYSIS =====")

inventory_before = copy.deepcopy(
    simulator.inventory
)

logs_before = copy.deepcopy(
    simulator.action_logs
)

transport_before = simulator.transport_cost

risk_results = []

for store_id, sku_id in simulator.inventory:

    risk_results.append(
        get_risk(store_id, sku_id)
    )

recommendations = transfer_agent.recommend_network(
    risk_results
)

for result in recommendations:

    print(
        result["source_store"],
        "->",
        result["destination_store"],
        "|", result["product_name"],
        "| Quantity:",
        result["recommended_quantity"],
        "| Waste saved:",
        result["expected_waste_reduction"],
        "| Stockouts prevented:",
        result["expected_stockout_reduction"],
        "| Transport cost:",
        result["transport_cost"],
        "| Profit change:",
        result["expected_profit_change"]
    )

    assert result["recommended_quantity"] > 0

    assert result["recommended_quantity"] <= (
        result["truck_capacity"]
    )

    assert result["recommended_quantity"] <= (
        result["eligible_quantity"]
    )

    assert result["recommended_quantity"] <= (
        result["available_destination_capacity"]
    )

    assert result["expected_waste_reduction"] > 0

    assert result["expected_stockout_reduction"] > 0

    assert result["utility_gain"] > 0

    assert result["requires_approval"] is True


print("\n===== NETWORK SUMMARY =====")

print(
    "Inventory positions:",
    len(risk_results)
)

print(
    "Candidate transfer routes:",
    len(recommendations)
)

print(
    "Total candidate transfer units:",
    sum(
        r["recommended_quantity"]
        for r in recommendations
    )
)

print(
    "Total candidate transport cost:",
    sum(
        r["transport_cost"]
        for r in recommendations
    )
)

print(
    "Candidate waste reduction sum:",
    sum(
        r["expected_waste_reduction"]
        for r in recommendations
    )
)

print(
    "Candidate stockout reduction sum:",
    sum(
        r["expected_stockout_reduction"]
        for r in recommendations
    )
)

print(
    "Candidate profit change sum:",
    round(
        sum(
            r["expected_profit_change"]
            for r in recommendations
        ),
        2
    )
)

print(
    "NOTE: Candidate routes may overlap. "
    "Totals are not final network benefits."
)


# Ensure no transfer was executed

assert simulator.inventory == inventory_before

assert simulator.action_logs == logs_before

assert simulator.transport_cost == transport_before

print("PASS: Recommendation-only mode")

print("PASS: Network transfer analysis")

print("\n===== ALL TRANSFER AGENT TESTS PASSED =====")
