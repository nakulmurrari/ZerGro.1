
import copy

from src.config.settings import WEIGHTS


class TransferAgent:

    def __init__(self, simulator, truck_capacity=50):

        self.name = "Transfer Agent"
        self.simulator = simulator

        self.truck_capacity = truck_capacity
        self.transport_cost_per_unit = 2.0
        self.minimum_shelf_life = 2

        self.weights = WEIGHTS.copy()

        self.products = (
            simulator.products
            .set_index("sku_id")
            .to_dict("index")
        )

        self.stores = (
            simulator.stores
            .set_index("store_id")
            .to_dict("index")
        )

        print("Transfer Agent initialized successfully.")


    # 1. Calculate destination storage capacity

    def get_free_capacity(self, store_id):

        capacity = int(
            self.stores[store_id]["storage_capacity"]
        )

        current_stock = sum(
            batch["quantity"]
            for (store, sku), batches
            in self.simulator.inventory.items()
            if store == store_id
            for batch in batches
        )

        pending_stock = sum(
            order["quantity"]
            for order in self.simulator.pending_orders
            if order["store_id"] == store_id
        )

        return max(
            0,
            capacity - current_stock - pending_stock
        )


    # 2. Get eligible transfer inventory

    def get_eligible_quantity(self, store_id, sku_id):

        return sum(
            batch["quantity"]
            for batch in
            self.simulator.inventory[(store_id, sku_id)]
            if batch["remaining_life"]
            >= self.minimum_shelf_life
        )


    # 3. Evaluate future inventory outcomes

    def simulate_batches(
        self,
        batches,
        daily_demand,
        horizon,
        selling_price,
        cost_price
    ):

        batches = copy.deepcopy(batches)

        total_sales = 0
        total_waste = 0
        total_stockouts = 0

        for day in range(horizon):

            remaining_demand = daily_demand

            batches.sort(
                key=lambda b: b["remaining_life"]
            )

            # FEFO selling

            for batch in batches:

                if batch["remaining_life"] <= 0:
                    continue

                sold = min(
                    batch["quantity"],
                    remaining_demand
                )

                batch["quantity"] -= sold
                remaining_demand -= sold
                total_sales += sold

                if remaining_demand == 0:
                    break

            total_stockouts += remaining_demand

            # Age inventory

            for batch in batches:

                batch["remaining_life"] -= 1

                if batch["remaining_life"] <= 0:

                    total_waste += batch["quantity"]
                    batch["quantity"] = 0

            batches = [
                batch for batch in batches
                if batch["quantity"] > 0
                and batch["remaining_life"] > 0
            ]

        revenue = total_sales * selling_price

        product_cost = total_sales * cost_price

        waste_cost = total_waste * cost_price

        net_contribution = (
            revenue - product_cost - waste_cost
        )

        return {
            "sales": total_sales,
            "waste": total_waste,
            "stockouts": total_stockouts,
            "revenue": round(revenue, 2),
            "net_contribution": round(
                net_contribution, 2
            ),
            "closing_inventory": sum(
                batch["quantity"]
                for batch in batches
            )
        }


    # 4. Evaluate a candidate transfer

    def evaluate_transfer(
        self,
        source_risk,
        destination_risk,
        quantity
    ):

        source_store = source_risk["store_id"]

        destination_store = destination_risk["store_id"]

        sku_id = source_risk["sku_id"]

        if source_store == destination_store:

            raise ValueError(
                "Source and destination must differ."
            )

        if sku_id != destination_risk["sku_id"]:

            raise ValueError("Product mismatch.")

        current_date = str(
            self.simulator.current_date.date()
        )

        if (
            source_risk["date"] != current_date
            or destination_risk["date"] != current_date
        ):

            raise ValueError("Inventory risk date mismatch.")

        if quantity < 0 or int(quantity) != quantity:

            raise ValueError("Invalid transfer quantity.")

        product = self.products[sku_id]

        selling_price = float(
            product["selling_price"]
        )

        cost_price = float(
            product["cost_price"]
        )

        source_demand = int(
            source_risk["predicted_daily_demand"]
        )

        destination_demand = int(
            destination_risk["predicted_daily_demand"]
        )

        source_batches = copy.deepcopy([
            batch for batch in
            self.simulator.inventory[(source_store, sku_id)]
            if batch["quantity"] > 0
            and batch["remaining_life"] > 0
        ])

        destination_batches = copy.deepcopy([
            batch for batch in
            self.simulator.inventory[
                (destination_store, sku_id)
            ]
            if batch["quantity"] > 0
            and batch["remaining_life"] > 0
        ])

        initial_inventory = sum(
            batch["quantity"]
            for batch in
            source_batches + destination_batches
        )

        horizon = max(
            [
                batch["remaining_life"]
                for batch in
                source_batches + destination_batches
            ],
            default=1
        )

        # Evaluate without transfer

        source_before = self.simulate_batches(
            source_batches,
            source_demand,
            horizon,
            selling_price,
            cost_price
        )

        destination_before = self.simulate_batches(
            destination_batches,
            destination_demand,
            horizon,
            selling_price,
            cost_price
        )

        eligible_quantity = self.get_eligible_quantity(
            source_store,
            sku_id
        )

        free_capacity = self.get_free_capacity(
            destination_store
        )

        remaining = min(
            int(quantity),
            eligible_quantity,
            free_capacity,
            self.truck_capacity
        )

        transferred = 0

        transferred_batches = []

        # Match simulator's FEFO transfer logic

        source_batches.sort(
            key=lambda b: b["remaining_life"]
        )

        for batch in source_batches:

            if remaining <= 0:
                break

            if (
                batch["remaining_life"]
                < self.minimum_shelf_life
            ):
                continue

            moved = min(
                batch["quantity"],
                remaining
            )

            if moved <= 0:
                continue

            batch["quantity"] -= moved

            destination_batches.append({
                "batch_id": batch["batch_id"],
                "quantity": moved,
                "remaining_life":
                    batch["remaining_life"]
            })

            transferred_batches.append({
                "batch_id": batch["batch_id"],
                "quantity": moved,
                "remaining_shelf_life":
                    batch["remaining_life"]
            })

            remaining -= moved
            transferred += moved

        # Evaluate after transfer

        source_after = self.simulate_batches(
            source_batches,
            source_demand,
            horizon,
            selling_price,
            cost_price
        )

        destination_after = self.simulate_batches(
            destination_batches,
            destination_demand,
            horizon,
            selling_price,
            cost_price
        )

        transport_cost = (
            transferred * self.transport_cost_per_unit
        )

        waste_before = (
            source_before["waste"]
            + destination_before["waste"]
        )

        waste_after = (
            source_after["waste"]
            + destination_after["waste"]
        )

        stockouts_before = (
            source_before["stockouts"]
            + destination_before["stockouts"]
        )

        stockouts_after = (
            source_after["stockouts"]
            + destination_after["stockouts"]
        )

        profit_before = (
            source_before["net_contribution"]
            + destination_before["net_contribution"]
        )

        profit_after = (
            source_after["net_contribution"]
            + destination_after["net_contribution"]
            - transport_cost
        )

        sales_after = (
            source_after["sales"]
            + destination_after["sales"]
        )

        closing_inventory = (
            source_after["closing_inventory"]
            + destination_after["closing_inventory"]
        )

        # Validate inventory conservation

        assert initial_inventory == (
            sales_after
            + waste_after
            + closing_inventory
        )

        waste_reduction = waste_before - waste_after

        stockout_reduction = (
            stockouts_before - stockouts_after
        )

        profit_change = profit_after - profit_before

        financial_scale = max(
            1,
            initial_inventory * selling_price
        )

        total_demand = max(
            1,
            (source_demand + destination_demand)
            * horizon
        )

        margin_score = (
            profit_change / financial_scale
        )

        waste_score = (
            waste_reduction / max(1, initial_inventory)
        )

        availability_score = (
            stockout_reduction / total_demand
        )

        utility_gain = (
            self.weights["margin"] * margin_score
            + self.weights["waste"] * waste_score
            + self.weights["availability"]
            * availability_score
        )

        return {
            "requested_quantity": quantity,
            "transfer_quantity": transferred,
            "evaluation_days": horizon,
            "transport_cost": round(
                transport_cost, 2
            ),
            "waste_before": waste_before,
            "waste_after": waste_after,
            "expected_waste_reduction":
                waste_reduction,
            "stockouts_before": stockouts_before,
            "stockouts_after": stockouts_after,
            "expected_stockout_reduction":
                stockout_reduction,
            "source_stockouts_before":
                source_before["stockouts"],
            "source_stockouts_after":
                source_after["stockouts"],
            "destination_stockouts_before":
                destination_before["stockouts"],
            "destination_stockouts_after":
                destination_after["stockouts"],
            "profit_before": round(
                profit_before, 2
            ),
            "profit_after": round(
                profit_after, 2
            ),
            "expected_profit_change": round(
                profit_change, 2
            ),
            "utility_gain": round(
                utility_gain, 6
            ),
            "transferred_batches":
                transferred_batches
        }


    # 5. Recommend the best transfer quantity

    def recommend(
        self,
        source_risk,
        destination_risk
    ):

        source_store = source_risk["store_id"]

        destination_store = destination_risk["store_id"]

        sku_id = source_risk["sku_id"]

        baseline = self.evaluate_transfer(
            source_risk,
            destination_risk,
            0
        )

        eligible_quantity = self.get_eligible_quantity(
            source_store,
            sku_id
        )

        free_capacity = self.get_free_capacity(
            destination_store
        )

        max_quantity = min(
            eligible_quantity,
            free_capacity,
            self.truck_capacity,
            source_risk["expected_waste"],
            destination_risk["expected_stockout"]
        )

        candidates = [baseline]

        # Evaluate every feasible integer quantity

        for quantity in range(
            1, int(max_quantity) + 1
        ):

            scenario = self.evaluate_transfer(
                source_risk,
                destination_risk,
                quantity
            )

            # Protect source customer demand

            if (
                scenario["source_stockouts_after"]
                > scenario["source_stockouts_before"]
            ):
                continue

            # Transfer must reduce waste

            if (
                scenario["expected_waste_reduction"]
                <= 0
            ):
                continue

            # Transfer must reduce network stockouts

            if (
                scenario["expected_stockout_reduction"]
                <= 0
            ):
                continue

            # Transfer must improve utility

            if scenario["utility_gain"] <= 0:
                continue

            candidates.append(scenario)

        best = max(
            candidates,
            key=lambda item: (
                item["utility_gain"],
                -item["transfer_quantity"]
            )
        )

        quantity = best["transfer_quantity"]

        return {
            "agent": self.name,
            "date": str(
                self.simulator.current_date.date()
            ),
            "source_store": source_store,
            "destination_store": destination_store,
            "sku_id": sku_id,
            "product_name":
                self.products[sku_id]["product_name"],
            "source_inventory":
                source_risk["sellable_inventory"],
            "source_expected_waste":
                source_risk["expected_waste"],
            "destination_inventory":
                destination_risk["sellable_inventory"],
            "destination_expected_stockout":
                destination_risk["expected_stockout"],
            "eligible_quantity": eligible_quantity,
            "available_destination_capacity":
                free_capacity,
            "truck_capacity": self.truck_capacity,
            "recommended_quantity": quantity,
            "transport_cost": best["transport_cost"],
            "expected_waste_reduction":
                best["expected_waste_reduction"],
            "expected_stockout_reduction":
                best["expected_stockout_reduction"],
            "expected_profit_change":
                best["expected_profit_change"],
            "utility_gain": best["utility_gain"],
            "transferred_batches":
                best["transferred_batches"],
            "recommended_action": (
                "Transfer" if quantity > 0
                else "No Transfer"
            ),
            "reason": (
                "Transfer reduces waste and stockouts "
                "without increasing source shortages."
                if quantity > 0
                else "No feasible beneficial transfer."
            ),
            "requires_approval": quantity > 0,
            "evaluated_options": candidates,
            "status": "success"
        }


    # 6. Analyze the entire store network

    def recommend_network(self, risk_results):

        recommendations = []

        for source in risk_results:

            if source["expected_waste"] <= 0:
                continue

            for destination in risk_results:

                if (
                    source["store_id"]
                    == destination["store_id"]
                ):
                    continue

                if (
                    source["sku_id"]
                    != destination["sku_id"]
                ):
                    continue

                if destination["expected_stockout"] <= 0:
                    continue

                result = self.recommend(
                    source,
                    destination
                )

                if result["recommended_quantity"] > 0:

                    recommendations.append(result)

        recommendations.sort(
            key=lambda item: item["utility_gain"],
            reverse=True
        )

        return recommendations
