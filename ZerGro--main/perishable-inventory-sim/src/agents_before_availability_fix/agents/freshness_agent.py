
from src.utils.freshness_predictor import (
    FreshnessPredictor
)


class FreshnessAgent:

    def __init__(self, simulator, sensor_provider=None):

        self.name = "Freshness Agent"

        self.simulator = simulator

        self.products = (
            simulator.products
            .set_index("sku_id")
            .to_dict("index")
        )

        self.sensor_provider = sensor_provider

        self.predictor = None

        if self.sensor_provider is not None:

            self.predictor = FreshnessPredictor()

        print(
            "Freshness Agent initialized successfully."
        )


    # ==========================================
    # 1. RULE-BASED FRESHNESS RISK
    # ==========================================

    def classify_risk(self, remaining_life):

        if remaining_life <= 0:
            return "Expired"

        elif remaining_life == 1:
            return "Critical"

        elif remaining_life == 2:
            return "High"

        elif remaining_life == 3:
            return "Moderate"

        else:
            return "Low"


    # ==========================================
    # 2. RECOMMEND PRIORITY
    # ==========================================

    def recommend_priority(self, risk):

        actions = {
            "Expired":
                "Remove from sellable inventory",

            "Critical":
                "Immediate rescue action",

            "High":
                "Consider markdown or transfer",

            "Moderate":
                "Monitor inventory",

            "Low":
                "Normal selling"
        }

        return actions[risk]


    # ==========================================
    # 3. ML STORAGE CONDITION ASSESSMENT
    # ==========================================

    def assess_storage(self, store_id, sku_id):

        product = self.products[sku_id]

        if self.predictor is None:

            return {
                "status": "ml_not_enabled",
                "method": "rule_based",
                "requires_inspection": False,
                "reason": "No sensor provider configured"
            }

        sensor_data = (
            self.sensor_provider.get_readings(
                store_id,
                product["product_name"]
            )
        )

        result = self.predictor.predict(
            product["product_name"],
            sensor_data
        )

        result["sensor_source"] = (
            "synthetic_demo"
            if sensor_data is not None
            else "unavailable"
        )

        return result


    # ==========================================
    # 4. ANALYZE INDIVIDUAL BATCH
    # ==========================================

    def analyze_batch(
        self,
        sku_id,
        batch,
        storage_result=None
    ):

        product = self.products[sku_id]

        original_life = int(
            product["shelf_life_days"]
        )

        remaining_life = int(
            batch["remaining_life"]
        )

        quantity = int(batch["quantity"])

        freshness_percentage = max(
            0,
            min(
                100,
                (remaining_life / original_life) * 100
            )
        )

        risk = self.classify_risk(
            remaining_life
        )

        priority = self.recommend_priority(risk)

        if storage_result is None:

            storage_result = {
                "status": "not_assessed",
                "method": "rule_based"
            }

        ml_available = (
            storage_result["status"] == "success"
        )

        requires_inspection = (
            storage_result.get(
                "requires_inspection", False
            )
        )

        if requires_inspection and risk != "Expired":

            priority += (
                "; Inspect storage conditions "
                "and product quality"
            )

        return {
            "batch_id": batch["batch_id"],
            "quantity": quantity,

            "original_shelf_life": original_life,

            "remaining_shelf_life": remaining_life,

            "freshness_percentage": round(
                freshness_percentage, 2
            ),

            "risk_level": risk,

            "recommended_priority": priority,

            "assessment_method": (
                "hybrid"
                if ml_available
                else "rule_based"
            ),

            "ml_storage_assessment":
                storage_result.copy(),

            "requires_inspection":
                requires_inspection
        }


    # ==========================================
    # 5. ANALYZE STORE-PRODUCT INVENTORY
    # ==========================================

    def analyze(self, store_id, sku_id):

        key = (store_id, sku_id)

        if key not in self.simulator.inventory:

            raise ValueError(
                "Invalid store ID or SKU ID."
            )

        batches = self.simulator.inventory[key]

        product = self.products[sku_id]

        storage_result = self.assess_storage(
            store_id, sku_id
        )

        batch_results = []

        risk_quantities = {
            "Expired": 0,
            "Critical": 0,
            "High": 0,
            "Moderate": 0,
            "Low": 0
        }

        total_quantity = 0

        weighted_freshness = 0

        ml_assessed_quantity = 0

        inspection_quantity = 0

        for batch in batches:

            if batch["quantity"] <= 0:
                continue

            result = self.analyze_batch(
                sku_id,
                batch,
                storage_result
            )

            batch_results.append(result)

            quantity = result["quantity"]

            risk = result["risk_level"]

            risk_quantities[risk] += quantity

            total_quantity += quantity

            weighted_freshness += (
                result["freshness_percentage"]
                * quantity
            )

            if result["assessment_method"] == "hybrid":

                ml_assessed_quantity += quantity

            if result["requires_inspection"]:

                inspection_quantity += quantity

        expired_quantity = (
            risk_quantities["Expired"]
        )

        critical_quantity = (
            risk_quantities["Critical"]
        )

        high_risk_quantity = (
            risk_quantities["High"]
        )

        near_expiry_quantity = (
            critical_quantity
            + high_risk_quantity
        )

        sellable_quantity = (
            total_quantity - expired_quantity
        )

        if total_quantity > 0:

            average_freshness = (
                weighted_freshness / total_quantity
            )

        else:

            average_freshness = None

        overall_risk = "No Stock"

        for risk in [
            "Expired",
            "Critical",
            "High",
            "Moderate",
            "Low"
        ]:

            if risk_quantities[risk] > 0:

                overall_risk = risk
                break

        return {
            "agent": self.name,

            "date": str(
                self.simulator.current_date.date()
            ),

            "store_id": store_id,

            "sku_id": sku_id,

            "product_name":
                product["product_name"],

            "total_inventory": total_quantity,

            "sellable_quantity":
                sellable_quantity,

            "expired_quantity":
                expired_quantity,

            "critical_quantity":
                critical_quantity,

            "high_risk_quantity":
                high_risk_quantity,

            "near_expiry_quantity":
                near_expiry_quantity,

            "average_freshness": (
                round(average_freshness, 2)
                if average_freshness is not None
                else None
            ),

            "overall_risk": overall_risk,

            "risk_quantities": risk_quantities,

            "number_of_batches":
                len(batch_results),

            "batches": batch_results,

            "assessment_method": (
                "hybrid"
                if ml_assessed_quantity > 0
                else "rule_based"
            ),

            "ml_assessed_quantity":
                ml_assessed_quantity,

            "rule_based_only_quantity": (
                total_quantity
                - ml_assessed_quantity
            ),

            "inspection_quantity":
                inspection_quantity,

            "requires_inspection":
                inspection_quantity > 0,

            "ml_storage_assessment":
                storage_result,

            "status": "success"
        }


    # ==========================================
    # 6. ANALYZE ENTIRE NETWORK
    # ==========================================

    def analyze_network(self):

        results = []

        for store_id, sku_id in (
            self.simulator.inventory.keys()
        ):

            result = self.analyze(
                store_id, sku_id
            )

            results.append(result)

        return results
