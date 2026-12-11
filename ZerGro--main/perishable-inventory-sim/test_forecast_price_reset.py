from src.integration.engine_service import EngineService
import pandas as pd

engine = EngineService()

history = engine.demand_agent.history

mask = (
    (history["store_id"] == "S001")
    & (history["sku_id"] == "P001")
    & (history["date"] == pd.Timestamp("2026-03-31"))
)

assert mask.sum() == 1, "Historical record not found"

history.loc[mask, "selling_price"] = 24.0

result = engine.generate_predictions()

milk = next(
    forecast
    for forecast in result["forecasts"]
    if forecast["store_id"] == "S001"
    and forecast["sku_id"] == "P001"
)

print("\nFORECAST PRICE RESET TEST")
print("-" * 40)
print("Product:", milk["product_name"])
print("Previous discounted price:", 24.0)
print("Expected normal price:", 32.0)
print("Actual forecast price:", milk["selling_price"])
print("Forecast date:", milk["forecast_date"])
print("Predicted demand:", milk["predicted_demand"])
print("Total forecasts:", result["total_positions"])

assert milk["selling_price"] == 32.0
assert result["total_positions"] == 40
assert milk["status"] == "success"

print("\nALL TESTS PASSED")
