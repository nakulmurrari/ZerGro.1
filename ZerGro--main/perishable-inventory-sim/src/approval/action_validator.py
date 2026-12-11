
import copy
import math


class ActionValidator:

    def __init__(self, simulator, boss_agent):

        self.simulator = simulator
        self.boss = boss_agent

        print("Action Validator initialized successfully.")


    def validate(self, action):

        def fail(reason):
            return {
                "valid": False,
                "reason": reason
            }

        if not isinstance(action, dict):
            return fail("Invalid action format.")

        action_type = action.get("action_type")
        sku_id = action.get("sku_id")

        # 1. Validate action type

        if action_type not in [
            "Replenishment",
            "Markdown",
            "Transfer"
        ]:
            return fail("Unsupported action type.")

        # 2. Validate recommendation date

        current_date = str(
            self.simulator.current_date.date()
        )

        if action.get("date") != current_date:
            return fail("Recommendation date is stale.")

        # 3. Validate product

        if sku_id not in self.boss.products:
            return fail("Unknown product.")

        # 4. Block actions requiring inspection

        if action.get("requires_inspection"):
            return fail(
                "Physical inspection is required "
                "before execution."
            )

        # 5. Validate quantity-based actions

        if action_type in [
            "Replenishment",
            "Transfer"
        ]:

            quantity = action.get("quantity")

            if (
                isinstance(quantity, bool)
                or not isinstance(quantity, int)
                or quantity <= 0
            ):
                return fail(
                    "Quantity must be a positive integer."
                )

        # 6. Validate transfer

        if action_type == "Transfer":

            source = action.get("source_store")
            destination = action.get(
                "destination_store"
            )

            if source == destination:
                return fail(
                    "Source and destination cannot be same."
                )

            if (
                source not in self.boss.stores
                or destination not in self.boss.stores
            ):
                return fail("Invalid transfer store.")

            if quantity > self.boss.truck_capacity:
                return fail("Truck capacity exceeded.")

            eligible = sum(
                batch["quantity"]
                for batch in self.simulator.inventory[
                    (source, sku_id)
                ]
                if batch["remaining_life"] >= 2
            )

            if quantity > eligible:
                return fail(
                    "Insufficient eligible inventory."
                )

            capacity = self.boss.get_free_capacity(
                self.simulator,
                destination
            )

            if quantity > capacity:
                return fail(
                    "Destination storage capacity exceeded."
                )

        # 7. Validate replenishment and markdown store

        else:

            store_id = action.get("store_id")

            if store_id not in self.boss.stores:
                return fail("Invalid store.")

        # 8. Validate replenishment

        if action_type == "Replenishment":

            capacity = self.boss.get_free_capacity(
                self.simulator,
                store_id
            )

            if quantity > capacity:
                return fail(
                    "Storage capacity exceeded."
                )

        # 9. Validate markdown

        if action_type == "Markdown":

            discount = action.get("discount")

            if (
                isinstance(discount, bool)
                or not isinstance(discount, (int, float))
                or not math.isfinite(discount)
                or not 0 < discount <= 50
            ):
                return fail(
                    "Discount must be between 0 and 50 percent."
                )

            product = self.boss.products[sku_id]

            selling_price = float(
                product["selling_price"]
            )

            cost_price = float(
                product["cost_price"]
            )

            new_price = round(
                selling_price * (1 - discount / 100),
                2
            )

            if new_price < cost_price:
                return fail(
                    "Discounted price is below cost price."
                )

            inventory = self.simulator.get_inventory(
                store_id,
                sku_id
            )

            if inventory <= 0:
                return fail(
                    "No inventory available for markdown."
                )

        # 10. Check affected inventory positions

        positions = self.boss.affected_positions(action)

        for key in positions:

            if key not in self.simulator.inventory:
                return fail(
                    "Invalid inventory position."
                )

            if any(
                batch["quantity"] > 0
                and batch["remaining_life"] <= 0
                for batch in self.simulator.inventory[key]
            ):
                return fail(
                    "Expired inventory must be removed first."
                )

        # 11. Test action on copied inventory

        trial = copy.deepcopy(self.simulator)

        try:

            success = self.boss.apply_action(
                trial,
                copy.deepcopy(action)
            )

        except Exception as error:

            return fail(
                f"Action validation failed: {error}"
            )

        if not success:
            return fail(
                "Action failed simulator validation."
            )

        return {
            "valid": True,
            "reason": "Action passed feasibility checks."
        }


    def evaluate_impact(
        self,
        action,
        demand_predictions
    ):

        validation = self.validate(action)

        if not validation["valid"]:
            return validation

        if set(demand_predictions) != set(
            self.simulator.inventory
        ):
            return {
                "valid": False,
                "reason": "Incomplete demand predictions."
            }

        # Evaluate current inventory

        baseline = self.boss.evaluate_scenario(
            self.simulator,
            demand_predictions
        )

        # Apply action only on a copy

        trial = copy.deepcopy(self.simulator)

        success = self.boss.apply_action(
            trial,
            copy.deepcopy(action)
        )

        if not success:
            return {
                "valid": False,
                "reason": "Scenario execution failed."
            }

        # Evaluate proposed action

        proposed = self.boss.evaluate_scenario(
            trial,
            demand_predictions
        )

        # Protect source store from additional stockouts

        if action["action_type"] == "Transfer":

            source_key = (
                action["source_store"],
                action["sku_id"]
            )

            before = baseline[
                "position_stockouts"
            ].get(source_key, 0)

            after = proposed[
                "position_stockouts"
            ].get(source_key, 0)

            if after > before:
                return {
                    "valid": False,
                    "reason": (
                        "Transfer increases source "
                        "store stockouts."
                    )
                }

        scales = self.boss.get_normalization(
            demand_predictions
        )

        impact = self.boss.calculate_utility(
            baseline,
            proposed,
            scales
        )

        return {
            "valid": True,
            "reason": "Impact recalculated successfully.",
            "evaluation_days": self.boss.horizon,
            "baseline_metrics": self.boss.public_metrics(
                baseline
            ),
            "proposed_metrics": self.boss.public_metrics(
                proposed
            ),
            "expected_impact": impact
        }
