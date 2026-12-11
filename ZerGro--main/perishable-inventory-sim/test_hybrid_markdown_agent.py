
import copy
import json

from src.simulation.inventory_simulator import InventorySimulator
from src.agents.demand_agent import DemandAgent
from src.agents.freshness_agent import FreshnessAgent
from src.agents.inventory_agent import InventoryRiskAgent
from src.agents.markdown_agent import MarkdownAgent


# ==========================================
# INITIALIZE AGENTS
# ==========================================

simulator = InventorySimulator()

demand_agent = DemandAgent()

freshness_agent = FreshnessAgent(simulator)

inventory_agent = InventoryRiskAgent(simulator)

markdown_agent = MarkdownAgent(simulator)

forecast_date = str(
    simulator.current_date.date()
)


# Helper function

def get_risk(store_id, sku_id):

    demand = demand_agent.predict(
        store_id=store_id,
        sku_id=sku_id,
        forecast_date=forecast_date,
        temperature=32
    )

    freshness = freshness_agent.analyze(
        store_id,
        sku_id
    )

    return inventory_agent.analyze(
        demand,
        freshness
    )


# Capture original simulator state

inventory_before = copy.deepcopy(
    simulator.inventory
)

markdowns_before = copy.deepcopy(
    simulator.markdowns
)

logs_before = copy.deepcopy(
    simulator.action_logs
)


# ==========================================
# TEST 1: SUPPORTED ML SCENARIO
# ==========================================

print("\n===== TEST 1: SUPPORTED ML SCENARIO =====")

risk = get_risk("S001", "P002")

risk["predicted_daily_demand"] = 100

scenario = markdown_agent.evaluate_discount(
    risk,
    20
)

print(json.dumps(
    scenario["price_response"],
    indent=4
))

assert scenario["ml_available"] is True

assert scenario["discounted_daily_demand"] == 130

assert scenario["ml_experimental_demand"] == 115

assert scenario["prediction_method"] == (
    "rule_based_simulation"
)

assert scenario["ml_operationally_approved"] is False

print("PASS: Supported ML scenario")


# ==========================================
# TEST 2: UNSUPPORTED ML SCENARIO
# ==========================================

print("\n===== TEST 2: UNSUPPORTED ML SCENARIO =====")

risk = get_risk("S001", "P001")

risk["predicted_daily_demand"] = 100

scenario = markdown_agent.evaluate_discount(
    risk,
    5
)

assert scenario["ml_available"] is False

assert scenario["ml_experimental_demand"] is None

assert scenario["discounted_daily_demand"] == 108

print(json.dumps(
    scenario["price_response"],
    indent=4
))

print("PASS: Rule-based fallback")


# ==========================================
# TEST 3: ZERO DISCOUNT
# ==========================================

print("\n===== TEST 3: ZERO DISCOUNT =====")

scenario = markdown_agent.evaluate_discount(
    risk,
    0
)

assert scenario["discounted_daily_demand"] == 100

assert scenario["ml_available"] is False

print("PASS: Zero discount handling")


# ==========================================
# TEST 4: SIMULATION CONSISTENCY
# ==========================================

print("\n===== TEST 4: SIMULATION CONSISTENCY =====")

scenario_count = 0

ml_count = 0

for store_id, sku_id in simulator.inventory:

    risk = get_risk(store_id, sku_id)

    base_demand = risk["predicted_daily_demand"]

    for discount in [0, 5, 10, 15, 20, 25, 30]:

        scenario = markdown_agent.evaluate_discount(
            risk,
            discount
        )

        original_prediction = (
            markdown_agent.predict_discounted_demand(
                base_demand,
                discount
            )
        )

        # Validate original demand calculation

        assert (
            scenario["discounted_daily_demand"]
            == original_prediction
        )

        # Validate inventory balance

        assert scenario["initial_inventory"] == (
            scenario["expected_sales"]
            + scenario["expected_waste"]
            + scenario["closing_inventory"]
        )

        # Validate demand balance

        assert scenario["expected_demand"] == (
            scenario["expected_sales"]
            + scenario["expected_stockouts"]
        )

        # Ensure ML remains advisory

        assert (
            scenario["causal_effect_validated"]
            is False
        )

        assert (
            scenario["ml_operationally_approved"]
            is False
        )

        assert (
            scenario["prediction_method"]
            == "rule_based_simulation"
        )

        if scenario["ml_available"]:

            ml_count += 1

        scenario_count += 1


assert scenario_count == 280

assert ml_count == 40

print("Scenarios evaluated:", scenario_count)

print("ML evidence available:", ml_count)

print("PASS: Original simulation preserved")


# ==========================================
# TEST 5: NETWORK RECOMMENDATIONS
# ==========================================

print("\n===== TEST 5: NETWORK RECOMMENDATIONS =====")

recommendations = []

for store_id, sku_id in simulator.inventory:

    risk = get_risk(store_id, sku_id)

    result = markdown_agent.recommend(risk)

    recommendations.append(result)

    assert result["status"] == "success"

    assert result["expected_waste_reduction"] >= 0

    assert result["recommended_utility"] >= (
        result["baseline_utility"]
    )

    assert result["ml_operationally_approved"] is False

    assert result["causal_effect_validated"] is False

    if result["recommended_discount"] > 0:

        # Validate minimum selling price

        assert result["new_selling_price"] >= (
            result["cost_price"]
        )

        # Validate approval requirement

        assert result["requires_approval"] is True

        print(
            store_id,
            "|", result["product_name"],
            "| Discount:",
            result["recommended_discount"],
            "| ML evidence:",
            result["ml_available"],
            "| Waste saved:",
            result["expected_waste_reduction"],
            "| Profit change:",
            result["expected_profit_change"]
        )

    else:

        assert result["recommended_action"] == (
            "No Markdown"
        )

assert len(recommendations) == 40

print("PASS: Network recommendations")


# ==========================================
# TEST 6: NO UNAUTHORIZED EXECUTION
# ==========================================

print("\n===== TEST 6: NO UNAUTHORIZED EXECUTION =====")

assert simulator.inventory == inventory_before

assert simulator.markdowns == markdowns_before

assert simulator.action_logs == logs_before

print("PASS: Live inventory unchanged")

print("PASS: No markdown executed")

print("PASS: Action logs unchanged")


# ==========================================
# FINAL SUMMARY
# ==========================================

active_markdowns = [
    r for r in recommendations
    if r["recommended_discount"] > 0
]

ml_markdowns = [
    r for r in active_markdowns
    if r["ml_available"]
]

baseline_waste = sum(
    r["baseline_expected_waste"]
    for r in recommendations
)

optimized_waste = sum(
    r["expected_waste_after_markdown"]
    for r in recommendations
)

waste_reduction = sum(
    r["expected_waste_reduction"]
    for r in recommendations
)

extra_sales = sum(
    r["expected_extra_sales"]
    for r in recommendations
)

profit_change = round(
    sum(
        r["expected_profit_change"]
        for r in recommendations
    ),
    2
)

waste_reduction_percentage = (
    waste_reduction / baseline_waste * 100
    if baseline_waste > 0 else 0
)

assert baseline_waste - optimized_waste == (
    waste_reduction
)


print("\n===== HYBRID MARKDOWN SUMMARY =====")

print(
    "Inventory positions:",
    len(recommendations)
)

print(
    "Discount scenarios evaluated:",
    scenario_count
)

print(
    "Scenarios with experimental ML evidence:",
    ml_count
)

print(
    "Proposed markdowns:",
    len(active_markdowns)
)

print(
    "Proposed markdowns with ML evidence:",
    len(ml_markdowns)
)

print(
    "Expected waste before markdown:",
    baseline_waste
)

print(
    "Expected waste after markdown:",
    optimized_waste
)

print(
    "Total expected waste reduction:",
    waste_reduction
)

print(
    "Waste reduction percentage:",
    round(waste_reduction_percentage, 2),
    "%"
)

print(
    "Total expected extra sales:",
    extra_sales
)

print(
    "Total expected profit change:",
    profit_change
)

print("ML operationally approved: NO")

print("Causal price response validated: NO")

print("Live inventory modified: NO")

print("\n===== ALL HYBRID MARKDOWN TESTS PASSED =====")
