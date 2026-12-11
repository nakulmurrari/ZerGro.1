
import math


class InventoryRiskAgent:

    def __init__(self, simulator):

        self.name = "Inventory Risk Agent"
        self.simulator = simulator

        print("Inventory Risk Agent initialized successfully.")


    def analyze(self, demand_result, freshness_result):

        # Validate shared agent information

        for field in ["store_id", "sku_id"]:

            if demand_result[field] != freshness_result[field]:

                raise ValueError(
                    f"Agent {field} mismatch."
                )

        if (
            demand_result["forecast_date"]
            != freshness_result["date"]
        ):

            raise ValueError("Agent date mismatch.")


        # Read shared information

        store_id = demand_result["store_id"]
        sku_id = demand_result["sku_id"]

        predicted_demand = int(
            demand_result["predicted_demand"]
        )

        sellable_inventory = int(
            freshness_result["sellable_quantity"]
        )

        near_expiry = int(
            freshness_result["near_expiry_quantity"]
        )

        expired_quantity = int(
            freshness_result["expired_quantity"]
        )


        # Calculate stockout risk

        expected_stockout = max(
            0,
            predicted_demand - sellable_inventory
        )


        # Calculate inventory coverage

        if predicted_demand > 0:

            coverage_days = round(
                sellable_inventory / predicted_demand,
                2
            )

        else:

            coverage_days = None


        # Calculate excess inventory
        # Initial target: two days of demand

        target_inventory = predicted_demand * 2

        excess_inventory = max(
            0,
            sellable_inventory - target_inventory
        )


        # Estimate waste risk using FEFO
        # First Expired, First Out

        batches = sorted(
            freshness_result["batches"],
            key=lambda batch:
                batch["remaining_shelf_life"]
        )

        cumulative_sales = 0
        expected_waste = 0
        near_expiry_waste = 0

        batch_risks = []

        for batch in batches:

            quantity = int(batch["quantity"])

            remaining_life = int(
                batch["remaining_shelf_life"]
            )

            if remaining_life <= 0:
                continue

            demand_before_expiry = (
                predicted_demand * remaining_life
            )

            available_demand = max(
                0,
                demand_before_expiry
                - cumulative_sales
            )

            expected_sales = min(
                quantity,
                available_demand
            )

            batch_waste = max(
                0,
                quantity - expected_sales
            )

            cumulative_sales += expected_sales

            expected_waste += batch_waste

            if remaining_life <= 2:

                near_expiry_waste += batch_waste

            batch_risks.append({
                "batch_id": batch["batch_id"],
                "quantity": quantity,
                "remaining_shelf_life": remaining_life,
                "expected_sales": expected_sales,
                "expected_waste": batch_waste
            })


        # Identify risks

        risks = []

        if expired_quantity > 0:
            risks.append("Expired Inventory")

        if expected_stockout > 0:
            risks.append("Stockout Risk")

        if near_expiry_waste > 0:
            risks.append("Urgent Waste Risk")

        elif expected_waste > 0:
            risks.append("Future Waste Risk")

        if excess_inventory > 0:
            risks.append("Excess Inventory")

        if not risks:
            risks.append("Healthy Inventory")


        # Recommend candidate actions

        candidate_actions = []

        if expired_quantity > 0:

            candidate_actions.append(
                "Remove expired inventory"
            )

        if expected_stockout > 0:

            candidate_actions.extend([
                "Replenishment",
                "Incoming Transfer"
            ])

        if expected_waste > 0:

            candidate_actions.extend([
                "Markdown",
                "Outgoing Transfer"
            ])

        if not candidate_actions:

            candidate_actions.append("Monitor")


        # Return structured agent output

        return {
            "agent": self.name,
            "date": demand_result["forecast_date"],
            "store_id": store_id,
            "sku_id": sku_id,
            "product_name":
                freshness_result["product_name"],
            "predicted_daily_demand": predicted_demand,
            "sellable_inventory": sellable_inventory,
            "near_expiry_quantity": near_expiry,
            "expired_quantity": expired_quantity,
            "inventory_coverage_days": coverage_days,
            "target_inventory": target_inventory,
            "expected_stockout": expected_stockout,
            "excess_inventory": excess_inventory,
            "expected_waste": expected_waste,
            "near_expiry_waste": near_expiry_waste,
            "risk_types": risks,
            "candidate_actions": candidate_actions,
            "batch_risks": batch_risks,
            "status": "success"
        }
