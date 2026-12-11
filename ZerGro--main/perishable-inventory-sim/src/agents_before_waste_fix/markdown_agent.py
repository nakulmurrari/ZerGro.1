
import math

from src.config.settings import WEIGHTS
from src.utils.price_response_predictor import PriceResponsePredictor


class MarkdownAgent:

    def __init__(self, simulator):

        self.name = "Markdown Agent"
        self.simulator = simulator

        self.elasticity = 1.5

        # Initialize hybrid price-response predictor
        self.price_response_predictor = PriceResponsePredictor()

        self.discount_options = [
            0, 5, 10, 15, 20, 25, 30
        ]

        self.weights = WEIGHTS.copy()

        self.products = (
            simulator.products
            .set_index("sku_id")
            .to_dict("index")
        )

        print("Hybrid Markdown Agent initialized successfully.")


    # ==========================================
    # 1. ESTIMATE DEMAND AFTER MARKDOWN
    # ==========================================

    def predict_discounted_demand(
        self,
        base_demand,
        discount
    ):

        price_factor = (
            1 + self.elasticity * discount / 100
        )

        return max(
            0,
            int(round(base_demand * price_factor))
        )


    # ==========================================
    # 2. EVALUATE A DISCOUNT SCENARIO
    # ==========================================

    def evaluate_discount(
        self,
        risk_result,
        discount
    ):

        if not 0 <= discount <= 50:
            raise ValueError(
                "Invalid discount percentage."
            )

        store_id = risk_result["store_id"]
        sku_id = risk_result["sku_id"]

        product = self.products[sku_id]

        selling_price = float(
            product["selling_price"]
        )

        cost_price = float(
            product["cost_price"]
        )

        base_demand = int(
            risk_result["predicted_daily_demand"]
        )

        # Copy batches without modifying live inventory

        batches = [
            dict(batch)
            for batch in
            self.simulator.inventory[(store_id, sku_id)]
            if batch["quantity"] > 0
            and batch["remaining_life"] > 0
        ]

        initial_inventory = sum(
            batch["quantity"]
            for batch in batches
        )

        horizon = max(
            (
                batch["remaining_life"]
                for batch in batches
            ),
            default=1
        )

        total_sales = 0
        total_waste = 0
        total_demand = 0
        total_stockouts = 0
        total_revenue = 0.0
        base_demand_served = 0

        discounted_price = (
            selling_price * (1 - discount / 100)
        )


        # ==========================================
        # HYBRID PRICE RESPONSE INTEGRATION
        # ==========================================

        price_response = (
            self.price_response_predictor.predict(
                sku_id=sku_id,
                base_demand=base_demand,
                discount_percentage=discount
            )
        )

        # Rule-based prediction remains the
        # primary input for simulation.

        discounted_demand = (
            price_response["predicted_demand"]
        )


        # ==========================================
        # SIMULATE INVENTORY UNTIL EXPIRY
        # ==========================================

        # Markdown is applied for today only.
        # Later days return to normal price.

        for day in range(horizon):

            if day == 0:

                daily_demand = discounted_demand
                daily_price = discounted_price

            else:

                daily_demand = base_demand
                daily_price = selling_price

            total_demand += daily_demand


            # FEFO: First Expired, First Out

            batches.sort(
                key=lambda b: b["remaining_life"]
            )

            remaining_demand = daily_demand

            daily_sales = 0

            for batch in batches:

                sold = min(
                    batch["quantity"],
                    remaining_demand
                )

                batch["quantity"] -= sold

                remaining_demand -= sold

                daily_sales += sold

                if remaining_demand <= 0:
                    break

            total_sales += daily_sales

            total_stockouts += remaining_demand

            total_revenue += (
                daily_sales * daily_price
            )


            # Use normal demand for fair availability
            # comparison across discount options

            base_demand_served += min(
                daily_sales,
                base_demand
            )


            # Age remaining inventory

            for batch in batches:

                batch["remaining_life"] -= 1

                if batch["remaining_life"] <= 0:

                    total_waste += batch["quantity"]

                    batch["quantity"] = 0


            # Remove expired and empty batches

            batches = [
                batch for batch in batches
                if batch["quantity"] > 0
                and batch["remaining_life"] > 0
            ]


        # ==========================================
        # INVENTORY BALANCE
        # ==========================================

        closing_inventory = sum(
            batch["quantity"]
            for batch in batches
        )

        assert initial_inventory == (
            total_sales
            + total_waste
            + closing_inventory
        ), "Inventory balance failed."

        assert total_demand == (
            total_sales
            + total_stockouts
        ), "Demand balance failed."


        # ==========================================
        # FINANCIAL CALCULATIONS
        # ==========================================

        product_cost = (
            total_sales * cost_price
        )

        waste_cost = (
            total_waste * cost_price
        )

        net_contribution = (
            total_revenue
            - product_cost
            - waste_cost
        )

        waste_rate = (
            total_waste / initial_inventory
            if initial_inventory > 0 else 0
        )

        normal_demand = (
            base_demand * horizon
        )

        availability = (
            base_demand_served / normal_demand
            if normal_demand > 0 else 1
        )


        # ==========================================
        # MULTI-OBJECTIVE UTILITY
        # ==========================================

        financial_scale = max(
            1.0,
            initial_inventory * selling_price
        )

        margin_score = (
            net_contribution / financial_scale
        )

        waste_score = 1 - waste_rate

        availability_score = availability

        utility = (
            self.weights["margin"] * margin_score

            + self.weights["waste"] * waste_score

            + self.weights["availability"]
            * availability_score
        )


        # ==========================================
        # RETURN SCENARIO RESULTS
        # ==========================================

        return {

            "discount_percentage": discount,

            "new_selling_price": round(
                discounted_price, 2
            ),

            "discounted_daily_demand":
                discounted_demand,


            # Hybrid price-response information

            "price_response":
                price_response,

            "prediction_method":
                price_response["selected_method"],

            "ml_available":
                price_response["ml_available"],

            "ml_estimated_uplift":
                price_response["ml_estimated_uplift"],

            "ml_experimental_demand":
                price_response["ml_experimental_demand"],

            "causal_effect_validated":
                False,

            "ml_operationally_approved":
                False,


            # Original simulation results

            "evaluation_days":
                horizon,

            "initial_inventory":
                initial_inventory,

            "expected_demand":
                total_demand,

            "expected_sales":
                total_sales,

            "expected_waste":
                total_waste,

            "expected_stockouts":
                total_stockouts,

            "closing_inventory":
                closing_inventory,

            "expected_revenue": round(
                total_revenue, 2
            ),

            "expected_waste_cost": round(
                waste_cost, 2
            ),

            "expected_net_contribution": round(
                net_contribution, 2
            ),

            "waste_rate": round(
                waste_rate * 100, 2
            ),

            "availability_rate": round(
                availability * 100, 2
            ),

            "utility_score": round(
                utility, 6
            )
        }


    # ==========================================
    # 3. RECOMMEND THE BEST DISCOUNT
    # ==========================================

    def recommend(self, risk_result):

        store_id = risk_result["store_id"]

        sku_id = risk_result["sku_id"]

        current_date = str(
            self.simulator.current_date.date()
        )

        if risk_result["date"] != current_date:

            raise ValueError(
                "Inventory risk date mismatch."
            )

        product = self.products[sku_id]


        # ==========================================
        # BASELINE: NO DISCOUNT
        # ==========================================

        baseline = self.evaluate_discount(
            risk_result,
            0
        )

        candidates = [baseline]


        # ==========================================
        # EVALUATE FEASIBLE DISCOUNTS
        # ==========================================

        # Only consider markdown when waste is
        # expected from near-expiry inventory.

        if (
            risk_result["near_expiry_quantity"] > 0

            and risk_result["near_expiry_waste"] > 0

            and baseline["expected_waste"] > 0
        ):

            for discount in self.discount_options:

                if discount == 0:
                    continue

                scenario = self.evaluate_discount(
                    risk_result,
                    discount
                )


                # Prevent selling below cost

                if (
                    scenario["new_selling_price"]

                    < float(product["cost_price"])
                ):

                    continue


                # Discount must reduce expected waste

                if (
                    scenario["expected_waste"]

                    >= baseline["expected_waste"]
                ):

                    continue

                candidates.append(scenario)


        # ==========================================
        # SELECT BEST DISCOUNT
        # ==========================================

        # Select highest weighted utility.
        # Prefer smaller discounts when scores tie.

        best = max(

            candidates,

            key=lambda item: (

                item["utility_score"],

                -item["discount_percentage"]
            )
        )


        # ==========================================
        # CALCULATE EXPECTED IMPACT
        # ==========================================

        waste_reduction = (

            baseline["expected_waste"]

            - best["expected_waste"]
        )

        profit_change = round(

            best["expected_net_contribution"]

            - baseline["expected_net_contribution"],

            2
        )

        extra_sales = (

            best["expected_sales"]

            - baseline["expected_sales"]
        )

        recommended_discount = (

            best["discount_percentage"]
        )


        # ==========================================
        # ACTION AND EXPLANATION
        # ==========================================

        if recommended_discount > 0:

            action = "Markdown"

            reason = (

                "Discount improves weighted utility "

                "and reduces expected waste."
            )

        else:

            action = "No Markdown"

            reason = (

                "No feasible discount improves "

                "the current baseline policy."
            )


        # ==========================================
        # FINAL RECOMMENDATION
        # ==========================================

        return {

            "agent":
                self.name,

            "date":
                current_date,

            "store_id":
                store_id,

            "sku_id":
                sku_id,

            "product_name":
                product["product_name"],

            "original_selling_price": float(
                product["selling_price"]
            ),

            "cost_price": float(
                product["cost_price"]
            ),

            "predicted_daily_demand":
                risk_result["predicted_daily_demand"],

            "current_inventory":
                risk_result["sellable_inventory"],

            "near_expiry_quantity":
                risk_result["near_expiry_quantity"],

            "recommended_discount":
                recommended_discount,

            "new_selling_price":
                best["new_selling_price"],

            "discount_duration_days": (
                1 if recommended_discount > 0 else 0
            ),


            # Expected waste reduction

            "baseline_expected_waste":
                baseline["expected_waste"],

            "expected_waste_after_markdown":
                best["expected_waste"],

            "expected_waste_reduction":
                waste_reduction,

            "expected_extra_sales":
                extra_sales,


            # Financial impact

            "baseline_net_contribution":
                baseline["expected_net_contribution"],

            "expected_net_contribution":
                best["expected_net_contribution"],

            "expected_profit_change":
                profit_change,


            # Utility comparison

            "baseline_utility":
                baseline["utility_score"],

            "recommended_utility":
                best["utility_score"],


            # Hybrid ML evidence

            "price_response":
                best["price_response"],

            "prediction_method":
                best["prediction_method"],

            "ml_available":
                best["ml_available"],

            "ml_estimated_uplift":
                best["ml_estimated_uplift"],

            "ml_experimental_demand":
                best["ml_experimental_demand"],

            "causal_effect_validated":
                False,

            "ml_operationally_approved":
                False,


            # Action details

            "recommended_action":
                action,

            "reason":
                reason,

            "requires_approval":
                recommended_discount > 0,

            "evaluated_options":
                candidates,

            "status":
                "success"
        }
