
import json
import copy

from src.simulation.inventory_simulator import InventorySimulator

from src.agents.demand_agent import DemandAgent

from src.agents.freshness_agent import FreshnessAgent

from src.agents.inventory_agent import InventoryRiskAgent

from src.agents.markdown_agent import MarkdownAgent


# Initialize agents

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


# TEST 1: Price response

print("\n===== PRICE RESPONSE TEST =====")

assert markdown_agent.predict_discounted_demand(
    100, 0
) == 100

assert markdown_agent.predict_discounted_demand(
    100, 10
) == 115

assert markdown_agent.predict_discounted_demand(
    100, 20
) == 130

assert markdown_agent.predict_discounted_demand(
    100, 30
) == 145

print("PASS: Discount demand calculation")


# TEST 2: Single product recommendation

print("\n===== MARKDOWN RECOMMENDATION TEST =====")

risk = get_risk("S001", "P001")

result = markdown_agent.recommend(risk)

print(json.dumps(result, indent=4))

assert result["status"] == "success"

assert result["expected_waste_reduction"] >= 0

assert result["recommended_utility"] >= (
    result["baseline_utility"]
)

print("PASS: Markdown recommendation")


# TEST 3: Compare all discount scenarios

print("\n===== DISCOUNT COMPARISON =====")

for discount in [0, 5, 10, 15, 20, 25, 30]:

    scenario = markdown_agent.evaluate_discount(
        risk,
        discount
    )

    print(
        "Discount:", discount,
        "| Price:", scenario["new_selling_price"],
        "| Sales:", scenario["expected_sales"],
        "| Waste:", scenario["expected_waste"],
        "| Profit:",
        scenario["expected_net_contribution"],
        "| Utility:", scenario["utility_score"]
    )

    assert scenario["initial_inventory"] == (
        scenario["expected_sales"]
        + scenario["expected_waste"]
        + scenario["closing_inventory"]
    )

print("PASS: Discount scenario evaluation")


# TEST 4: Controlled waste reduction

print("\n===== CONTROLLED WASTE TEST =====")

key = ("S001", "P001")

original_batches = copy.deepcopy(
    simulator.inventory[key]
)

try:

    simulator.inventory[key] = [
        {
            "batch_id": "TEST001",
            "quantity": 120,
            "remaining_life": 1
        }
    ]

    controlled_risk = get_risk(*key)

    controlled_risk["predicted_daily_demand"] = 100

    controlled_risk["near_expiry_waste"] = 20

    baseline = markdown_agent.evaluate_discount(
        controlled_risk,
        0
    )

    discounted = markdown_agent.evaluate_discount(
        controlled_risk,
        20
    )

    assert baseline["expected_waste"] == 20

    assert discounted["expected_waste"] == 0

    print(
        "Waste without discount:",
        baseline["expected_waste"]
    )

    print(
        "Waste with 20% discount:",
        discounted["expected_waste"]
    )

finally:

    simulator.inventory[key] = original_batches

print("PASS: Controlled waste reduction")


# TEST 5: Empty inventory

print("\n===== EMPTY INVENTORY TEST =====")

risk = get_risk("S004", "P001")

result = markdown_agent.recommend(risk)

assert result["recommended_discount"] == 0

assert result["recommended_action"] == "No Markdown"

print("PASS: No markdown for empty inventory")


# TEST 6: Network-wide markdown recommendations

print("\n===== NETWORK MARKDOWN ANALYSIS =====")

inventory_before = copy.deepcopy(
    simulator.inventory
)

markdowns_before = copy.deepcopy(
    simulator.markdowns
)

recommendations = []

for store_id, sku_id in simulator.inventory:

    risk = get_risk(store_id, sku_id)

    result = markdown_agent.recommend(risk)

    recommendations.append(result)

    if result["recommended_discount"] > 0:

        print(
            store_id,
            "|", result["product_name"],
            "| Discount:",
            result["recommended_discount"],
            "| New price:",
            result["new_selling_price"],
            "| Waste saved:",
            result["expected_waste_reduction"],
            "| Profit change:",
            result["expected_profit_change"]
        )


# Validate recommendations

assert len(recommendations) == 40

for result in recommendations:

    assert result["recommended_discount"] >= 0

    assert result["expected_waste_reduction"] >= 0

    assert result["recommended_utility"] >= (
        result["baseline_utility"]
    )

    if result["recommended_discount"] > 0:

        assert result["new_selling_price"] >= (
            result["cost_price"]
        )


# Network summary

active_markdowns = [
    r for r in recommendations
    if r["recommended_discount"] > 0
]

print("\n===== NETWORK SUMMARY =====")

print(
    "Inventory positions:",
    len(recommendations)
)

print(
    "Proposed markdowns:",
    len(active_markdowns)
)

print(
    "Expected waste without markdown:",
    sum(
        r["baseline_expected_waste"]
        for r in recommendations
    )
)

print(
    "Expected waste after markdown:",
    sum(
        r["expected_waste_after_markdown"]
        for r in recommendations
    )
)

print(
    "Total expected waste reduction:",
    sum(
        r["expected_waste_reduction"]
        for r in active_markdowns
    )
)

print(
    "Total expected extra sales:",
    sum(
        r["expected_extra_sales"]
        for r in active_markdowns
    )
)

print(
    "Total expected profit change:",
    round(
        sum(
            r["expected_profit_change"]
            for r in active_markdowns
        ),
        2
    )
)


# Ensure no actions were executed

assert simulator.inventory == inventory_before

assert simulator.markdowns == markdowns_before

print("PASS: Recommendation-only mode")

print("PASS: Network markdown analysis")

print("\n===== ALL MARKDOWN AGENT TESTS PASSED =====")
