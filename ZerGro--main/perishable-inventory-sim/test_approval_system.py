
import copy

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
from src.approval.approval_manager import ApprovalManager


def snapshot(simulator):

    return copy.deepcopy({
        "inventory": simulator.inventory,
        "pending_orders": simulator.pending_orders,
        "markdowns": simulator.markdowns,
        "action_logs": simulator.action_logs,
        "transport_cost": simulator.transport_cost,
        "date": simulator.current_date
    })


def main():

    print("\n===== APPROVAL SYSTEM TEST =====")

    # Initialize existing validated agents

    simulator = InventorySimulator()

    demand = DemandAgent()

    sensors = SensorSimulator()

    freshness = FreshnessAgent(
        simulator,
        sensor_provider=sensors
    )

    risk_agent = InventoryRiskAgent(simulator)

    replenishment = ReplenishmentAgent(simulator)

    markdown = MarkdownAgent(simulator)

    transfer = TransferAgent(simulator)

    boss = BossAgent(simulator, horizon=3)

    state = SharedAgentState(simulator)

    date = str(simulator.current_date.date())

    original_snapshot = snapshot(simulator)

    print("\nGenerating agent predictions...")

    # Generate predictions for all stores and products

    for store_id, sku_id in simulator.inventory:

        prediction = demand.predict(
            store_id,
            sku_id,
            date,
            temperature=32,
            selling_price=float(
                boss.products[sku_id]["selling_price"]
            )
        )

        state.add_demand(prediction)

        fresh = freshness.analyze(
            store_id,
            sku_id
        )

        state.add_freshness(fresh)

        risk = risk_agent.analyze(
            prediction,
            fresh
        )

        state.add_inventory_risk(risk)

        state.add_replenishment(
            replenishment.recommend(risk)
        )

        state.add_markdown(
            markdown.recommend(risk)
        )

    # Generate transfer recommendations

    transfers = transfer.recommend_network(
        list(state.inventory_risks.values())
    )

    for action in transfers:

        state.add_transfer(action)

    # Generate optimized plan

    print("\nRunning Boss Agent optimization...")

    plan = boss.optimize(state)

    assert plan["status"] == "success"

    assert len(plan["selected_actions"]) > 0

    assert snapshot(simulator) == original_snapshot

    print("PASS 1: Plan generated without inventory mutation")

    # Prepare demand predictions for approval manager

    predictions = {
        key: int(result["predicted_demand"])
        for key, result
        in state.demand_predictions.items()
    }

    manager = ApprovalManager(
        simulator,
        boss,
        predictions
    )

    # TEST 2: Register recommendations

    actions = manager.register_plan(plan)

    assert len(actions) == len(
        plan["selected_actions"]
    )

    assert all(
        action["approval_status"] == "Pending"
        for action in actions
    )

    assert all(
        action["execution_status"] == "Not Executed"
        for action in actions
    )

    print("PASS 2: Recommendations registered as pending")

    # TEST 3: Duplicate plan prevention

    try:

        manager.register_plan(plan)

    except ValueError:

        print("PASS 3: Duplicate plan registration blocked")

    else:

        raise AssertionError(
            "Duplicate plan registration was allowed."
        )

    # Find feasible actions for controlled tests

    feasible = []

    for action in actions:

        if action.get("requires_inspection"):
            continue

        review = manager.review_action(action)

        if review["valid"]:
            feasible.append(action)

    assert len(feasible) >= 3, (
        "At least three feasible actions are needed."
    )

    first = feasible[0]
    second = feasible[1]
    third = feasible[2]

    first_id = first["action_id"]
    second_id = second["action_id"]
    third_id = third["action_id"]

    # TEST 4: Unauthorized execution

    result = manager.execute(first_id)

    assert not result["success"]

    assert snapshot(simulator) == original_snapshot

    print("PASS 4: Execution without approval blocked")

    # TEST 5: Invalid planner

    result = manager.approve(
        first_id,
        planner=""
    )

    assert not result["success"]

    print("PASS 5: Empty planner identity blocked")

    # TEST 6: Invalid modification

    result = manager.modify(
        first_id,
        planner="Test Planner",
        new_value=-10,
        reason="Invalid modification test"
    )

    assert not result["success"]

    assert manager.get_action(first_id) == first

    assert snapshot(simulator) == original_snapshot

    print("PASS 6: Invalid modification blocked")

    # TEST 7: Approve recommendation

    result = manager.approve(
        first_id,
        planner="Test Planner"
    )

    assert result["success"], result["message"]

    assert (
        result["action"]["approval_status"]
        == "Approved"
    )

    assert snapshot(simulator) == original_snapshot

    print("PASS 7: Approval does not execute inventory action")

    # TEST 8: Reject recommendation

    result = manager.reject(
        second_id,
        planner="Test Planner",
        reason="Planner rejected recommendation"
    )

    assert result["success"]

    assert (
        result["action"]["approval_status"]
        == "Rejected"
    )

    result = manager.execute(second_id)

    assert not result["success"]

    assert snapshot(simulator) == original_snapshot

    print("PASS 8: Rejected recommendation cannot execute")

    # TEST 9: Modify an approved recommendation

    result = manager.approve(
        third_id,
        planner="Test Planner"
    )

    assert result["success"], result["message"]

    modified_successfully = False

    if third["action_type"] == "Markdown":

        original_value = third["discount"]

        alternatives = [
            original_value - 5,
            original_value + 5
        ]

    else:

        original_value = third["quantity"]

        alternatives = [
            max(1, original_value - 1),
            max(1, original_value // 2)
        ]

    for new_value in alternatives:

        if new_value == original_value:
            continue

        result = manager.modify(
            third_id,
            planner="Test Planner",
            new_value=new_value,
            reason="Adjust recommendation"
        )

        if result["success"]:

            modified_successfully = True

            assert (
                result["action"]["approval_status"]
                == "Pending"
            )

            assert result["action"]["revision"] == 2

            assert result["action"]["approved_by"] is None

            assert "review" in result["action"]

            blocked = manager.execute(third_id)

            assert not blocked["success"]

            print(
                "PASS 9: Modification recalculated "
                "and renewed approval required"
            )

            break

    if not modified_successfully:

        print(
            "SKIP 9: No feasible alternative "
            "for the selected recommendation"
        )

    assert snapshot(simulator) == original_snapshot

    # TEST 10: Inspection blocking

    inspection_actions = [
        action for action in actions
        if action.get("requires_inspection")
    ]

    if inspection_actions:

        inspection_id = inspection_actions[0]["action_id"]

        result = manager.approve(
            inspection_id,
            planner="Test Planner"
        )

        assert not result["success"]

        result = manager.execute(inspection_id)

        assert not result["success"]

        print("PASS 10: Inspection-required action blocked")

    else:

        # Controlled inspection validation

        inspection_test = copy.deepcopy(first)

        inspection_test["requires_inspection"] = True

        result = manager.validator.validate(
            inspection_test
        )

        assert not result["valid"]

        print("PASS 10: Controlled inspection check passed")

    # TEST 11: Stale recommendation blocking

    stale_action = copy.deepcopy(first)

    stale_action["date"] = "2000-01-01"

    result = manager.validator.validate(
        stale_action
    )

    assert not result["valid"]

    print("PASS 11: Stale recommendation blocked")

    # TEST 12: Approved execution

    before_execution = snapshot(simulator)

    result = manager.execute(first_id)

    assert result["success"], result["message"]

    assert (
        result["action"]["execution_status"]
        == "Executed"
    )

    assert snapshot(simulator) != before_execution

    executed_action = result["action"]

    if executed_action["action_type"] == "Transfer":

        sku = executed_action["sku_id"]

        source = executed_action["source_store"]

        destination = executed_action["destination_store"]

        quantity = executed_action["quantity"]

        source_before = sum(
            batch["quantity"]
            for batch in before_execution["inventory"][
                (source, sku)
            ]
        )

        destination_before = sum(
            batch["quantity"]
            for batch in before_execution["inventory"][
                (destination, sku)
            ]
        )

        assert simulator.get_inventory(
            source, sku
        ) == source_before - quantity

        assert simulator.get_inventory(
            destination, sku
        ) == destination_before + quantity

    elif executed_action["action_type"] == "Replenishment":

        assert len(simulator.pending_orders) == (
            len(before_execution["pending_orders"]) + 1
        )

        order = simulator.pending_orders[-1]

        assert order["quantity"] == executed_action["quantity"]

        assert order["store_id"] == executed_action["store_id"]

        assert order["sku_id"] == executed_action["sku_id"]

    elif executed_action["action_type"] == "Markdown":

        key = (
            executed_action["store_id"],
            executed_action["sku_id"]
        )

        assert simulator.markdowns[key] == (
            executed_action["discount"]
        )

    print("PASS 12: Approved action executed correctly")

    # TEST 13: Duplicate execution

    after_execution = snapshot(simulator)

    result = manager.execute(first_id)

    assert not result["success"]

    assert snapshot(simulator) == after_execution

    print("PASS 13: Duplicate execution prevented")

    # TEST 14: Executed action cannot be rejected

    result = manager.reject(
        first_id,
        planner="Test Planner",
        reason="Attempt to reject executed action"
    )

    assert not result["success"]

    print("PASS 14: Executed action cannot be rejected")

    # TEST 15: Executed action cannot be modified

    result = manager.modify(
        first_id,
        planner="Test Planner",
        new_value=1,
        reason="Attempt to modify executed action"
    )

    assert not result["success"]

    assert snapshot(simulator) == after_execution

    print("PASS 15: Executed action cannot be modified")

    # TEST 16: Audit history

    history = manager.audit.get_history(first_id)

    events = [
        record["event"]
        for record in history
    ]

    assert "Registered" in events

    assert "Approved" in events

    assert "Execution Authorized" in events

    assert "Executed" in events

    assert events.count("Executed") == 1

    audit_path = manager.save_audit()

    print("PASS 16: Audit history saved")

    # Final summary

    summary = manager.summary()

    assert summary["executed"] == 1

    assert summary["rejected"] == 1

    print("\n===== APPROVAL SUMMARY =====")

    for key, value in summary.items():

        print(f"{key}: {value}")

    print("\nAudit saved to:", audit_path)

    if modified_successfully:

        print("\n===== ALL 16 APPROVAL TESTS PASSED =====")

    else:

        print(
            "\n===== 15 TESTS PASSED, "
            "1 MODIFICATION TEST SKIPPED ====="
        )


if __name__ == "__main__":

    main()
