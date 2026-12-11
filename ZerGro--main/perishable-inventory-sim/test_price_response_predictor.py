
from src.utils.price_response_predictor import (
    PriceResponsePredictor
)


predictor = PriceResponsePredictor()


# TEST 1: Supported Bread discount

print("\n===== TEST 1: BREAD =====")

result = predictor.predict(
    sku_id="P002",
    base_demand=100,
    discount_percentage=20
)

for key, value in result.items():
    print(f"{key}: {value}")

assert result["ml_available"] is True

assert result["predicted_demand"] == 130

assert result["ml_experimental_demand"] == 115

assert result["ml_operationally_approved"] is False

print("PASS")


# TEST 2: Unsupported Milk discount

print("\n===== TEST 2: MILK =====")

result = predictor.predict(
    sku_id="P001",
    base_demand=100,
    discount_percentage=5
)

assert result["ml_available"] is False

assert result["predicted_demand"] == 108

print(result)

print("PASS")


# TEST 3: Supported Banana discount

print("\n===== TEST 3: BANANA =====")

result = predictor.predict(
    sku_id="P003",
    base_demand=100,
    discount_percentage=20
)

assert result["ml_available"] is True

assert result["ml_experimental_demand"] == 114

print(result)

print("PASS")


# TEST 4: Unsupported Tomato discount

print("\n===== TEST 4: TOMATO =====")

result = predictor.predict(
    sku_id="P004",
    base_demand=100,
    discount_percentage=20
)

assert result["ml_available"] is False

print(result)

print("PASS")


# TEST 5: Zero discount

print("\n===== TEST 5: ZERO DISCOUNT =====")

result = predictor.predict(
    sku_id="P001",
    base_demand=100,
    discount_percentage=0
)

assert result["predicted_demand"] == 100

print("PASS")


# TEST 6: Zero demand

print("\n===== TEST 6: ZERO DEMAND =====")

result = predictor.predict(
    sku_id="P002",
    base_demand=0,
    discount_percentage=20
)

assert result["predicted_demand"] == 0

assert result["ml_experimental_demand"] == 0

print("PASS")


# TEST 7: Invalid discount

print("\n===== TEST 7: INVALID DISCOUNT =====")

try:

    predictor.predict(
        sku_id="P001",
        base_demand=100,
        discount_percentage=80
    )

except ValueError:

    print("PASS")

else:

    raise AssertionError(
        "Invalid discount was accepted."
    )


# TEST 8: Complete network coverage

print("\n===== TEST 8: NETWORK COVERAGE =====")

ml_candidates = 0

fallbacks = 0

for i in range(1, 11):

    sku_id = f"P{i:03d}"

    for discount in [5, 10, 15, 20, 25, 30]:

        result = predictor.predict(
            sku_id=sku_id,
            base_demand=100,
            discount_percentage=discount
        )

        if result["ml_available"]:

            ml_candidates += 1

        else:

            fallbacks += 1

        assert (
            result["selected_method"]
            == "rule_based_simulation"
        )

        assert (
            result["ml_operationally_approved"]
            is False
        )

print("Total scenarios:", 60)

print("ML experimental candidates:", ml_candidates)

print("Unsupported ML scenarios:", fallbacks)

assert ml_candidates == 10

assert fallbacks == 50

print("PASS")

print(
    "\n===== ALL PRICE RESPONSE TESTS PASSED ====="
)
