
import json

from src.simulation.inventory_simulator import InventorySimulator
from src.agents.freshness_agent import FreshnessAgent


# Initialize simulator

simulator = InventorySimulator()

agent = FreshnessAgent(simulator)


# TEST 1: Single product analysis

print("\n===== SINGLE PRODUCT TEST =====")

result = agent.analyze(
    store_id="S001",
    sku_id="P001"
)

print(json.dumps(result, indent=4))

assert result["status"] == "success"

assert result["total_inventory"] == (
    simulator.get_inventory("S001", "P001")
)

assert result["sellable_quantity"] + (
    result["expired_quantity"]
) == result["total_inventory"]

print("\nPASS: Single product analysis")


# TEST 2: Risk classification

print("\n===== RISK CLASSIFICATION TEST =====")

assert agent.classify_risk(0) == "Expired"
assert agent.classify_risk(-1) == "Expired"
assert agent.classify_risk(1) == "Critical"
assert agent.classify_risk(2) == "High"
assert agent.classify_risk(3) == "Moderate"
assert agent.classify_risk(5) == "Low"

print("PASS: Risk classification")


# TEST 3: Controlled batch test

print("\n===== CONTROLLED BATCH TEST =====")

batch = {
    "batch_id": "TEST001",
    "quantity": 100,
    "remaining_life": 1
}

result = agent.analyze_batch("P001", batch)

print(json.dumps(result, indent=4))

assert result["risk_level"] == "Critical"

assert result["freshness_percentage"] == 20.0

print("PASS: Batch freshness calculation")


# TEST 4: Entire network analysis

print("\n===== NETWORK ANALYSIS =====")

network = agent.analyze_network()

total_inventory = sum(
    item["total_inventory"]
    for item in network
)

total_near_expiry = sum(
    item["near_expiry_quantity"]
    for item in network
)

total_expired = sum(
    item["expired_quantity"]
    for item in network
)

total_critical = sum(
    item["critical_quantity"]
    for item in network
)

print("Inventory positions:", len(network))
print("Total inventory:", total_inventory)
print("Near-expiry units:", total_near_expiry)
print("Critical units:", total_critical)
print("Expired units:", total_expired)

assert len(network) == (
    len(simulator.stores)
    * len(simulator.products)
)

assert total_inventory == (
    simulator.get_total_inventory()
)

for item in network:

    assert sum(
        item["risk_quantities"].values()
    ) == item["total_inventory"]

print("PASS: Network analysis")


# TEST 5: Identify high-risk products

print("\n===== HIGH-RISK INVENTORY =====")

for item in network:

    if (
        item["near_expiry_quantity"] > 0
        or item["expired_quantity"] > 0
    ):

        print(
            item["store_id"],
            "|",
            item["product_name"],
            "| Total:", item["total_inventory"],
            "| Near expiry:", item["near_expiry_quantity"],
            "| Expired:", item["expired_quantity"],
            "| Risk:", item["overall_risk"]
        )


# TEST 6: Empty inventory

print("\n===== EMPTY INVENTORY TEST =====")

key = ("S001", "P001")

original_batches = simulator.inventory[key]

try:

    simulator.inventory[key] = []

    result = agent.analyze(*key)

    assert result["total_inventory"] == 0
    assert result["overall_risk"] == "No Stock"
    assert result["average_freshness"] is None

finally:

    simulator.inventory[key] = original_batches

print("PASS: Empty inventory handling")

print("\n===== ALL FRESHNESS AGENT TESTS PASSED =====")
