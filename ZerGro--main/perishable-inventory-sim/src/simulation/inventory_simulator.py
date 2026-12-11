import pandas as pd
import numpy as np
from pathlib import Path
from uuid import uuid4
from scipy.stats import poisson
from src.config.settings import RANDOM_SEED


class InventorySimulator:

    def __init__(self):

        self.root = Path(__file__).resolve().parents[2]
        self.data_dir = self.root / "data" / "synthetic"

        # Load datasets
        self.products = pd.read_csv(
            self.data_dir / "product_master.csv"
        )

        self.stores = pd.read_csv(
            self.data_dir / "store_master.csv"
        )

        self.history = pd.read_csv(
            self.data_dir / "synthetic_perishables.csv"
        )

        self.batch_history = pd.read_csv(
            self.data_dir / "batch_inventory.csv"
        )
        self.product_lookup = self.products.set_index(
            "sku_id"
        ).to_dict("index")
        self.store_lookup = self.stores.set_index(
            "store_id"
        ).to_dict("index")

        # Identify last historical day
        self.last_date = self.history["date"].max()

        # Initialize inventory dictionary
        self.inventory = {}

        for store_id in self.stores["store_id"]:
            for sku_id in self.products["sku_id"]:
                self.inventory[(store_id, sku_id)] = []

        # Load last day's remaining inventory
        latest_batches = self.batch_history[
            self.batch_history["date"] == self.last_date
        ]

        for batch in latest_batches.itertuples(index=False):

            key = (batch.store_id, batch.sku_id)

            self.inventory[key].append({
                "batch_id": batch.batch_id,
                "quantity": int(batch.quantity),
                "remaining_life": int(
                    batch.remaining_shelf_life
                )
            })

        # Future simulation starting date
        self.current_date = (
            pd.Timestamp(self.last_date)
            + pd.Timedelta(days=1)
        )

        # Inventory action variables
        self.day = 0
        self.batch_counter = 0
        self.markdowns = {}
        self.action_logs = []
        self.pending_orders = []
        self.transport_cost = 0.0
        self.donated_units = 0

        # Simulation variables
        self.rng = np.random.default_rng(RANDOM_SEED)

        self.daily_records = []

        self.total_sales = 0
        self.total_demand = 0
        self.total_waste = 0
        self.total_stockouts = 0

        self.total_revenue = 0.0
        self.total_product_cost = 0.0
        self.total_waste_cost = 0.0
        self.total_received = 0

        self.initial_inventory = self.get_total_inventory()

    # --------------------------------------------------
    # GET PRODUCT INVENTORY
    # --------------------------------------------------

    def get_inventory(self, store_id, sku_id):

        batches = self.inventory[(store_id, sku_id)]

        return sum(
            batch["quantity"] for batch in batches
        )

    # --------------------------------------------------
    # GET NEAR-EXPIRY INVENTORY
    # --------------------------------------------------

    def get_near_expiry(self, store_id, sku_id):

        batches = self.inventory[(store_id, sku_id)]

        return sum(
            batch["quantity"]
            for batch in batches
            if batch["remaining_life"] <= 2
        )

    # --------------------------------------------------
    # GET TOTAL NETWORK INVENTORY
    # --------------------------------------------------

    def get_total_inventory(self):

        return sum(
            batch["quantity"]
            for batches in self.inventory.values()
            for batch in batches
        )

    # --------------------------------------------------
    # GET CURRENT INVENTORY STATE
    # --------------------------------------------------

    def get_current_state(self):

        records = []

        for (store_id, sku_id), batches in self.inventory.items():

            records.append({
                "store_id": store_id,
                "sku_id": sku_id,
                "total_inventory": self.get_inventory(
                    store_id, sku_id
                ),
                "near_expiry": self.get_near_expiry(
                    store_id, sku_id
                ),
                "number_of_batches": len(batches)
            })

        return pd.DataFrame(records)

    # --------------------------------------------------
    # REPLENISHMENT
    # --------------------------------------------------

    def replenish(self, store_id, sku_id, quantity):

        if quantity <= 0:
            raise ValueError("Quantity must be positive")

        if (store_id, sku_id) not in self.inventory:
            raise ValueError("Invalid store or SKU")

        store = self.stores.loc[
            self.stores["store_id"] == store_id
        ].iloc[0]

        lead_time = int(store["lead_time_days"])

        arrival_date = (
            self.current_date
            + pd.Timedelta(days=lead_time)
        )

        order = {
            "order_id": f"PO-{uuid4().hex}",
            "action_id": None,
            "original_quantity": int(quantity),
            "created_date": str(self.current_date.date()),
            "store_id": store_id,
            "sku_id": sku_id,
            "quantity": int(quantity),
            "arrival_date": arrival_date
        }

        self.pending_orders.append(order)

        self.action_logs.append({
            "date": str(self.current_date.date()),
            "action": "replenishment",
            "order_id": order["order_id"],
            "store_id": store_id,
            "sku_id": sku_id,
            "quantity": quantity,
            "arrival_date": str(arrival_date.date())
        })

        return order

    # --------------------------------------------------
    # MARKDOWN
    # --------------------------------------------------

    def markdown(self, store_id, sku_id, percentage):

        if (store_id, sku_id) not in self.inventory:
            raise ValueError("Invalid store or SKU")

        if not 0 <= percentage <= 50:
            raise ValueError(
                "Markdown must be between 0 and 50"
            )

        self.markdowns[(store_id, sku_id)] = percentage

        self.action_logs.append({
            "date": str(self.current_date.date()),
            "action": "markdown",
            "store_id": store_id,
            "sku_id": sku_id,
            "percentage": percentage
        })

        return percentage

    # --------------------------------------------------
    # INTER-STORE TRANSFER
    # --------------------------------------------------

    def transfer(
        self,
        source_store,
        destination_store,
        sku_id,
        quantity
    ):

        if source_store == destination_store:
            raise ValueError(
                "Source and destination must differ"
            )

        if quantity <= 0:
            raise ValueError("Quantity must be positive")

        source_key = (source_store, sku_id)
        destination_key = (destination_store, sku_id)

        if source_key not in self.inventory:
            raise ValueError("Invalid source")

        if destination_key not in self.inventory:
            raise ValueError("Invalid destination")

        source_batches = self.inventory[source_key]

        destination_batches = self.inventory[
            destination_key
        ]

        # Check eligible shelf life
        eligible_quantity = sum(
            batch["quantity"]
            for batch in source_batches
            if batch["remaining_life"] >= 2
        )

        # Check destination inventory
        destination_stock = sum(
            batch["quantity"]
            for (store, sku), batches
            in self.inventory.items()
            if store == destination_store
            for batch in batches
        )

        # Check destination capacity
        capacity = int(
            self.stores.loc[
                self.stores["store_id"] == destination_store,
                "storage_capacity"
            ].iloc[0]
        )

        free_capacity = max(
            0, capacity - destination_stock
        )

        remaining = min(
            quantity,
            eligible_quantity,
            free_capacity
        )

        transferred = 0

        # FEFO: First Expired, First Out
        source_batches.sort(
            key=lambda b: b["remaining_life"]
        )

        for batch in source_batches:

            if remaining <= 0:
                break

            if batch["remaining_life"] < 2:
                continue

            moved = min(
                batch["quantity"],
                remaining
            )

            if moved <= 0:
                continue

            batch["quantity"] -= moved

            self.batch_counter += 1

            destination_batches.append({
                "batch_id": f"T{self.batch_counter:06d}",
                "quantity": moved,
                "remaining_life": batch["remaining_life"]
            })

            remaining -= moved
            transferred += moved

        # Remove empty batches
        self.inventory[source_key] = [
            batch for batch in source_batches
            if batch["quantity"] > 0
        ]

        # Transport cost: Rs. 2 per unit
        cost = transferred * 2.0

        self.transport_cost += cost

        self.action_logs.append({
            "date": str(self.current_date.date()),
            "action": "transfer",
            "source_store": source_store,
            "destination_store": destination_store,
            "sku_id": sku_id,
            "quantity": transferred,
            "transport_cost": cost
        })

        return transferred

    # --------------------------------------------------
    # DONATION
    # --------------------------------------------------

    def donate(self, store_id, sku_id, quantity):

        if quantity <= 0:
            raise ValueError("Quantity must be positive")

        key = (store_id, sku_id)

        if key not in self.inventory:
            raise ValueError("Invalid store or SKU")

        batches = self.inventory[key]

        batches.sort(
            key=lambda b: b["remaining_life"]
        )

        remaining = quantity
        donated = 0

        for batch in batches:

            if remaining <= 0:
                break

            # Donate only eligible near-expiry stock
            if not 1 <= batch["remaining_life"] <= 2:
                continue

            removed = min(
                batch["quantity"],
                remaining
            )

            batch["quantity"] -= removed

            remaining -= removed
            donated += removed

        self.inventory[key] = [
            batch for batch in batches
            if batch["quantity"] > 0
        ]

        self.donated_units += donated

        self.action_logs.append({
            "date": str(self.current_date.date()),
            "action": "donation",
            "store_id": store_id,
            "sku_id": sku_id,
            "quantity": donated
        })

        return donated

    # --------------------------------------------------
    # PROCESS INCOMING REPLENISHMENT ORDERS
    # --------------------------------------------------

    def process_incoming_orders(self):

        remaining_orders = []
        total_received = 0

        for order in self.pending_orders:

            if order["arrival_date"] > self.current_date:

                remaining_orders.append(order)
                continue

            store_id = order["store_id"]
            sku_id = order["sku_id"]

            product = self.product_lookup[sku_id]
            capacity = int(
                self.store_lookup[store_id]["storage_capacity"]
            )

            current_stock = sum(
                batch["quantity"]
                for (store, sku), batches
                in self.inventory.items()
                if store == store_id
                for batch in batches
            )

            free_capacity = max(
                0, capacity - current_stock
            )

            received = min(
                order["quantity"],
                free_capacity
            )

            if received > 0:

                self.batch_counter += 1

                self.inventory[(store_id, sku_id)].append({
                    "batch_id": f"R{self.batch_counter:06d}",
                    "quantity": received,
                    "remaining_life": int(
                        product["shelf_life_days"]
                    )
                })

                total_received += received

                self.action_logs.append({
                    "date": str(self.current_date.date()),
                    "action": "order_received",
                    "order_id": order.get("order_id"),
                    "action_id": order.get("action_id"),
                    "store_id": store_id,
                    "sku_id": sku_id,
                    "quantity": received
                })

            # Postpone quantities exceeding capacity
            unreceived = order["quantity"] - received

            if unreceived > 0:

                remaining_orders.append({
                    **order,
                    "quantity": unreceived,
                    "arrival_date": (
                        self.current_date
                        + pd.Timedelta(days=1)
                    )
                })

        self.pending_orders = remaining_orders

        self.total_received += total_received

        return total_received

    # --------------------------------------------------
    # SHARED CUSTOMER DEMAND GENERATION
    # UPDATED FOR FAIR BASELINE VS AI COMPARISON
    # --------------------------------------------------

    def generate_demand(self, store_id, sku_id):

        product = self.product_lookup[sku_id]
        store = self.store_lookup[store_id]

        # Unique random seed for each day,
        # store and product
        store_number = int(store_id[1:])
        sku_number = int(sku_id[1:])

        seed = np.random.SeedSequence([
            RANDOM_SEED,
            self.day,
            store_number,
            sku_number
        ])

        rng = np.random.default_rng(seed)

        # Base customer demand
        base_demand = (
            product["base_daily_demand"]
            * store["demand_multiplier"]
        )

        # Weekend effect
        weekend = self.current_date.day_of_week >= 5

        weekend_factor = 1.15 if weekend else 1.0

        if store["store_type"] == "Commercial":

            weekend_factor = 0.8 if weekend else 1.15

        # Shared market fluctuation
        demand_shock = rng.choice(
            [0.4, 0.7, 1.0, 1.3, 1.6],
            p=[0.08, 0.12, 0.60, 0.12, 0.08]
        )

        # Shared random probability
        probability = rng.uniform(
            0.000001,
            0.999999
        )

        # Markdown demand effect
        discount = self.markdowns.get(
            (store_id, sku_id), 0
        )

        price_factor = 1 + 1.5 * discount / 100

        # Calculate expected demand
        expected_demand = (
            base_demand
            * weekend_factor
            * demand_shock
            * price_factor
        )

        # Generate demand using shared randomness
        demand = int(
            poisson.ppf(
                probability,
                max(1, expected_demand)
            )
        )

        return demand

    # --------------------------------------------------
    # DAILY INVENTORY SIMULATION
    # --------------------------------------------------

    def simulate_day(self):

        # Process scheduled replenishment arrivals
        received_today = self.process_incoming_orders()

        day_records = []

        for (store_id, sku_id), batches in self.inventory.items():

            product = self.product_lookup[sku_id]

            opening_inventory = sum(
                batch["quantity"]
                for batch in batches
            )

            # Generate customer demand
            demand = self.generate_demand(
                store_id, sku_id
            )

            # Calculate sales and stockouts
            sales = min(demand, opening_inventory)

            stockouts = demand - sales

            # FEFO: First Expired, First Out
            batches.sort(
                key=lambda b: b["remaining_life"]
            )

            remaining_sales = sales

            for batch in batches:

                if remaining_sales <= 0:
                    break

                sold = min(
                    batch["quantity"],
                    remaining_sales
                )

                batch["quantity"] -= sold

                remaining_sales -= sold

            # Get markdown percentage
            discount = self.markdowns.get(
                (store_id, sku_id), 0
            )

            selling_price = float(
                product["selling_price"]
            )

            cost_price = float(
                product["cost_price"]
            )

            # Calculate discounted selling price
            effective_price = selling_price * (
                1 - discount / 100
            )

            # Calculate revenue
            revenue = sales * effective_price

            product_cost = sales * cost_price

            # Reduce remaining shelf life
            waste = 0

            for batch in batches:

                batch["remaining_life"] -= 1

                if batch["remaining_life"] <= 0:

                    waste += batch["quantity"]

                    batch["quantity"] = 0

            # Remove expired and empty batches
            batches[:] = [
                batch for batch in batches
                if batch["quantity"] > 0
                and batch["remaining_life"] > 0
            ]

            # Calculate closing inventory
            closing_inventory = sum(
                batch["quantity"]
                for batch in batches
            )

            waste_cost = waste * cost_price

            net_contribution = (
                revenue
                - product_cost
                - waste_cost
            )

            # Validate inventory balance
            assert (
                opening_inventory
                - sales
                - waste
                == closing_inventory
            ), "Inventory balance mismatch"

            # Update cumulative metrics
            self.total_demand += demand
            self.total_sales += sales
            self.total_stockouts += stockouts
            self.total_waste += waste

            self.total_revenue += revenue
            self.total_product_cost += product_cost
            self.total_waste_cost += waste_cost

            # Save daily record
            record = {
                "date": str(self.current_date.date()),
                "store_id": store_id,
                "sku_id": sku_id,
                "opening_inventory": opening_inventory,
                "demand": demand,
                "sales": sales,
                "stockouts": stockouts,
                "markdown_percentage": discount,
                "waste": waste,
                "closing_inventory": closing_inventory,
                "revenue": round(revenue, 2),
                "net_contribution": round(
                    net_contribution, 2
                )
            }

            day_records.append(record)

            self.daily_records.append(record)

        # Calculate daily summary
        summary = {
            "date": str(self.current_date.date()),
            "received": received_today,
            "demand": sum(record["demand"] for record in day_records),
            "sales": sum(record["sales"] for record in day_records),
            "waste": sum(record["waste"] for record in day_records),
            "stockouts": sum(record["stockouts"] for record in day_records),
            "closing_inventory": self.get_total_inventory(),
            "revenue": round(
                sum(record["revenue"] for record in day_records),
                2
            )
        }

        # Markdown applies for one day only
        self.markdowns.clear()

        # Advance to the next day
        self.current_date += pd.Timedelta(days=1)

        self.day += 1

        return summary