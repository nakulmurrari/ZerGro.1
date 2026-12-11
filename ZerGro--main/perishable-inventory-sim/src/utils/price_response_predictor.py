
from pathlib import Path

import math
import pandas as pd


ROOT = Path(__file__).resolve().parents[2]

AUDIT_PATH = (
    ROOT / "results"
    / "price_v2_reliability_audit.csv"
)


class PriceResponsePredictor:

    def __init__(self):

        self.name = "Hybrid Price Response Predictor"

        self.price_sensitivity = 1.5

        self.audit = pd.read_csv(AUDIT_PATH)

        assert not self.audit.duplicated([
            "sku_id",
            "discount_percentage"
        ]).any()

        print(
            "Price Response Predictor initialized."
        )

    def predict(
        self,
        sku_id,
        base_demand,
        discount_percentage
    ):

        base_demand = float(base_demand)

        discount = float(discount_percentage)

        if not math.isfinite(base_demand):
            raise ValueError("Invalid base demand.")

        if not math.isfinite(discount):
            raise ValueError("Invalid discount.")

        if base_demand < 0:
            raise ValueError(
                "Demand cannot be negative."
            )

        if not 0 <= discount <= 50:
            raise ValueError(
                "Discount must be between 0 and 50."
            )

        if sku_id not in self.audit["sku_id"].values:
            raise ValueError("Unknown SKU.")

        # Existing simulation assumption

        rule_uplift = (
            self.price_sensitivity
            * discount
        )

        rule_demand = int(round(

            base_demand
            * (1 + rule_uplift / 100)

        ))

        result = {

            "sku_id": sku_id,

            "base_demand": base_demand,

            "discount_percentage": discount,

            "rule_based_uplift": rule_uplift,

            "rule_based_demand": rule_demand,

            "predicted_demand": rule_demand,

            "selected_method":
                "rule_based_simulation",

            "ml_available": False,

            "ml_estimated_uplift": None,

            "ml_experimental_demand": None,

            "training_support": None,

            "matched_pairs": None,

            "causal_effect_validated": False,

            "ml_operationally_approved": False,

            "requires_approval": True,

            "status": "success"
        }

        if discount == 0:

            result["reason"] = (
                "No discount applied."
            )

            return result

        matched = self.audit[

            (self.audit["sku_id"] == sku_id)

            &

            (
                self.audit["discount_percentage"]
                == discount
            )
        ]

        if matched.empty:

            result["reason"] = (
                "Discount scenario not audited."
            )

            return result

        row = matched.iloc[0]

        result["training_support"] = int(
            row["training_support"]
        )

        result["matched_pairs"] = int(
            row["matched_store_product_pairs"]
        )

        if row["status"] != "EXPERIMENTAL_CANDIDATE":

            result["reason"] = str(
                row["reason"]
            )

            return result

        uplift = float(
            row["estimated_change_percentage"]
        )

        if not math.isfinite(uplift):

            result["reason"] = (
                "Invalid ML estimate."
            )

            return result

        ml_demand = int(round(

            base_demand
            * (1 + uplift / 100)

        ))

        result.update({

            "ml_available": True,

            "ml_estimated_uplift": round(
                uplift, 2
            ),

            "ml_experimental_demand": ml_demand,

            "reason": (
                "ML estimate passed preliminary "
                "screening. Experimental only."
            )
        })

        return result
