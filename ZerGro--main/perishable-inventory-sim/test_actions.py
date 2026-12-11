from src.simulation.inventory_simulator import InventorySimulator

sim = InventorySimulator()

print("=" * 50)
print("ZERGRO - INVENTORY ACTION TESTING")
print("=" * 50)

# TEST 1: Replenishment
print("\nTEST 1: REPLENISHMENT")

before = sim.get_inventory("S004", "P001")

order = sim.replenish("S004", "P001", 50)

after = sim.get_inventory("S004", "P001")

print("Current inventory:", before)
print("Ordered quantity:", order["quantity"])
print("Arrival date:", order["arrival_date"].date())
print("Inventory after ordering:", after)

assert before == after
assert len(sim.pending_orders) == 1

print("Replenishment test: PASSED")


# TEST 2: Markdown
print("\nTEST 2: MARKDOWN")

sim.markdown("S001", "P001", 20)

discount = sim.markdowns[("S001", "P001")]

print("Applied markdown:", discount, "%")

assert discount == 20

print("Markdown test: PASSED")


# TEST 3: Transfer
print("\nTEST 3: INTER-STORE TRANSFER")

network_before = sim.get_total_inventory()

source_before = sim.get_inventory("S001", "P001")

destination_before = sim.get_inventory("S004", "P001")

transferred = sim.transfer(
    "S001",
    "S004",
    "P001",
    30
)

source_after = sim.get_inventory("S001", "P001")

destination_after = sim.get_inventory("S004", "P001")

network_after = sim.get_total_inventory()

print("Source inventory before:", source_before)
print("Destination inventory before:", destination_before)
print("Transferred quantity:", transferred)
print("Source inventory after:", source_after)
print("Destination inventory after:", destination_after)
print("Transport cost:", sim.transport_cost)

assert 0 <= transferred <= 30
assert source_after == source_before - transferred
assert destination_after == destination_before + transferred
assert network_before == network_after

print("Transfer balance test: PASSED")

if transferred > 0:
    print("Physical transfer executed successfully")
else:
    print("No eligible stock transferred")


# TEST 4: Donation
print("\nTEST 4: DONATION")

before = sim.get_total_inventory()

donated = sim.donate("S001", "P002", 10)

after = sim.get_total_inventory()

print("Donated quantity:", donated)
print("Total donated units:", sim.donated_units)

assert donated == 10
assert before - after == donated

print("Donation test: PASSED")


# Final action logs
print("\nACTION LOGS")

for action in sim.action_logs:
    print(action)

print("\nAll inventory action balance tests passed!")