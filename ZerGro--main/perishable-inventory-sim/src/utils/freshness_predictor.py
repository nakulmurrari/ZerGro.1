
from pathlib import Path
import math
import joblib
import pandas as pd


ROOT = Path(__file__).resolve().parents[2]

MODEL_PATH = (
    ROOT / "models" / "freshness_model.joblib"
)


class FreshnessPredictor:

    def __init__(self):

        if not MODEL_PATH.exists():
            raise FileNotFoundError(
                "Freshness model not found. "
                "Train the model first."
            )

        artifact = joblib.load(MODEL_PATH)

        self.model = artifact["model"]

        # Disable parallel prediction workers
        # to avoid sklearn parallel processing warnings

        self.model.set_params(**{
            key: 1
            for key in self.model.get_params(deep=True)
            if key == "n_jobs"
            or key.endswith("__n_jobs")
        })

        self.features = artifact["features"]

        self.supported_fruits = (
            artifact["supported_fruits"]
        )

        self.feature_ranges = (
            artifact["feature_ranges"]
        )

        self.accuracy = artifact["accuracy"]

        print(
            "Freshness ML Predictor initialized."
        )


    def predict(self, fruit, sensor_data=None):

        fruit = str(fruit).strip().lower()

        # 1. Check product compatibility

        if fruit not in self.supported_fruits:

            return {
                "status": "unsupported",
                "method": "rule_based",
                "reason": "Product not supported by ML model"
            }

        # 2. Check sensor availability

        if not sensor_data:

            return {
                "status": "missing_sensor_data",
                "method": "rule_based",
                "reason": "Environmental readings unavailable"
            }

        required_features = [
            "temperature",
            "humidity",
            "light",
            "co2"
        ]

        values = {}

        # 3. Validate environmental readings

        for feature in required_features:

            if feature not in sensor_data:

                return {
                    "status": "missing_feature",
                    "method": "rule_based",
                    "reason": f"Missing {feature}"
                }

            try:
                value = float(sensor_data[feature])

            except (ValueError, TypeError):

                return {
                    "status": "invalid_input",
                    "method": "rule_based",
                    "reason": f"Invalid {feature}"
                }

            minimum = (
                self.feature_ranges[feature]["min"]
            )

            maximum = (
                self.feature_ranges[feature]["max"]
            )

            if (
                not math.isfinite(value)
                or not minimum <= value <= maximum
            ):

                return {
                    "status": "out_of_range",
                    "method": "rule_based",
                    "reason": (
                        f"{feature} outside training range "
                        f"({minimum} to {maximum})"
                    )
                }

            values[feature] = value

        # 4. Prepare ML input

        input_data = pd.DataFrame([{
            "fruit": fruit,
            **values
        }])

        # 5. Generate prediction

        prediction = int(
            self.model.predict(
                input_data[self.features]
            )[0]
        )

        probabilities = self.model.predict_proba(
            input_data[self.features]
        )[0]

        scores = dict(
            zip(self.model.classes_, probabilities)
        )

        good_probability = float(scores[0])

        bad_probability = float(scores[1])

        condition = (
            "Good" if prediction == 0 else "Bad"
        )

        # 6. Generate advisory

        if condition == "Bad":

            advisory = (
                "Inspect storage conditions and "
                "verify product quality"
            )

        else:

            advisory = (
                "Continue normal monitoring"
            )

        # 7. Return ML result

        return {
            "status": "success",
            "method": "machine_learning",
            "fruit": fruit,
            "predicted_condition": condition,
            "good_class_probability": round(
                good_probability * 100, 2
            ),
            "bad_class_probability": round(
                bad_probability * 100, 2
            ),
            "model_confidence": round(
                max(probabilities) * 100, 2
            ),
            "model_test_accuracy": round(
                self.accuracy * 100, 2
            ),
            "sensor_data": values,
            "advisory": advisory,
            "requires_inspection": condition == "Bad"
        }
