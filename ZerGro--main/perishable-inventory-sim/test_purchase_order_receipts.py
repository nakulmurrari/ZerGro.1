
import pandas as pd
from threading import RLock

from src.simulation.inventory_simulator import InventorySimulator
from src.integration.engine_service import EngineService


# Isolated simulator: does not affect the running API
sim = InventorySimulator()

engine = EngineService.__new__(EngineService)
engine.simulator = sim
engine.lock = RLock()
engine.approval_manager = None

store_id = "S001"
sku_id = "P005"
quantity = 44

initial_inventory = sim.get_total_inventory()

# TEST 1: Schedule purchase order
order = sim.replenish(store_id, sku_id, quantity)
order_id = order["order_id"]

def get_order():
    return next(
        o for o in engine.get_purchase_orders()["orders"]
        if o["order_id"] == order_id
    )

scheduled = get_order()

assert scheduled["status"] == "Scheduled"
assert scheduled["received_quantity"] == 0
assert scheduled["remaining_quantity"] == 44
assert sim.get_total_inventory() == initial_inventory

print("TEST 1: Scheduled order - PASSED")

# TEST 2: Prevent early receipt
assert sim.process_incoming_orders() == 0
assert sim.get_total_inventory() == initial_inventory

print("TEST 2: Early receipt prevention - PASSED")

# TEST 3: Force partial receipt using storage capacity
sim.current_date = order["arrival_date"]

store_stock = sum(
    batch["quantity"]
    for (store, sku), batches in sim.inventory.items()
    if store == store_id
    for batch in batches
)

mask = sim.stores["store_id"] == store_id

sim.stores.loc[mask, "storage_capacity"] = store_stock + 20

assert sim.process_incoming_orders() == 20

partial = get_order()

assert partial["status"] == "Partially received"
assert partial["received_quantity"] == 20
assert partial["remaining_quantity"] == 24
assert partial["order_id"] == order_id
assert sim.get_total_inventory() == initial_inventory + 20

print("TEST 3: Partial receipt - PASSED")
print("Received:", partial["received_quantity"])
print("Remaining:", partial["remaining_quantity"])

# TEST 4: Receive remaining quantity
sim.current_date += pd.Timedelta(days=1)

sim.stores.loc[mask, "storage_capacity"] = store_stock + 44

assert sim.process_incoming_orders() == 24

completed = get_order()

assert completed["status"] == "Received"
assert completed["received_quantity"] == 44
assert completed["remaining_quantity"] == 0
assert completed["order_id"] == order_id
assert sim.get_total_inventory() == initial_inventory + 44
assert len(sim.pending_orders) == 0

print("TEST 4: Complete receipt - PASSED")

# TEST 5: Prevent duplicate receipt
assert sim.process_incoming_orders() == 0
assert sim.get_total_inventory() == initial_inventory + 44

print("TEST 5: Duplicate receipt prevention - PASSED")

print("\nFINAL PURCHASE ORDER:")
print(completed)

print("\nALL PURCHASE ORDER RECEIPT TESTS PASSED")
