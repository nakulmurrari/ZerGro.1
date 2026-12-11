
import json
import copy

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


# Initialize simulator

simulator = InventorySimulator()

# Initialize all agents

demand_agent = DemandAgent()
freshness_agent = FreshnessAgent(simulator)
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

scenario_in_place = boss_agent.evaluate_scenario(
    copy.deepcopy(simulator),
    predictions,
    clone=False
)

assert scenario_one == scenario_in_place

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

    assert (
        action["utility_gain"] > 0
        or action.get("expiry_rescue_priority")
    )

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
    results_dir / "boss_agent_results.json"
)

with open(
    output_path,
    "w",
    encoding="utf-8"
) as file:

    json.dump(
        result,
        file,
        indent=4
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

print("\n===== ALL BOSS AGENT TESTS PASSED =====")
