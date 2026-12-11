from src.simulation.inventory_simulator import InventorySimulator

sim = InventorySimulator()

print("=" * 50)
print("ZERGRO - DAILY SIMULATION TEST")
print("=" * 50)

initial_inventory = sim.get_total_inventory()

print("Initial inventory:", initial_inventory)

# Schedule replenishment
sim.replenish("S004", "P001", 50)

# Apply markdown
sim.markdown("S001", "P001", 20)

# Execute transfer
sim.transfer("S001", "S004", "P001", 30)

# Execute donation
sim.donate("S001", "P002", 10)

# Simulate two days
for i in range(2):

    result = sim.simulate_day()

    print("\nDAY", i + 1)

    for key, value in result.items():
        print(key, ":", value)

# Validate total inventory balance
expected_inventory = (
    initial_inventory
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

assert sim.day == 2
assert len(sim.daily_records) == 80
assert sim.total_received == 50

print("\n" + "=" * 50)
print("CUMULATIVE RESULTS")
print("=" * 50)

print("Initial inventory:", initial_inventory)
print("Total received:", sim.total_received)
print("Total demand:", sim.total_demand)
print("Total sales:", sim.total_sales)
print("Total waste:", sim.total_waste)
print("Total stockouts:", sim.total_stockouts)
print("Total donated:", sim.donated_units)
print("Closing inventory:", sim.get_total_inventory())

print("\nInventory balance: PASSED")
print("Demand balance: PASSED")
print("Order arrival: PASSED")
print("Daily record count: PASSED")

print("\nDaily simulation test successful!")