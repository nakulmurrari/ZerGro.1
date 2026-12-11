
from src.utils.freshness_predictor import (
    FreshnessPredictor
)

predictor = FreshnessPredictor()

sensor_data = {
    "temperature": 25,
    "humidity": 89,
    "light": 20.179643,
    "co2": 388
}

test_cases = [
    (
        "Banana",
        sensor_data,
        "success"
    ),
    (
        "Tomato",
        {
            "temperature": 23,
            "humidity": 90,
            "light": 12.621448,
            "co2": 316
        },
        "success"
    ),
    (
        "Orange",
        {
            "temperature": 24,
            "humidity": 95,
            "light": 14.835898,
            "co2": 370
        },
        "success"
    ),
    (
        "Milk",
        sensor_data,
        "unsupported"
    ),
    (
        "Banana",
        None,
        "missing_sensor_data"
    ),
    (
        "Banana",
        {
            "temperature": 40,
            "humidity": 90,
            "light": 15,
            "co2": 320
        },
        "out_of_range"
    ),
    (
        "Banana",
        {"temperature": 25},
        "missing_feature"
    ),
    (
        "Banana",
        {
            **sensor_data,
            "temperature": "invalid"
        },
        "invalid_input"
    )
]

for index, case in enumerate(test_cases, 1):

    fruit, readings, expected_status = case

    print(f"\n===== TEST {index}: {fruit} =====")

    result = predictor.predict(
        fruit,
        readings
    )

    for key, value in result.items():
        print(f"{key}: {value}")

    assert result["status"] == expected_status

    if expected_status == "success":

        assert result["method"] == "machine_learning"

        assert result["predicted_condition"] in [
            "Good", "Bad"
        ]

        total = (
            result["good_class_probability"]
            + result["bad_class_probability"]
        )

        assert abs(total - 100) < 0.02

    else:

        assert result["method"] == "rule_based"

    print("TEST PASSED")


print(
    "\n===== ALL 8 PREDICTOR TESTS PASSED ====="
)
