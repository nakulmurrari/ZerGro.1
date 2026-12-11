import json
import copy
import numpy as np

def json_default(value):
    if isinstance(value, np.generic):
        return value.item()
    raise TypeError(f"Not JSON serializable: {type(value).__name__}")

from pathlib import Path

from src.simulation.inventory_simulator import InventorySimulator

from src.agents.demand_agent import DemandAgent
from src.agents.freshness_agent import FreshnessAgent
from src.agents.inventory_agent import InventoryRiskAgent
from src.agents.replenishment_agent import ReplenishmentAgent
from src.agents.markdown_agent import MarkdownAgent
from src.agents.transfer_agent import TransferAgent
from src.agents.shared_state import SharedAgentState
from src.agents.boss_agent import BossAgent
from src.utils.sensor_simulator import SensorSimulator


# Initialize simulator

simulator = InventorySimulator()

# Initialize all agents

demand_agent = DemandAgent()
freshness_agent = FreshnessAgent(simulator, sensor_provider=SensorSimulator())
inventory_agent = InventoryRiskAgent(simulator)
replenishment_agent = ReplenishmentAgent(simulator)
markdown_agent = MarkdownAgent(simulator)
transfer_agent = TransferAgent(simulator)

state = SharedAgentState(simulator)

boss_agent = BossAgent(
    simulator,
    horizon=3
)


# Preserve live simulator state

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

date_before = simulator.current_date

day_before = simulator.day

records_before = copy.deepcopy(
    simulator.daily_records
)


# TEST 1: Collect predictions

print("\n===== AGENT PREDICTION COLLECTION =====")

for store_id, sku_id in simulator.inventory:

    demand = demand_agent.predict(
        store_id=store_id,
        sku_id=sku_id,
        forecast_date=str(
            simulator.current_date.date()
        ),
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

assert len(state.inventory_risks) == 40

print("PASS: All predictions collected")


# TEST 2: Collect candidate actions

print("\n===== CANDIDATE ACTION COLLECTION =====")

for risk in state.inventory_risks.values():

    state.add_replenishment(
        replenishment_agent.recommend(risk)
    )

    state.add_markdown(
        markdown_agent.recommend(risk)
    )

transfers = transfer_agent.recommend_network(
    list(state.inventory_risks.values())
)

for transfer in transfers:

    state.add_transfer(transfer)

print(json.dumps(
    state.summary(),
    indent=4
))

assert len(state.detect_conflicts()) == 7

print("PASS: Candidate actions collected")


# TEST 3: Reproducible scenario evaluation

print("\n===== SCENARIO CONSISTENCY TEST =====")

predictions = {
    key: result["predicted_demand"]
    for key, result
    in state.demand_predictions.items()
}

scenario_one = boss_agent.evaluate_scenario(
    simulator,
    predictions
)

scenario_two = boss_agent.evaluate_scenario(
    simulator,
    predictions
)

assert scenario_one == scenario_two

print("PASS: Reproducible scenario evaluation")


# TEST 4: Boss Agent optimization

print("\n===== BOSS AGENT OPTIMIZATION =====")

result = boss_agent.optimize(state)

assert result["status"] == "success"

assert result["selected_action_count"] > 0

assert (
    result["total_expected_impact"]["utility_gain"]
    > 0
)

print("PASS: Multi-objective optimization")


# TEST 5: Prevent conflicting actions

print("\n===== CONFLICT RESOLUTION TEST =====")

occupied_positions = set()

for action in result["selected_actions"]:

    affected = boss_agent.affected_positions(
        action
    )

    assert not (
        affected & occupied_positions
    ), "Conflicting actions selected"

    occupied_positions.update(affected)

    if action["utility_gain"] <= 0:
        assert action["expiry_rescue_priority"] is True

    if action.get("expiry_rescue_priority", False):
        assert action["action_type"] in ("Markdown", "Transfer")
        assert action["stress_urgent_waste_reduction"] > 0
        assert action["expected_waste_reduction"] >= 0
        assert action["expected_stockout_reduction"] >= 0
        financial_scale = boss_agent.get_normalization(predictions)["financial"]
        assert action["expected_profit_change"] >= -0.01 * financial_scale - 0.005
        print("PASS: Controlled expiry rescue", action["action_id"])
    else:
        assert action["utility_gain"] > 0

print("PASS: No conflicting selected actions")


# TEST 6: Replay and validate the complete plan

print("\n===== BUSINESS CONSTRAINT TEST =====")

trial = copy.deepcopy(simulator)

for action in result["selected_actions"]:

    assert boss_agent.apply_action(
        trial, action
    ), "Selected action is not feasible"

    if action["action_type"] == "Transfer":

        assert (
            0 < action["quantity"]
            <= boss_agent.truck_capacity
        )

    elif action["action_type"] == "Markdown":

        assert (
            0 < action["discount"] <= 50
        )

    elif action["action_type"] == "Replenishment":

        assert action["quantity"] > 0


for store in trial.stores.itertuples():

    current_stock = sum(
        batch["quantity"]
        for (store_id, sku_id), batches
        in trial.inventory.items()
        if store_id == store.store_id
        for batch in batches
    )

    pending_stock = sum(
        order["quantity"]
        for order in trial.pending_orders
        if order["store_id"] == store.store_id
    )

    assert (
        current_stock + pending_stock
        <= store.storage_capacity
    ), "Storage capacity exceeded"


replayed_metrics = boss_agent.evaluate_scenario(
    trial,
    predictions
)

assert boss_agent.public_metrics(
    replayed_metrics
) == result["optimized_metrics"]

print("PASS: Business constraints and plan replay")


# TEST 7: Human approval requirement

print("\n===== HUMAN APPROVAL TEST =====")

for action in result["selected_actions"]:

    assert action["requires_approval"] is True

    assert action["approval_status"] == "Pending"

print("PASS: All actions require human approval")


# TEST 8: Live simulator safety

print("\n===== LIVE INVENTORY SAFETY TEST =====")

assert simulator.inventory == inventory_before

assert simulator.pending_orders == orders_before

assert simulator.action_logs == logs_before

assert simulator.markdowns == markdowns_before

assert simulator.transport_cost == transport_before

assert simulator.current_date == date_before

assert simulator.day == day_before

assert simulator.daily_records == records_before

print("PASS: Live simulator unchanged")


# TEST 9: Hybrid inspection evidence
print("\n===== HYBRID INSPECTION TEST =====")
assert len(result["inspection_alerts"]) == 2
assert result["inspection_quantity"] == 67
assert {(a["store_id"], a["sku_id"]) for a in result["inspection_alerts"]} == {("S002", "P004"), ("S004", "P004")}
for action in result["selected_actions"]:
    evidence = action["evidence"]
    assert action["requires_inspection"] == bool(evidence["inspection_alerts"])
    expected = boss_agent.affected_positions(action)
    assert {(p["store_id"], p["sku_id"]) for p in evidence["positions"]} == expected
print("PASS: Inspection alerts and action evidence")

# TEST 10: Evidence must match actual selected discount
print("\n===== PRICE EVIDENCE TEST =====")
for action in result["selected_actions"]:
    if action["action_type"] == "Markdown":
        price = action["evidence"]["price_response"]
        assert price is not None
        assert price["discount_percentage"] == action["discount"]
        assert price["selected_method"] == "rule_based_simulation"
        assert price["ml_operationally_approved"] is False
# Check a supported experimental alternative even if not selected.
price = boss_agent.get_action_evidence(state, {
    "action_type": "Markdown", "store_id": "S001", "sku_id": "P002", "discount": 30
}, result["inspection_alerts"])["price_response"]
assert price is not None and price["ml_available"] is True
print("PASS: Discount-specific experimental evidence")

# TEST 11: Independent price floor
print("\n===== MINIMUM PRICE TEST =====")
trial = copy.deepcopy(simulator)
before = copy.deepcopy(trial.markdowns)
assert not boss_agent.apply_action(trial, {
    "action_type": "Markdown", "store_id": "S001", "sku_id": "P001", "discount": 50
})
assert trial.markdowns == before
print("PASS: Below-cost markdown rejected")

# TEST 12: Validate improved plan rather than require old exact outputs
print("\n===== EXPIRY-AWARE PERFORMANCE TEST =====")
assert result["selected_action_count"] == len(result["selected_actions"])
assert result["optimized_metrics"]["waste"] <= result["baseline_metrics"]["waste"]
assert result["total_expected_impact"]["utility_gain"] > 0
assert any(a.get("expiry_rescue_priority", False) for a in result["selected_actions"])
print("PASS: Expiry-aware plan validation")

# Display selected actions

print("\n===== FINAL SELECTED ACTIONS =====")

for action in result["selected_actions"]:

    if action["action_type"] == "Transfer":

        print(
            action["action_id"],
            "| Transfer |",
            action["source_store"],
            "->",
            action["destination_store"],
            "|",
            action["product_name"],
            "| Quantity:",
            action["quantity"]
        )

    elif action["action_type"] == "Markdown":

        print(
            action["action_id"],
            "| Markdown |",
            action["store_id"],
            "|",
            action["product_name"],
            "| Discount:",
            action["discount"],
            "%"
        )

    elif action["action_type"] == "Replenishment":

        print(
            action["action_id"],
            "| Replenishment |",
            action["store_id"],
            "|",
            action["product_name"],
            "| Quantity:",
            action["quantity"]
        )


# Display performance comparison

print("\n===== BASELINE METRICS =====")

print(json.dumps(
    result["baseline_metrics"],
    indent=4
))

print("\n===== OPTIMIZED METRICS =====")

print(json.dumps(
    result["optimized_metrics"],
    indent=4
))

print("\n===== EXPECTED IMPROVEMENT =====")

print(json.dumps(
    result["total_expected_impact"],
    indent=4
))


# Export recommendation results

results_dir = Path("results")

results_dir.mkdir(
    parents=True,
    exist_ok=True
)

output_path = (
    results_dir / "hybrid_boss_agent_results.json"
)

with open(
    output_path,
    "w",
    encoding="utf-8"
) as file:

    json.dump(
        result,
        file,
        indent=4,
        default=json_default
    )

print("\n===== BOSS AGENT SUMMARY =====")

print(
    "Original conflicts:",
    result["original_conflicts"]
)

print(
    "Evaluated scenarios:",
    result["evaluated_scenarios"]
)

print(
    "Selected actions:",
    result["selected_action_count"]
)

print(
    "Evaluation horizon:",
    result["evaluation_days"],
    "days"
)

print(
    "Results saved:",
    output_path
)

print("\n===== ALL HYBRID BOSS AGENT TESTS PASSED =====")
