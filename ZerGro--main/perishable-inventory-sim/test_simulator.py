from src.simulation.inventory_simulator import InventorySimulator

simulator = InventorySimulator()

print("=" * 50)
print("ZERGRO - INVENTORY SIMULATOR")
print("=" * 50)

print("Last historical date:", simulator.last_date)

print("Simulation start date:", simulator.current_date.date())

print("Total stores:", len(simulator.stores))

print("Total products:", len(simulator.products))

print("Inventory positions:", len(simulator.inventory))

print("Total available inventory:",
      simulator.get_total_inventory())

print("\nCURRENT INVENTORY STATE")

state = simulator.get_current_state()

print(state.to_string(index=False))

print("\nTotal near-expiry units:",
      state["near_expiry"].sum())

# Validate against historical closing inventory
expected_inventory = simulator.history.loc[
    simulator.history["date"] == simulator.last_date,
    "closing_inventory"
].sum()

assert simulator.get_total_inventory() == expected_inventory

assert len(state) == 40

print("\nInventory initialization validation: PASSED")

print("Inventory simulator initialized successfully!")