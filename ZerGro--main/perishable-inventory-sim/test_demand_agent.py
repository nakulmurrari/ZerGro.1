
import json

from src.agents.demand_agent import DemandAgent


agent = DemandAgent()

print("\n===== DEMAND AGENT TEST =====")

result = agent.predict(
    store_id="S001",
    sku_id="P001",
    forecast_date="2026-04-01",
    temperature=32,
    event_flag=0,
    promotion_flag=0
)

print(json.dumps(result, indent=4))

assert result["status"] == "success"

assert result["predicted_demand"] >= 0

assert result["store_id"] == "S001"

assert result["sku_id"] == "P001"

print("\nPASS: Demand Agent is working.")


print("\n===== MULTIPLE STORE TEST =====")

for store in ["S001", "S002", "S003", "S004"]:

    result = agent.predict(
        store_id=store,
        sku_id="P001",
        forecast_date="2026-04-01",
        temperature=32
    )

    print(
        store,
        "| Milk demand:",
        result["predicted_demand"],
        "units"
    )

print("\n===== ALL TESTS COMPLETED =====")
