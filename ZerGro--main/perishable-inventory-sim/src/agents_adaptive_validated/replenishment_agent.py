
import math
import pandas as pd

from pathlib import Path
from functools import lru_cache


ROOT = Path(__file__).resolve().parents[2]

ERROR_PATH = ROOT / "results" / "demand_predictions.csv"


@lru_cache(maxsize=1)
def load_forecast_errors():

    if not ERROR_PATH.exists():
        return pd.DataFrame()

    df = pd.read_csv(ERROR_PATH)

    df["date"] = pd.to_datetime(df["date"])

    df["forecast_error"] = (
        df["actual_demand"]
        - df["predicted_demand"]
    )

    return df


class ReplenishmentAgent:

    def __init__(self, simulator, safety_buffer=0.10):

        self.name = "Replenishment Agent"
        self.simulator = simulator
        self.safety_buffer = safety_buffer

        self.forecast_errors = load_forecast_errors()
        self.service_quantile = 0.80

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

        print("Adaptive Replenishment Agent initialized.")


    # 1. Calculate adaptive safety stock

    def calculate_safety_stock(
        self,
        store_id,
        sku_id,
        daily_demand,
        lead_time,
        shelf_life
    ):

        if daily_demand <= 0:
            return 0

        minimum_buffer = math.ceil(
            daily_demand * self.safety_buffer
        )

        if self.forecast_errors.empty:
            return minimum_buffer

        errors = self.forecast_errors

        # Prevent future data leakage

        errors = errors[
            errors["date"] < self.simulator.current_date
        ]

        product_errors = errors[
            errors["sku_id"] == sku_id
        ]["forecast_error"]

        local_errors = errors[
            (errors["store_id"] == store_id)
            & (errors["sku_id"] == sku_id)
        ]["forecast_error"]

        if len(product_errors) < 10:
            return minimum_buffer

        product_buffer = max(
            0,
            float(
                product_errors.quantile(
                    self.service_quantile
                )
            )
        )

        if len(local_errors) >= 10:

            local_buffer = max(
                0,
                float(
                    local_errors.quantile(
                        self.service_quantile
                    )
                )
            )

            uncertainty = (
                0.5 * local_buffer
                + 0.5 * product_buffer
            )

        else:

            uncertainty = product_buffer

        # Supplier lead-time adjustment

        lead_time_factor = math.sqrt(
            max(1, lead_time)
        )

        adaptive_buffer = math.ceil(
            uncertainty * lead_time_factor
        )

        # Shelf-life-based safety stock limits

        if shelf_life <= 3:
            maximum_ratio = 0.25

        elif shelf_life <= 5:
            maximum_ratio = 0.40

        else:
            maximum_ratio = 0.50

        maximum_buffer = math.ceil(
            daily_demand * maximum_ratio
        )

        safety_stock = min(
            max(minimum_buffer, adaptive_buffer),
            maximum_buffer
        )

        return int(safety_stock)


    # 2. Calculate pending order quantity

    def get_pending_quantity(self, store_id, sku_id):

        return sum(
            int(order["quantity"])
            for order in self.simulator.pending_orders
            if order["store_id"] == store_id
            and order["sku_id"] == sku_id
        )


    # 3. Calculate available storage capacity

    def get_free_capacity(self, store_id):

        capacity = int(
            self.stores[store_id]["storage_capacity"]
        )

        current_stock = sum(
            int(batch["quantity"])
            for (store, sku), batches
            in self.simulator.inventory.items()
            if store == store_id
            for batch in batches
        )

        pending_stock = sum(
            int(order["quantity"])
            for order in self.simulator.pending_orders
            if order["store_id"] == store_id
        )

        return max(
            0,
            capacity - current_stock - pending_stock
        )


    # 4. Project inventory until order arrival

    def project_inventory(
        self,
        store_id,
        sku_id,
        daily_demand,
        lead_time
    ):

        batches = [
            dict(batch)
            for batch in
            self.simulator.inventory[(store_id, sku_id)]
            if batch["remaining_life"] > 0
            and batch["quantity"] > 0
        ]

        shelf_life = int(
            self.products[sku_id]["shelf_life_days"]
        )

        current_date = self.simulator.current_date

        pending = [
            dict(order)
            for order in self.simulator.pending_orders
            if order["store_id"] == store_id
            and order["sku_id"] == sku_id
        ]

        projected_stockouts = 0
        projected_waste = 0

        for day in range(lead_time + 1):

            date = current_date + pd.Timedelta(days=day)

            # Receive existing scheduled orders

            remaining_orders = []

            for order in pending:

                if pd.Timestamp(order["arrival_date"]) <= date:

                    batches.append({
                        "quantity": int(order["quantity"]),
                        "remaining_life": shelf_life
                    })

                else:

                    remaining_orders.append(order)

            pending = remaining_orders

            # Stop before selling on arrival day

            if day == lead_time:
                break

            # Sell oldest batches first (FEFO)

            batches.sort(
                key=lambda b: b["remaining_life"]
            )

            remaining_demand = daily_demand

            for batch in batches:

                sold = min(
                    batch["quantity"],
                    remaining_demand
                )

                batch["quantity"] -= sold
                remaining_demand -= sold

            projected_stockouts += remaining_demand

            # Age inventory after selling

            for batch in batches:

                batch["remaining_life"] -= 1

                if batch["remaining_life"] <= 0:

                    projected_waste += batch["quantity"]
                    batch["quantity"] = 0

            batches = [
                batch for batch in batches
                if batch["quantity"] > 0
                and batch["remaining_life"] > 0
            ]

        projected_inventory = sum(
            batch["quantity"]
            for batch in batches
        )

        return {
            "inventory_at_arrival": projected_inventory,
            "stockouts_before_arrival": projected_stockouts,
            "waste_before_arrival": projected_waste
        }


    # 5. Generate replenishment recommendation

    def recommend(self, risk_result):

        store_id = risk_result["store_id"]
        sku_id = risk_result["sku_id"]

        current_date = self.simulator.current_date

        if risk_result["date"] != str(current_date.date()):

            raise ValueError("Inventory risk date mismatch.")

        product = self.products[sku_id]
        store = self.stores[store_id]

        daily_demand = int(
            risk_result["predicted_daily_demand"]
        )

        if daily_demand < 0:
            raise ValueError("Demand cannot be negative.")

        lead_time = int(store["lead_time_days"])

        shelf_life = int(product["shelf_life_days"])

        cost_price = float(product["cost_price"])

        arrival_date = (
            current_date
            + pd.Timedelta(days=lead_time)
        )

        pending_quantity = self.get_pending_quantity(
            store_id,
            sku_id
        )

        projection = self.project_inventory(
            store_id,
            sku_id,
            daily_demand,
            lead_time
        )

        projected_inventory = projection[
            "inventory_at_arrival"
        ]

        # One-day review period

        review_days = 1

        # Original fixed safety stock for comparison

        fixed_safety_stock = math.ceil(
            daily_demand * self.safety_buffer
        )

        # Updated adaptive safety stock

        safety_stock = self.calculate_safety_stock(
            store_id,
            sku_id,
            daily_demand,
            lead_time,
            shelf_life
        )

        target_at_arrival = (
            daily_demand * review_days
            + safety_stock
        )

        required_quantity = max(
            0,
            target_at_arrival - projected_inventory
        )

        # Avoid unnecessary overlapping orders

        later_pending = sum(
            int(order["quantity"])
            for order in self.simulator.pending_orders
            if order["store_id"] == store_id
            and order["sku_id"] == sku_id
            and pd.Timestamp(order["arrival_date"]) > arrival_date
        )

        # Maximum quantity likely to sell before expiry

        shelf_life_limit = max(
            0,
            daily_demand * shelf_life
            - projected_inventory
            - later_pending
        )

        free_capacity = self.get_free_capacity(
            store_id
        )

        recommended_quantity = min(
            required_quantity,
            shelf_life_limit,
            free_capacity
        )

        recommended_quantity = int(
            max(0, recommended_quantity)
        )

        estimated_cost = round(
            recommended_quantity * cost_price,
            2
        )

        reasons = []

        if safety_stock > fixed_safety_stock:

            reasons.append(
                "Additional safety stock based on historical forecast errors"
            )

        if projection["stockouts_before_arrival"] > 0:

            reasons.append(
                "Stockout risk before supplier delivery"
            )

        if required_quantity > free_capacity:

            reasons.append(
                "Order limited by storage capacity"
            )

        if required_quantity > shelf_life_limit:

            reasons.append(
                "Order limited by product shelf life"
            )

        if pending_quantity > 0:

            reasons.append(
                "Existing pending orders considered"
            )

        if recommended_quantity > 0:

            action = "Replenishment"

            reasons.append(
                "Additional inventory required at arrival"
            )

        else:

            action = "No Order"

            reasons.append(
                "No additional feasible order required"
            )

        return {
            "agent": self.name,
            "date": str(current_date.date()),
            "store_id": store_id,
            "sku_id": sku_id,
            "product_name": product["product_name"],
            "predicted_daily_demand": daily_demand,
            "current_inventory":
                risk_result["sellable_inventory"],
            "lead_time_days": lead_time,
            "arrival_date": str(arrival_date.date()),
            "pending_quantity": pending_quantity,
            "projected_inventory_at_arrival":
                projected_inventory,
            "stockouts_before_arrival":
                projection["stockouts_before_arrival"],
            "waste_before_arrival":
                projection["waste_before_arrival"],
            "safety_stock": safety_stock,
            "fixed_safety_stock": fixed_safety_stock,
            "additional_safety_stock":
                safety_stock - fixed_safety_stock,
            "service_quantile": self.service_quantile,
            "target_at_arrival": target_at_arrival,
            "required_quantity": required_quantity,
            "available_storage_capacity": free_capacity,
            "shelf_life_limit": shelf_life_limit,
            "recommended_quantity": recommended_quantity,
            "estimated_purchase_cost": estimated_cost,
            "recommended_action": action,
            "reasons": reasons,
            "requires_approval": recommended_quantity > 0,
            "status": "success"
        }
