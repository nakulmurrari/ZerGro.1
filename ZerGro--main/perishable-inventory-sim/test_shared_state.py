
import json
import copy

from src.simulation.inventory_simulator import InventorySimulator
from src.agents.demand_agent import DemandAgent
from src.agents.freshness_agent import FreshnessAgent
from src.agents.inventory_agent import InventoryRiskAgent
from src.agents.replenishment_agent import ReplenishmentAgent
from src.agents.markdown_agent import MarkdownAgent
from src.agents.transfer_agent import TransferAgent
from src.agents.shared_state import SharedAgentState


# Initialize simulator and all six agents

simulator = InventorySimulator()

demand_agent = DemandAgent()
freshness_agent = FreshnessAgent(simulator)
inventory_agent = InventoryRiskAgent(simulator)
replenishment_agent = ReplenishmentAgent(simulator)
markdown_agent = MarkdownAgent(simulator)
transfer_agent = TransferAgent(simulator)

state = SharedAgentState(simulator)

inventory_before = copy.deepcopy(
    simulator.inventory
)

orders_before = copy.deepcopy(
    simulator.pending_orders
)

logs_before = copy.deepcopy(
    simulator.action_logs
)

markdowns_before = copy.deepcopy(
    simulator.markdowns
)

transport_before = simulator.transport_cost

forecast_date = str(
    simulator.current_date.date()
)


# TEST 1: Collect all agent predictions

print("\n===== SHARED PREDICTION TEST =====")

for store_id, sku_id in simulator.inventory:

    demand = demand_agent.predict(
        store_id=store_id,
        sku_id=sku_id,
        forecast_date=forecast_date,
        temperature=32
    )

    state.add_demand(demand)

    freshness = freshness_agent.analyze(
        store_id,
        sku_id
    )

    state.add_freshness(freshness)

    risk = inventory_agent.analyze(
        demand,
        freshness
    )

    state.add_inventory_risk(risk)

assert len(state.demand_predictions) == 40

assert len(state.freshness_predictions) == 40

assert len(state.inventory_risks) == 40

print("PASS: Shared predictions")


# TEST 2: Collect action recommendations

print("\n===== ACTION COLLECTION TEST =====")

for risk in state.inventory_risks.values():

    replenishment = replenishment_agent.recommend(
        risk
    )

    state.add_replenishment(replenishment)

    markdown = markdown_agent.recommend(
        risk
    )

    state.add_markdown(markdown)


transfers = transfer_agent.recommend_network(
    list(state.inventory_risks.values())
)

for transfer in transfers:

    state.add_transfer(transfer)

assert len(state.replenishment_actions) == 40

assert len(state.markdown_actions) == 40

assert len(state.transfer_actions) == 4

print("PASS: Action recommendation collection")


# TEST 3: Retrieve a specific inventory position

print("\n===== INVENTORY POSITION TEST =====")

position = state.get_position(
    "S001",
    "P001"
)

print(
    "Product:",
    position["risk"]["product_name"]
)

print(
    "Predicted demand:",
    position["demand"]["predicted_demand"]
)

print(
    "Expected waste:",
    position["risk"]["expected_waste"]
)

print(
    "Recommended markdown:",
    position["markdown"]["recommended_discount"]
)

print(
    "Outgoing transfer routes:",
    len(position["outgoing_transfers"])
)

assert position["demand"]["predicted_demand"] == 65

assert position["markdown"]["recommended_discount"] == 5

assert len(position["outgoing_transfers"]) > 0

print("PASS: Shared inventory position")


# TEST 4: Detect conflicts

print("\n===== CONFLICT DETECTION TEST =====")

conflicts = state.detect_conflicts()

for conflict in conflicts:

    print(json.dumps(conflict, indent=4))

assert any(
    conflict["type"] == "Markdown vs Transfer"
    for conflict in conflicts
)

assert any(
    conflict["type"] == "Transfer Rescue Overlap"
    for conflict in conflicts
)

assert any(
    conflict["type"] == "Replenishment vs Incoming Transfer"
    for conflict in conflicts
)

print("PASS: Multi-agent conflict detection")


# TEST 5: Duplicate transfer protection

print("\n===== DUPLICATE TRANSFER TEST =====")

original_count = len(state.transfer_actions)

state.add_transfer(
    state.transfer_actions[0]
)

assert len(state.transfer_actions) == original_count

print("PASS: Duplicate transfer protection")


# TEST 6: Date validation

print("\n===== DATE VALIDATION TEST =====")

invalid_prediction = copy.deepcopy(
    state.demand_predictions[("S001", "P001")]
)

invalid_prediction["forecast_date"] = "2020-01-01"

try:

    state.add_demand(invalid_prediction)

except ValueError:

    print("PASS: Invalid prediction date rejected")

else:

    raise AssertionError(
        "Invalid date was accepted."
    )


# TEST 7: Recommendation-only mode

print("\n===== INVENTORY SAFETY TEST =====")

assert simulator.inventory == inventory_before

assert simulator.pending_orders == orders_before

assert simulator.action_logs == logs_before

assert simulator.markdowns == markdowns_before

assert simulator.transport_cost == transport_before

assert len(state.selected_actions) == 0

print("PASS: Live inventory unchanged")


# Final summary

print("\n===== SHARED AGENT STATE SUMMARY =====")

print(json.dumps(
    state.summary(),
    indent=4
))

print("\n===== ALL SHARED STATE TESTS PASSED =====")
