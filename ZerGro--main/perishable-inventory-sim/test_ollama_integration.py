
import copy
import json
from pathlib import Path

from src.llm.ollama_client import OllamaClient
from src.llm.prompt_builder import PromptBuilder
from src.llm.response_validator import ResponseValidator
from src.llm.explanation_agent import ExplanationAgent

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


class UnavailableClient:

    model = "qwen3:4b"

    def check_connection(self):

        return {
            "connected": False,
            "model_available": False
        }


class InvalidResponseClient:

    model = "qwen3:4b"

    def check_connection(self):

        return {
            "connected": True,
            "model_available": True
        }

    def generate(self, **kwargs):

        return {
            "success": True,
            "parsed_response": {
                "action_id": "INVALID",
                "action_type": "Transfer",
                "reason_ids": ["E999"],
                "risk_ids": [],
                "requires_approval": False
            },
            "duration_seconds": 0
        }


def generate_real_plan():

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

    transfers = transfer.recommend_network(
        list(state.inventory_risks.values())
    )

    for action in transfers:

        state.add_transfer(action)

    plan = boss.optimize(state)

    predictions = {
        key: int(result["predicted_demand"])
        for key, result
        in state.demand_predictions.items()
    }

    return simulator, boss, plan, predictions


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

    print("\n===== OLLAMA INTEGRATION TEST =====")

    client = OllamaClient()

    builder = PromptBuilder()

    validator = ResponseValidator()

    agent = ExplanationAgent(client=client)

    # TEST 1: Ollama connection

    connection = client.check_connection()

    assert connection["connected"], connection

    assert connection["model_available"], connection

    print("PASS 1: Ollama connected and model available")

    # Controlled example for validation tests

    action = {
        "action_id": "TEST001",
        "action_type": "Transfer",
        "date": "2026-04-01",
        "sku_id": "P001",
        "product_name": "Milk",
        "source_store": "S001",
        "destination_store": "S004",
        "quantity": 6,
        "expected_profit_change": 180,
        "expected_waste_reduction": 6,
        "expected_stockout_reduction": 6,
        "utility_gain": 0.037679,
        "requires_inspection": False,
        "requires_approval": True,
        "approval_status": "Pending"
    }

    original_action = copy.deepcopy(action)

    # TEST 2: Prompt construction

    prompt_data = builder.build(action)

    assert prompt_data["context"]["quantity"] == 6

    assert "E02" in prompt_data["evidence"]

    assert "E03" in prompt_data["evidence"]

    assert "E04" in prompt_data["evidence"]

    assert "R01" in prompt_data["mandatory_risk_ids"]

    assert "R02" in prompt_data["mandatory_risk_ids"]

    assert action == original_action

    print("PASS 2: Prompt built from trusted evidence")

    # TEST 3: Valid structured response

    valid_response = {
        "action_id": "TEST001",
        "action_type": "Transfer",
        "reason_ids": ["E01", "E02", "E03", "E04"],
        "risk_ids": ["R01", "R02", "R03"],
        "requires_approval": True
    }

    result = validator.validate(
        valid_response,
        prompt_data
    )

    assert result["valid"], result["reason"]

    print("PASS 3: Valid structured response accepted")

    # TEST 4: Invented evidence

    invalid = copy.deepcopy(valid_response)

    invalid["reason_ids"].append("E999")

    assert not validator.validate(
        invalid, prompt_data
    )["valid"]

    print("PASS 4: Invented evidence rejected")

    # TEST 5: Changed action type

    invalid = copy.deepcopy(valid_response)

    invalid["action_type"] = "Markdown"

    assert not validator.validate(
        invalid, prompt_data
    )["valid"]

    print("PASS 5: Unauthorized action change rejected")

    # TEST 6: Changed action ID

    invalid = copy.deepcopy(valid_response)

    invalid["action_id"] = "FAKE001"

    assert not validator.validate(
        invalid, prompt_data
    )["valid"]

    print("PASS 6: Changed action ID rejected")

    # TEST 7: Invented numerical fields

    invalid = copy.deepcopy(valid_response)

    invalid["quantity"] = 500

    assert not validator.validate(
        invalid, prompt_data
    )["valid"]

    print("PASS 7: Invented quantity rejected")

    # TEST 8: Approval bypass

    invalid = copy.deepcopy(valid_response)

    invalid["requires_approval"] = False

    assert not validator.validate(
        invalid, prompt_data
    )["valid"]

    print("PASS 8: Human approval bypass rejected")

    # TEST 9: Missing mandatory risks

    invalid = copy.deepcopy(valid_response)

    invalid["risk_ids"] = ["R03"]

    assert not validator.validate(
        invalid, prompt_data
    )["valid"]

    print("PASS 9: Missing mandatory risks rejected")

    # TEST 10: Inspection requirement

    inspection_action = copy.deepcopy(action)

    inspection_action["requires_inspection"] = True

    inspection_prompt = builder.build(
        inspection_action
    )

    assert not validator.validate(
        valid_response,
        inspection_prompt
    )["valid"]

    inspection_result = agent.explain(
        inspection_action,
        use_llm=False
    )

    assert inspection_result["requires_inspection"]

    assert "R04" in inspection_result["risk_ids"]

    assert "blocked" in inspection_result[
        "approval_message"
    ].lower()

    print("PASS 10: Inspection warning preserved")

    # TEST 11: Invalid JSON

    assert not validator.validate(
        "This is not JSON",
        prompt_data
    )["valid"]

    print("PASS 11: Invalid JSON rejected")

    # TEST 12: Duplicate evidence

    invalid = copy.deepcopy(valid_response)

    invalid["reason_ids"] = ["E01", "E01"]

    assert not validator.validate(
        invalid, prompt_data
    )["valid"]

    print("PASS 12: Duplicate evidence rejected")

    # TEST 13: Negative impact warning

    loss_action = copy.deepcopy(action)

    loss_action["expected_profit_change"] = -50

    loss_prompt = builder.build(loss_action)

    invalid = copy.deepcopy(valid_response)

    invalid["reason_ids"] = ["E01", "E02"]

    assert not validator.validate(
        invalid, loss_prompt
    )["valid"]

    loss_result = agent.explain(
        loss_action,
        use_llm=False
    )

    assert "R05" in loss_result["risk_ids"]

    print("PASS 13: Financial loss warning preserved")

    # TEST 14: Ollama unavailable

    offline_agent = ExplanationAgent(
        client=UnavailableClient()
    )

    result = offline_agent.explain(action)

    assert result["status"] == "success"

    assert result["fallback_used"]

    assert not result["llm_used"]

    assert result["requires_approval"]

    print("PASS 14: Offline fallback working")

    # TEST 15: Invalid model output fallback

    invalid_agent = ExplanationAgent(
        client=InvalidResponseClient()
    )

    result = invalid_agent.explain(action)

    assert result["status"] == "success"

    assert result["fallback_used"]

    assert result["requires_approval"]

    assert result["action_id"] == action["action_id"]

    print("PASS 15: Invalid LLM output safely replaced")

    # TEST 16: Live Ollama generation

    print("\nTesting live Ollama explanation...")

    live_result = agent.explain(action)

    assert live_result["status"] == "success"

    assert live_result["requires_approval"]

    assert live_result["recommendation"]["quantity"] == 6

    assert live_result["expected_impact"][
        "expected_profit_change"
    ] == 180

    assert action == original_action

    live_llm_passed = live_result["llm_used"]

    if live_llm_passed:

        print("PASS 16: Live grounded LLM explanation")

    else:

        print(
            "FALLBACK 16: Live LLM response not accepted:",
            live_result["fallback_reason"]
        )

    print(json.dumps(
        live_result,
        indent=2,
        default=str
    ))

    # TEST 17: Actual Boss Agent integration

    print("\nGenerating actual Boss Agent plan...")

    simulator, boss, plan, predictions = (
        generate_real_plan()
    )

    assert plan["status"] == "success"

    assert len(plan["selected_actions"]) > 0

    original_plan = copy.deepcopy(plan)

    original_inventory = snapshot(simulator)

    print("\nGenerating plan explanations...")

    explained_plan = agent.explain_plan(
        plan,
        use_llm=True,
        max_llm_actions=3
    )

    assert explained_plan["status"] == "success"

    assert explained_plan["failed_explanations"] == 0

    assert explained_plan["total_actions"] == len(
        plan["selected_actions"]
    )

    assert (
        explained_plan["llm_explanations"]
        + explained_plan["fallback_explanations"]
        == explained_plan["total_actions"]
    )

    assert explained_plan["llm_explanations"] <= 3

    for original, explanation in zip(
        plan["selected_actions"],
        explained_plan["explanations"]
    ):

        assert explanation["action_id"] == (
            original["action_id"]
        )

        assert explanation["action_type"] == (
            original["action_type"]
        )

        assert explanation["requires_approval"]

        assert explanation["requires_inspection"] == bool(
            original.get("requires_inspection", False)
        )

        for field in [
            "quantity",
            "discount",
            "store_id",
            "source_store",
            "destination_store"
        ]:

            if field in original:

                assert explanation["recommendation"][
                    field
                ] == original[field]

        for field, value in (
            explanation["expected_impact"].items()
        ):

            assert value == original.get(field)

    assert plan == original_plan

    assert snapshot(simulator) == original_inventory

    print("PASS 17: Actual Boss Agent plan explained safely")

    # TEST 18: Human approval integration

    manager = ApprovalManager(
        simulator,
        boss,
        predictions
    )

    registered_actions = manager.register_plan(plan)

    assert len(registered_actions) > 0

    pending_action = registered_actions[0]

    pending_explanation = agent.explain(
        pending_action,
        use_llm=False
    )

    assert pending_explanation["status"] == "success"

    assert pending_explanation["action_id"] == (
        pending_action["action_id"]
    )

    assert pending_explanation["approval_status"] == (
        "Pending"
    )

    result = manager.execute(
        pending_action["action_id"]
    )

    assert not result["success"]

    assert snapshot(simulator) == original_inventory

    print("PASS 18: LLM cannot bypass human approval")

    # Save integration results

    output_dir = (
        Path(__file__).resolve().parent
        / "results"
        / "llm"
    )

    output_dir.mkdir(
        parents=True,
        exist_ok=True
    )

    output_path = (
        output_dir / "ollama_integration_results.json"
    )

    report = {
        "model": client.model,
        "live_llm_test_passed": live_llm_passed,
        "controlled_example": live_result,
        "actual_plan_explanations": explained_plan,
        "approval_test_passed": True
    }

    with open(
        output_path,
        "w",
        encoding="utf-8"
    ) as file:

        json.dump(
            report,
            file,
            indent=4,
            default=str
        )

    print("\n===== LLM INTEGRATION SUMMARY =====")

    print(
        "Total recommendations:",
        explained_plan["total_actions"]
    )

    print(
        "Ollama explanations:",
        explained_plan["llm_explanations"]
    )

    print(
        "Fallback explanations:",
        explained_plan["fallback_explanations"]
    )

    print(
        "Failed explanations:",
        explained_plan["failed_explanations"]
    )

    print("Original recommendations unchanged: True")

    print("Inventory unchanged: True")

    print("Human approval enforced: True")

    print("Results saved to:", output_path)

    if (
        live_llm_passed
        and explained_plan["llm_explanations"] > 0
    ):

        print(
            "\n===== ALL 18 INTEGRATION TESTS PASSED ====="
        )

    else:

        print(
            "\n===== SAFETY TESTS PASSED; "
            "LIVE LLM VALIDATION INCOMPLETE ====="
        )


if __name__ == "__main__":

    main()
