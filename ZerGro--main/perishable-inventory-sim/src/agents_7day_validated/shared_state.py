
import copy


class SharedAgentState:

    def __init__(self, simulator):

        self.simulator = simulator

        self.date = str(
            simulator.current_date.date()
        )

        self.inventory_snapshot = copy.deepcopy(
            simulator.inventory
        )

        self.demand_predictions = {}
        self.freshness_predictions = {}
        self.inventory_risks = {}

        self.replenishment_actions = {}
        self.markdown_actions = {}
        self.transfer_actions = []

        self.selected_actions = []
        self.decision_logs = []

        print("Shared Agent State initialized successfully.")


    # Validate prediction date and inventory position

    def validate(self, result, date_field):

        if result[date_field] != self.date:

            raise ValueError("Agent date mismatch.")

        key = (
            result["store_id"],
            result["sku_id"]
        )

        if key not in self.inventory_snapshot:

            raise ValueError("Invalid inventory position.")

        return key


    # Store demand prediction

    def add_demand(self, result):

        key = self.validate(
            result,
            "forecast_date"
        )

        self.demand_predictions[key] = (
            copy.deepcopy(result)
        )


    # Store freshness prediction

    def add_freshness(self, result):

        key = self.validate(result, "date")

        self.freshness_predictions[key] = (
            copy.deepcopy(result)
        )


    # Store inventory risk

    def add_inventory_risk(self, result):

        key = self.validate(result, "date")

        if key not in self.demand_predictions:

            raise ValueError("Demand prediction missing.")

        if key not in self.freshness_predictions:

            raise ValueError("Freshness prediction missing.")

        self.inventory_risks[key] = (
            copy.deepcopy(result)
        )


    # Store replenishment recommendation

    def add_replenishment(self, result):

        key = self.validate(result, "date")

        if key not in self.inventory_risks:

            raise ValueError("Inventory risk missing.")

        self.replenishment_actions[key] = (
            copy.deepcopy(result)
        )


    # Store markdown recommendation

    def add_markdown(self, result):

        key = self.validate(result, "date")

        if key not in self.inventory_risks:

            raise ValueError("Inventory risk missing.")

        self.markdown_actions[key] = (
            copy.deepcopy(result)
        )


    # Store transfer recommendation

    def add_transfer(self, result):

        if result["date"] != self.date:

            raise ValueError("Transfer date mismatch.")

        source_key = (
            result["source_store"],
            result["sku_id"]
        )

        destination_key = (
            result["destination_store"],
            result["sku_id"]
        )

        if source_key == destination_key:

            raise ValueError("Invalid transfer route.")

        if source_key not in self.inventory_risks:

            raise ValueError("Source risk missing.")

        if destination_key not in self.inventory_risks:

            raise ValueError("Destination risk missing.")

        if result["recommended_quantity"] <= 0:

            return

        # Prevent duplicate route entries

        self.transfer_actions = [
            action
            for action in self.transfer_actions
            if (
                action["source_store"],
                action["destination_store"],
                action["sku_id"]
            ) != (
                result["source_store"],
                result["destination_store"],
                result["sku_id"]
            )
        ]

        self.transfer_actions.append(
            copy.deepcopy(result)
        )


    # Get all information for one store-product pair

    def get_position(self, store_id, sku_id):

        key = (store_id, sku_id)

        if key not in self.inventory_snapshot:

            raise ValueError("Invalid inventory position.")

        outgoing = [
            action
            for action in self.transfer_actions
            if action["source_store"] == store_id
            and action["sku_id"] == sku_id
        ]

        incoming = [
            action
            for action in self.transfer_actions
            if action["destination_store"] == store_id
            and action["sku_id"] == sku_id
        ]

        return copy.deepcopy({
            "store_id": store_id,
            "sku_id": sku_id,
            "demand": self.demand_predictions.get(key),
            "freshness": self.freshness_predictions.get(key),
            "risk": self.inventory_risks.get(key),
            "replenishment":
                self.replenishment_actions.get(key),
            "markdown":
                self.markdown_actions.get(key),
            "outgoing_transfers": outgoing,
            "incoming_transfers": incoming
        })


    # Detect competing actions

    def detect_conflicts(self):

        conflicts = []

        for key, risk in self.inventory_risks.items():

            store_id, sku_id = key

            position = self.get_position(
                store_id,
                sku_id
            )

            markdown = position["markdown"]

            replenishment = position["replenishment"]

            outgoing = position["outgoing_transfers"]

            incoming = position["incoming_transfers"]

            outgoing_quantity = sum(
                action["recommended_quantity"]
                for action in outgoing
            )

            incoming_quantity = sum(
                action["recommended_quantity"]
                for action in incoming
            )

            # Conflict 1: Markdown versus transfer

            if (
                markdown
                and markdown["recommended_discount"] > 0
                and outgoing
            ):

                conflicts.append({
                    "type": "Markdown vs Transfer",
                    "store_id": store_id,
                    "sku_id": sku_id,
                    "description":
                        "Both actions target the same inventory."
                })

            # Conflict 2: Overlapping outgoing transfers

            if outgoing_quantity > risk["expected_waste"]:

                conflicts.append({
                    "type": "Transfer Rescue Overlap",
                    "store_id": store_id,
                    "sku_id": sku_id,
                    "proposed_quantity": outgoing_quantity,
                    "expected_waste": risk["expected_waste"]
                })

            # Conflict 3: Replenishment versus incoming transfer

            if (
                replenishment
                and replenishment["recommended_quantity"] > 0
                and incoming
            ):

                conflicts.append({
                    "type": "Replenishment vs Incoming Transfer",
                    "store_id": store_id,
                    "sku_id": sku_id,
                    "order_quantity":
                        replenishment["recommended_quantity"],
                    "incoming_transfer_quantity":
                        incoming_quantity
                })

            # Conflict 4: Excess incoming transfer

            if incoming_quantity > risk["expected_stockout"]:

                conflicts.append({
                    "type": "Incoming Transfer Overlap",
                    "store_id": store_id,
                    "sku_id": sku_id,
                    "proposed_quantity": incoming_quantity,
                    "expected_stockout":
                        risk["expected_stockout"]
                })

        # Conflict 5: Shared destination storage capacity

        for store in self.simulator.stores.itertuples():

            store_id = store.store_id

            current_stock = sum(
                batch["quantity"]
                for (s, sku), batches
                in self.inventory_snapshot.items()
                if s == store_id
                for batch in batches
            )

            pending_stock = sum(
                order["quantity"]
                for order in self.simulator.pending_orders
                if order["store_id"] == store_id
            )

            proposed_orders = sum(
                action["recommended_quantity"]
                for (s, sku), action
                in self.replenishment_actions.items()
                if s == store_id
            )

            proposed_incoming = sum(
                action["recommended_quantity"]
                for action in self.transfer_actions
                if action["destination_store"] == store_id
            )

            projected_stock = (
                current_stock
                + pending_stock
                + proposed_orders
                + proposed_incoming
            )

            if projected_stock > store.storage_capacity:

                conflicts.append({
                    "type": "Potential Storage Capacity Conflict",
                    "store_id": store_id,
                    "projected_stock": int(projected_stock),
                    "storage_capacity":
                        int(store.storage_capacity)
                })

        return conflicts


    # Network summary

    def summary(self):

        return {
            "date": self.date,
            "inventory_positions":
                len(self.inventory_snapshot),
            "demand_predictions":
                len(self.demand_predictions),
            "freshness_predictions":
                len(self.freshness_predictions),
            "inventory_risks":
                len(self.inventory_risks),
            "replenishment_candidates": sum(
                action["recommended_quantity"] > 0
                for action
                in self.replenishment_actions.values()
            ),
            "markdown_candidates": sum(
                action["recommended_discount"] > 0
                for action
                in self.markdown_actions.values()
            ),
            "transfer_candidates":
                len(self.transfer_actions),
            "detected_conflicts":
                len(self.detect_conflicts()),
            "selected_actions":
                len(self.selected_actions),
            "status": "success"
        }
