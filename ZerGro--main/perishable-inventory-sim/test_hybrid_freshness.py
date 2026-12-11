
from copy import deepcopy

from src.simulation.inventory_simulator import (
    InventorySimulator
)

from src.agents.freshness_agent import (
    FreshnessAgent
)

from src.utils.sensor_simulator import (
    SensorSimulator
)


simulator = InventorySimulator()

sensor_provider = SensorSimulator()

original_inventory = deepcopy(
    simulator.inventory
)

# Existing rule-based agent
rule_agent = FreshnessAgent(simulator)

# Enable hybrid ML assessment
hybrid_agent = FreshnessAgent(
    simulator,
    sensor_provider=sensor_provider
)


# ==========================================
# TEST 1: BANANA ML ASSESSMENT
# ==========================================

print("\n===== TEST 1: BANANA =====")

banana = hybrid_agent.analyze(
    "S001", "P003"
)

print("Product:", banana["product_name"])
print("Inventory:", banana["total_inventory"])
print("Method:", banana["assessment_method"])
print("Expiry risk:", banana["overall_risk"])

print(
    "ML assessment:",
    banana["ml_storage_assessment"]
)

assert (
    banana["ml_storage_assessment"]["status"]
    == "success"
)

assert (
    banana["ml_storage_assessment"]["sensor_source"]
    == "synthetic_demo"
)

print("TEST PASSED")


# ==========================================
# TEST 2: TOMATO ML ASSESSMENT
# ==========================================

print("\n===== TEST 2: TOMATO =====")

tomato = hybrid_agent.analyze(
    "S001", "P004"
)

print("Product:", tomato["product_name"])
print("Inventory:", tomato["total_inventory"])
print("Method:", tomato["assessment_method"])

print(
    "ML assessment:",
    tomato["ml_storage_assessment"]
)

assert (
    tomato["ml_storage_assessment"]["status"]
    == "success"
)

print("TEST PASSED")


# ==========================================
# TEST 3: UNSUPPORTED PRODUCT
# ==========================================

print("\n===== TEST 3: MILK FALLBACK =====")

milk = hybrid_agent.analyze(
    "S001", "P001"
)

print("Product:", milk["product_name"])
print("Method:", milk["assessment_method"])
print("Expiry risk:", milk["overall_risk"])

assert milk["assessment_method"] == "rule_based"

assert (
    milk["ml_storage_assessment"]["status"]
    == "unsupported"
)

print("TEST PASSED")


# ==========================================
# TEST 4: INVALID SENSOR READINGS
# ==========================================

print("\n===== TEST 4: SENSOR FALLBACK =====")

original_temperature = (
    sensor_provider.store_conditions[
        "S001"
    ]["temperature"]
)

sensor_provider.store_conditions[
    "S001"
]["temperature"] = 40

invalid = hybrid_agent.analyze(
    "S001", "P003"
)

assert (
    invalid["ml_storage_assessment"]["status"]
    == "out_of_range"
)

assert (
    invalid["assessment_method"]
    == "rule_based"
)

sensor_provider.store_conditions[
    "S001"
]["temperature"] = original_temperature

print("TEST PASSED")


# ==========================================
# TEST 5: NETWORK ASSESSMENT
# ==========================================

print("\n===== TEST 5: NETWORK =====")

results = hybrid_agent.analyze_network()

total_inventory = sum(
    result["total_inventory"]
    for result in results
)

ml_quantity = sum(
    result["ml_assessed_quantity"]
    for result in results
)

rule_only_quantity = sum(
    result["rule_based_only_quantity"]
    for result in results
)

inspection_quantity = sum(
    result["inspection_quantity"]
    for result in results
)

print("Inventory positions:", len(results))

print("Total inventory:", total_inventory)

print("ML + rule assessed units:", ml_quantity)

print("Rule-only assessed units:", rule_only_quantity)

print("Units flagged for inspection:", inspection_quantity)

assert len(results) == len(simulator.inventory)

assert total_inventory == simulator.get_total_inventory()

assert ml_quantity + rule_only_quantity == total_inventory

assert ml_quantity > 0

print("TEST PASSED")


# ==========================================
# TEST 6: BACKWARD COMPATIBILITY
# ==========================================

print("\n===== TEST 6: EXISTING RULES =====")

preserved_fields = [
    "total_inventory",
    "sellable_quantity",
    "expired_quantity",
    "critical_quantity",
    "high_risk_quantity",
    "near_expiry_quantity",
    "average_freshness",
    "overall_risk",
    "risk_quantities",
    "number_of_batches"
]

for result in results:

    original = rule_agent.analyze(
        result["store_id"],
        result["sku_id"]
    )

    for field in preserved_fields:

        assert result[field] == original[field], (
            f"Existing field changed: {field}"
        )

print("Existing inventory calculations preserved.")

print("TEST PASSED")


# ==========================================
# TEST 7: NO INVENTORY MUTATION
# ==========================================

print("\n===== TEST 7: INVENTORY SAFETY =====")

assert simulator.inventory == original_inventory

print("Inventory remains unchanged.")

print("TEST PASSED")


# ==========================================
# NETWORK STORAGE CONDITION REPORT
# ==========================================

print("\n===== ML STORAGE CONDITION REPORT =====")

for result in results:

    ml = result["ml_storage_assessment"]

    if ml["status"] != "success":
        continue

    print(
        result["store_id"],
        "|", result["product_name"],
        "| Condition:", ml["predicted_condition"],
        "| Model score:", ml["model_confidence"],
        "| Stock:", result["total_inventory"],
        "| Inspection units:",
        result["inspection_quantity"]
    )


print(
    "\n===== ALL 7 HYBRID FRESHNESS TESTS PASSED ====="
)
