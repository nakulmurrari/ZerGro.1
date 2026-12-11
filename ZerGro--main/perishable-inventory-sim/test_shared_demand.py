from src.simulation.inventory_simulator import InventorySimulator

baseline = InventorySimulator()
optimized = InventorySimulator()

print("=" * 50)
print("ZERGRO - SHARED DEMAND TEST")
print("=" * 50)

# TEST 1: Identical market conditions
for store_id, sku_id in baseline.inventory:

    demand1 = baseline.generate_demand(
        store_id, sku_id
    )

    demand2 = optimized.generate_demand(
        store_id, sku_id
    )

    assert demand1 == demand2

print("Shared market conditions: PASSED")

# TEST 2: Markdown response
normal_demand = baseline.generate_demand(
    "S001", "P001"
)

optimized.markdown("S001", "P001", 20)

discounted_demand = optimized.generate_demand(
    "S001", "P001"
)

print("\nNormal demand:", normal_demand)
print("Discounted demand:", discounted_demand)

assert discounted_demand >= normal_demand

print("Markdown demand response: PASSED")

# TEST 3: Other products remain unaffected
for store_id, sku_id in baseline.inventory:

    if (store_id, sku_id) == ("S001", "P001"):
        continue

    assert baseline.generate_demand(
        store_id, sku_id
    ) == optimized.generate_demand(
        store_id, sku_id
    )

print("Independent demand scenarios: PASSED")

print("\nAll shared demand tests passed!")