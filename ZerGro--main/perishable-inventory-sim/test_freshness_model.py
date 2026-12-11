
from pathlib import Path
import pandas as pd
import joblib

ROOT = Path(__file__).resolve().parent

MODEL_PATH = (
    ROOT / "models" / "freshness_model.joblib"
)

artifact = joblib.load(MODEL_PATH)

model = artifact["model"]
features = artifact["features"]

supported_fruits = artifact["supported_fruits"]
feature_ranges = artifact["feature_ranges"]

print("\n===== FRESHNESS MODEL LOADED =====")

print("Supported fruits:", supported_fruits)

print(
    "Test accuracy:",
    round(artifact["accuracy"] * 100, 2),
    "%"
)


def predict_freshness(
    fruit,
    temperature,
    humidity,
    light,
    co2
):

    fruit = fruit.strip().lower()

    if fruit not in supported_fruits:
        return {
            "status": "unsupported",
            "fruit": fruit,
            "reason": "Fruit not supported by model"
        }

    values = {
        "temperature": temperature,
        "humidity": humidity,
        "light": light,
        "co2": co2
    }

    for feature, value in values.items():

        minimum = feature_ranges[feature]["min"]
        maximum = feature_ranges[feature]["max"]

        if not minimum <= value <= maximum:

            return {
                "status": "out_of_range",
                "fruit": fruit,
                "reason": (
                    f"{feature} outside training range "
                    f"({minimum} to {maximum})"
                )
            }

    input_data = pd.DataFrame([{
        "fruit": fruit,
        "temperature": temperature,
        "humidity": humidity,
        "light": light,
        "co2": co2
    }])

    prediction = int(
        model.predict(input_data[features])[0]
    )

    probabilities = model.predict_proba(
        input_data[features]
    )[0]

    good_probability = float(probabilities[0])
    bad_probability = float(probabilities[1])

    return {
        "status": "success",
        "fruit": fruit,
        "temperature": temperature,
        "humidity": humidity,
        "light": light,
        "co2": co2,
        "predicted_condition":
            "Good" if prediction == 0 else "Bad",
        "good_class_probability":
            round(good_probability * 100, 2),
        "bad_class_probability":
            round(bad_probability * 100, 2),
        "model_confidence":
            round(max(probabilities) * 100, 2)
    }


# ==========================================
# TEST CASES
# ==========================================

test_cases = [
    {
        "fruit": "banana",
        "temperature": 25,
        "humidity": 89,
        "light": 20.179643,
        "co2": 388
    },
    {
        "fruit": "tomato",
        "temperature": 23,
        "humidity": 90,
        "light": 12.621448,
        "co2": 316
    },
    {
        "fruit": "orange",
        "temperature": 24,
        "humidity": 95,
        "light": 14.835898,
        "co2": 370
    },
    {
        "fruit": "pineapple",
        "temperature": 25,
        "humidity": 95,
        "light": 10.104045,
        "co2": 355
    },
    {
        "fruit": "milk",
        "temperature": 24,
        "humidity": 90,
        "light": 15,
        "co2": 320
    },
    {
        "fruit": "banana",
        "temperature": 40,
        "humidity": 90,
        "light": 15,
        "co2": 320
    }
]

for index, case in enumerate(test_cases, 1):

    print(f"\n===== TEST CASE {index} =====")

    result = predict_freshness(**case)

    for key, value in result.items():
        print(f"{key}: {value}")

    if index <= 4:

        assert result["status"] == "success"

        assert result["predicted_condition"] in [
            "Good", "Bad"
        ]

        total_probability = (
            result["good_class_probability"]
            + result["bad_class_probability"]
        )

        assert abs(total_probability - 100) < 0.02

    elif index == 5:

        assert result["status"] == "unsupported"

    elif index == 6:

        assert result["status"] == "out_of_range"

    print("TEST PASSED")


print("\n===== ALL FRESHNESS MODEL TESTS PASSED =====")
