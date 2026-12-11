
from pathlib import Path

import joblib
import pandas as pd
import numpy as np


ROOT = Path(__file__).resolve().parents[2]

MODEL_PATH = ROOT / "models" / "demand_model.joblib"

DATA_PATH = (
    ROOT / "data" / "synthetic"
    / "synthetic_perishables.csv"
)


class DemandAgent:

    def __init__(self):

        self.name = "Demand Agent"

        if not MODEL_PATH.exists():
            raise FileNotFoundError(
                "Train the demand model first."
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

        self.mae = artifact["mae"]
        self.wape = artifact["wape"]

        self.history = pd.read_csv(DATA_PATH)

        self.history["date"] = pd.to_datetime(
            self.history["date"]
        )

        print("Demand Agent initialized successfully.")


    def predict(
        self,
        store_id,
        sku_id,
        forecast_date,
        temperature,
        event_flag=0,
        promotion_flag=0,
        selling_price=None
    ):

        forecast_date = pd.Timestamp(forecast_date)

        history = self.history[
            (self.history["store_id"] == store_id)
            & (self.history["sku_id"] == sku_id)
            & (self.history["date"] < forecast_date)
        ].sort_values("date")

        if len(history) < 7:
            raise ValueError(
                "At least 7 days of history are required."
            )

        recent = history.tail(7)

        expected_dates = pd.date_range(
            end=forecast_date - pd.Timedelta(days=1),
            periods=7
        )

        if recent["date"].tolist() != list(expected_dates):
            raise ValueError(
                "Seven consecutive recent days are required."
            )

        if selling_price is None:
            selling_price = float(
                recent["selling_price"].iloc[-1]
            )

        demand_lag_1 = float(
            recent["actual_demand"].iloc[-1]
        )

        demand_lag_7 = float(
            recent["actual_demand"].iloc[0]
        )

        demand_avg_7 = float(
            recent["actual_demand"].mean()
        )

        input_data = pd.DataFrame([{
            "store_id": store_id,
            "sku_id": sku_id,
            "day_of_week": forecast_date.day_of_week,
            "temperature": temperature,
            "event_flag": event_flag,
            "promotion_flag": promotion_flag,
            "selling_price": selling_price,
            "demand_lag_1": demand_lag_1,
            "demand_lag_7": demand_lag_7,
            "demand_avg_7": demand_avg_7
        }])

        prediction = self.model.predict(
            input_data[self.features]
        )[0]

        predicted_demand = int(
            max(0, np.rint(prediction))
        )

        result = {
            "agent": self.name,
            "store_id": store_id,
            "sku_id": sku_id,
            "product_name": str(
                recent["product_name"].iloc[-1]
            ),
            "forecast_date": str(
                forecast_date.date()
            ),
            "predicted_demand": predicted_demand,
            "historical_average": round(
                demand_avg_7, 2
            ),
            "model_mae": round(self.mae, 2),
            "model_wape": round(self.wape, 2),
            "temperature": temperature,
            "event_flag": event_flag,
            "promotion_flag": promotion_flag,
            "selling_price": selling_price,
            "status": "success"
        }

        return result
