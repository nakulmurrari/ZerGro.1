import copy
import math
from time import perf_counter

from src.config.settings import WEIGHTS
from src.agents.replenishment_agent import ReplenishmentAgent


class BossAgent:

    def __init__(self, simulator, horizon=3):

        self.name = "Boss Agent"
        self.simulator = simulator
        self.horizon = horizon
        self.weights = WEIGHTS.copy()

        self.truck_capacity = 50
        self.price_sensitivity = 1.5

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

        print("Boss Agent initialized successfully.")


    def clone_simulator(self, simulator, *, evaluation=False):
        """Share read-only master/history tables; isolate mutable simulation state.

        The simulator reads these tables during actions and daily simulation.
        Evaluation only needs newly generated records and action logs.
        """
        memo = {}
        for name in ("products", "stores", "history", "batch_history"):
            table = getattr(simulator, name, None)
            if table is not None:
                memo[id(table)] = table
        if evaluation:
            for name in ("daily_records", "action_logs"):
                records = getattr(simulator, name, None)
                if isinstance(records, list):
                    memo[id(records)] = []
        return copy.deepcopy(simulator, memo)


    # Calculate available storage capacity

    def get_free_capacity(self, simulator, store_id):

        capacity = int(
            self.stores[store_id]["storage_capacity"]
        )

        current_stock = sum(
            batch["quantity"]
            for (store, sku), batches
            in simulator.inventory.items()
            if store == store_id
            for batch in batches
        )

        pending_stock = sum(
            order["quantity"]
            for order in simulator.pending_orders
            if order["store_id"] == store_id
        )

        return max(
            0,
            capacity - current_stock - pending_stock
        )


    # Identify inventory positions affected by an action

    def affected_positions(self, action):

        sku_id = action["sku_id"]

        if action["action_type"] == "Transfer":

            return {
                (action["source_store"], sku_id),
                (action["destination_store"], sku_id)
            }

        return {
            (action["store_id"], sku_id)
        }


    # Apply an action to a copied simulator

    def apply_action(self, simulator, action):

        action_type = action["action_type"]
        sku_id = action["sku_id"]

        if action_type == "Transfer":

            source = action["source_store"]
            destination = action["destination_store"]
            quantity = int(action["quantity"])

            if quantity <= 0:
                return False

            if quantity > self.truck_capacity:
                return False

            if quantity > self.get_free_capacity(
                simulator, destination
            ):
                return False

            eligible = sum(
                batch["quantity"]
                for batch in
                simulator.inventory[(source, sku_id)]
                if batch["remaining_life"] >= 2
            )

            if quantity > eligible:
                return False

            before = simulator.get_inventory(
                destination, sku_id
            )

            simulator.transfer(
                source,
                destination,
                sku_id,
                quantity
            )

            after = simulator.get_inventory(
                destination, sku_id
            )

            return after - before == quantity


        elif action_type == "Markdown":

            store_id = action["store_id"]
            discount = action["discount"]

            if not 0 < discount <= 50:
                return False

            product = self.products[sku_id]
            new_price = float(product["selling_price"]) * (1 - discount / 100)
            if not math.isfinite(new_price) or round(new_price, 2) < float(product["cost_price"]):
                return False

            if simulator.get_inventory(
                store_id, sku_id
            ) <= 0:
                return False

            simulator.markdown(
                store_id,
                sku_id,
                discount
            )

            return True


        elif action_type == "Replenishment":

            store_id = action["store_id"]
            quantity = int(action["quantity"])

            if quantity <= 0:
                return False

            if quantity > self.get_free_capacity(
                simulator, store_id
            ):
                return False

            simulator.replenish(
                store_id,
                sku_id,
                quantity
            )

            return True

        return False


    # Evaluate a scenario using predicted demand

    def evaluate_scenario(
        self,
        simulator,
        demand_predictions,
        *,
        clone=True
    ):

        if clone:
            trial = self.clone_simulator(simulator, evaluation=True)
        else:
            trial = simulator
            trial.daily_records = []
            trial.action_logs = []

        initial_inventory = (
            trial.get_total_inventory()
        )

        initial_received = trial.total_received

        # Override random demand only inside the copy

        def forecast_demand(store_id, sku_id):

            key = (store_id, sku_id)

            base_demand = demand_predictions[key]

            discount = trial.markdowns.get(
                key, 0
            )

            adjusted_demand = base_demand * (
                1 + self.price_sensitivity
                * discount / 100
            )

            return max(
                0,
                int(round(adjusted_demand))
            )

        trial.generate_demand = forecast_demand

        urgent_dates = {str((trial.current_date + __import__("datetime").timedelta(days=i)).date())
                        for i in range(min(2, self.horizon))}
        record_start = len(trial.daily_records)

        for _ in range(self.horizon):

            trial.simulate_day()

        records = trial.daily_records[
            record_start:
        ]

        total_sales = sum(
            record["sales"]
            for record in records
        )

        total_waste = sum(
            record["waste"]
            for record in records
        )

        total_stockouts = sum(
            record["stockouts"]
            for record in records
        )

        total_demand = sum(
            record["demand"]
            for record in records
        )

        total_revenue = sum(
            record["revenue"]
            for record in records
        )

        net_contribution = sum(
            record["net_contribution"]
            for record in records
        )

        transport_cost = (
            trial.transport_cost
            - self.simulator.transport_cost
        )

        net_contribution -= transport_cost

        received = (
            trial.total_received
            - initial_received
        )

        closing_inventory = (
            trial.get_total_inventory()
        )

        assert (
            initial_inventory + received
            == total_sales
            + total_waste
            + closing_inventory
        ), "Scenario inventory balance mismatch"

        assert (
            total_demand
            == total_sales + total_stockouts
        ), "Scenario demand balance mismatch"

        base_stockouts = sum(
            max(0, demand_predictions[(r["store_id"], r["sku_id"])] - r["sales"])
            for r in records
        )
        urgent_waste = sum(r["waste"] for r in records
                           if str(r["date"])[:10] in urgent_dates)
        position_stockouts = {}

        for record in records:

            key = (
                record["store_id"],
                record["sku_id"]
            )

            position_stockouts[key] = (
                position_stockouts.get(key, 0)
                + record["stockouts"]
            )

        return {
            "sales": int(total_sales),
            "waste": int(total_waste),
            "stockouts": int(total_stockouts),
            "base_stockouts": int(base_stockouts),
            "urgent_waste": int(urgent_waste),
            "demand": int(total_demand),
            "received": int(received),
            "revenue": round(total_revenue, 2),
            "net_contribution": round(
                net_contribution, 2
            ),
            "transport_cost": round(
                transport_cost, 2
            ),
            "closing_inventory": int(
                closing_inventory
            ),
            "position_stockouts":
                position_stockouts
        }


    # Use fixed normalization for every candidate

    def get_normalization(self, demand_predictions):

        demand_scale = max(
            1,
            sum(demand_predictions.values())
            * self.horizon
        )

        financial_scale = max(
            1,
            sum(
                quantity
                * float(
                    self.products[sku_id]["selling_price"]
                )
                * self.horizon
                for (store_id, sku_id), quantity
                in demand_predictions.items()
            )
        )

        waste_scale = max(
            1,
            self.simulator.get_total_inventory()
            + demand_scale
        )

        return {
            "financial": financial_scale,
            "waste": waste_scale,
            "demand": demand_scale
        }


    # Calculate improvement over another scenario

    def calculate_utility(
        self,
        before,
        after,
        scales
    ):

        profit_change = (
            after["net_contribution"]
            - before["net_contribution"]
        )

        waste_reduction = (
            before["waste"] - after["waste"]
        )

        stockout_reduction = (
            before["base_stockouts"]
            - after["base_stockouts"]
        )

        margin_score = (
            profit_change / scales["financial"]
        )

        waste_score = (
            waste_reduction / scales["waste"]
        )

        availability_score = (
            stockout_reduction / scales["demand"]
        )

        utility = (
            self.weights["margin"] * margin_score
            + self.weights["waste"] * waste_score
            + self.weights["availability"]
            * availability_score
        )

        return {
            "expected_profit_change": round(
                profit_change, 2
            ),
            "expected_waste_reduction":
                waste_reduction,
            "expected_stockout_reduction":
                stockout_reduction,
            "utility_gain": round(utility, 8)
        }


    # Generate currently feasible candidates

    def generate_candidates(
        self,
        state,
        working_simulator,
        occupied_positions
    ):

        candidates = []

        # Transfer alternatives

        for result in state.transfer_actions:

            source = result["source_store"]
            destination = result["destination_store"]
            sku_id = result["sku_id"]

            if {(source, sku_id), (destination, sku_id)} & occupied_positions:
                continue

            maximum = min(
                result["recommended_quantity"],
                self.truck_capacity,
                self.get_free_capacity(
                    working_simulator,
                    destination
                )
            )

            # Test full and smaller transfer quantities

            quantities = sorted({
                maximum,
                max(1, maximum // 2),
                1
            }, reverse=True)

            for quantity in quantities:

                if quantity <= 0:
                    continue

                if quantity > maximum:
                    continue

                candidates.append({
                    "action_type": "Transfer",
                    "source_store": source,
                    "destination_store": destination,
                    "sku_id": sku_id,
                    "product_name":
                        result["product_name"],
                    "quantity": int(quantity)
                })


        # Markdown alternatives

        for key, result in state.markdown_actions.items():

            if (result["store_id"], result["sku_id"]) in occupied_positions:
                continue

            discounts = set()
            if result["recommended_discount"] > 0:
                discounts.add(int(result["recommended_discount"]))

            for option in result.get(
                "evaluated_options", []
            ):

                discount = int(
                    option["discount_percentage"]
                )

                if discount > 0:
                    discounts.add(discount)

            for discount in sorted(discounts):

                candidates.append({
                    "action_type": "Markdown",
                    "store_id": result["store_id"],
                    "sku_id": result["sku_id"],
                    "product_name":
                        result["product_name"],
                    "discount": discount,
                    "duration_days": 1
                })


        # Recalculate replenishment using working inventory

        replenishment_agent = ReplenishmentAgent(
            working_simulator
        )

        for key, original_risk in state.inventory_risks.items():

            if key in occupied_positions:
                continue

            risk = copy.deepcopy(original_risk)

            risk["sellable_inventory"] = sum(
                batch["quantity"]
                for batch in working_simulator.inventory[key]
                if batch["remaining_life"] > 0
            )

            result = replenishment_agent.recommend(
                risk
            )

            maximum = int(
                result["recommended_quantity"]
            )

            if maximum <= 0:
                continue

            quantities = sorted({
                maximum,
                max(1, maximum // 2)
            }, reverse=True)

            for quantity in quantities:

                candidates.append({
                    "action_type": "Replenishment",
                    "store_id": result["store_id"],
                    "sku_id": result["sku_id"],
                    "product_name":
                        result["product_name"],
                    "quantity": quantity,
                    "arrival_date":
                        result["arrival_date"],
                    "estimated_purchase_cost": round(
                        quantity * float(
                            self.products[
                                result["sku_id"]
                            ]["cost_price"]
                        ),
                        2
                    )
                })


        # Enforce one action per store-product position

        return [
            action
            for action in candidates
            if not (
                self.affected_positions(action)
                & occupied_positions
            )
        ]


    # Remove internal tuple keys for JSON compatibility

    def public_metrics(self, metrics):

        return {
            key: value
            for key, value in metrics.items()
            if key != "position_stockouts"
        }


    # Collect advisory evidence without changing inventory or expiry.
    def collect_inspection_alerts(self, state):
        alerts = []
        for (store_id, sku_id), result in state.freshness_predictions.items():
            quantity = int(result.get("inspection_quantity", 0))
            if result.get("requires_inspection") and quantity > 0:
                alerts.append({
                    "store_id": store_id,
                    "sku_id": sku_id,
                    "product_name": result["product_name"],
                    "inspection_quantity": quantity,
                    "storage_assessment": copy.deepcopy(result.get("ml_storage_assessment", {})),
                    "requires_inspection": True,
                    "advisory_only": True,
                    "reason": "Inspect storage conditions and affected stock before execution."
                })
        return alerts

    def get_action_evidence(self, state, action, alerts):
        positions = sorted(self.affected_positions(action))
        evidence = {
            "positions": [
                {
                    "store_id": key[0],
                    "sku_id": key[1],
                    "demand": copy.deepcopy(state.demand_predictions.get(key, {})),
                    "freshness": copy.deepcopy(state.freshness_predictions.get(key, {})),
                    "inventory_risk": copy.deepcopy(state.inventory_risks.get(key, {}))
                }
                for key in positions
            ],
            "inspection_alerts": [copy.deepcopy(alert) for alert in alerts
                                  if (alert["store_id"], alert["sku_id"]) in positions],
            "price_response": None
        }
        if action["action_type"] == "Markdown":
            key = (action["store_id"], action["sku_id"])
            recommendation = state.markdown_actions.get(key, {})
            for option in recommendation.get("evaluated_options", []):
                if option["discount_percentage"] == action["discount"]:
                    evidence["price_response"] = copy.deepcopy(option.get("price_response"))
                    break
        return evidence

    # Main decision optimization

    def optimize(self, state):

        if state.date != str(
            self.simulator.current_date.date()
        ):
            raise ValueError("Shared state date mismatch.")

        if state.inventory_snapshot != (
            self.simulator.inventory
        ):
            raise ValueError("Inventory snapshot is stale.")

        demand_predictions = {
            key: int(result["predicted_demand"])
            for key, result
            in state.demand_predictions.items()
        }

        if set(demand_predictions) != set(
            self.simulator.inventory
        ):
            raise ValueError(
                "Demand predictions are incomplete."
            )

        if any(
            batch["remaining_life"] <= 0
            and batch["quantity"] > 0
            for batches in self.simulator.inventory.values()
            for batch in batches
        ):
            raise ValueError(
                "Remove expired inventory before optimization."
            )

        inspection_alerts = self.collect_inspection_alerts(state)
        started_at = perf_counter()
        working = self.clone_simulator(self.simulator)

        scales = self.get_normalization(
            demand_predictions
        )

        baseline = self.evaluate_scenario(
            working,
            demand_predictions
        )

        current_metrics = baseline
        conservative = {key: max(0, int(q * 0.8)) for key, q in demand_predictions.items()}
        stress_metrics = self.evaluate_scenario(working, conservative)

        selected_actions = []
        occupied_positions = set()
        decision_logs = []

        evaluated_count = 0

        while True:

            candidates = self.generate_candidates(
                state,
                working,
                occupied_positions
            )

            best_action = None
            best_metrics = None
            best_impact = None

            best_gain = 0.0
            best_rank = (0, 0, 0.0)
            best_stress = None

            for action in candidates:

                trial = self.clone_simulator(
                    working,
                    evaluation=True
                )

                if not self.apply_action(
                    trial, action
                ):
                    continue

                metrics = self.evaluate_scenario(
                    trial,
                    demand_predictions,
                    clone=False
                )

                evaluated_count += 1

                # Protect the source store during transfer

                if action["action_type"] == "Transfer":

                    source_key = (
                        action["source_store"],
                        action["sku_id"]
                    )

                    before_shortage = (
                        current_metrics["position_stockouts"]
                        .get(source_key, 0)
                    )

                    after_shortage = (
                        metrics["position_stockouts"]
                        .get(source_key, 0)
                    )

                    if after_shortage > before_shortage:
                        continue

                impact = self.calculate_utility(
                    current_metrics,
                    metrics,
                    scales
                )

                gain = impact["utility_gain"]

                urgent = action["action_type"] in ("Markdown", "Transfer") and any(
                    batch["quantity"] > 0 and 0 < batch["remaining_life"] <= 2
                    for key in self.affected_positions(action)
                    for batch in working.inventory[key]
                )
                stress = None
                saved = 0
                if urgent:
                    stress_trial = self.clone_simulator(
                        working,
                        evaluation=True
                    )
                    if not self.apply_action(stress_trial, action):
                        continue
                    stress = self.evaluate_scenario(
                        stress_trial,
                        conservative,
                        clone=False
                    )
                    saved = stress_metrics["urgent_waste"] - stress["urgent_waste"]
                # Allow bounded margin trade-off for urgent rescue, not unlimited loss.
                rescue = (saved > 0 and impact["expected_waste_reduction"] >= 0
                          and impact["expected_stockout_reduction"] >= 0
                          and impact["expected_profit_change"] >= -0.01 * scales["financial"])
                if not rescue and gain <= 0:
                    continue
                rank = (int(rescue), saved if rescue else 0, gain)
                if rank > best_rank:
                    best_rank = rank
                    best_stress = stress
                    impact["stress_urgent_waste_reduction"] = saved
                    impact["expiry_rescue_priority"] = rescue

                    best_gain = gain
                    best_action = action
                    best_metrics = metrics
                    best_impact = impact

            # Stop when no beneficial action remains

            if best_action is None:
                break

            working = self.clone_simulator(working)
            if not self.apply_action(working, best_action):
                raise RuntimeError(
                    "Selected optimization action is no longer feasible."
                )
            current_metrics = best_metrics
            stress_metrics = best_stress if best_stress is not None else self.evaluate_scenario(working, conservative)

            occupied_positions.update(
                self.affected_positions(best_action)
            )

            selected = {
                **best_action,
                **best_impact,
                "action_id":
                    f"A{len(selected_actions) + 1:03d}",
                "date": state.date,
                "requires_approval": True,
                "approval_status": "Pending",
                "reason":
                    ("Urgent expiry rescue under conservative demand."
                     if best_impact.get("expiry_rescue_priority") else
                     "Highest feasible incremental utility among remaining candidates.")
            }

            selected["evidence"] = self.get_action_evidence(state, selected, inspection_alerts)
            selected["requires_inspection"] = bool(selected["evidence"]["inspection_alerts"])
            selected_actions.append(selected)

            decision_logs.append({
                "action_id": selected["action_id"],
                "action_type": selected["action_type"],
                "utility_gain": best_gain,
                "decision": "Selected",
                "reason": selected["reason"]
            })

            print(
                "Selected:",
                selected["action_id"],
                selected["action_type"],
                selected["product_name"],
                "| Utility:",
                best_gain
            )

        print(f"Boss optimization completed: {evaluated_count} scenarios in "
              f"{perf_counter() - started_at:.2f} seconds", flush=True)

        total_impact = self.calculate_utility(
            baseline,
            current_metrics,
            scales
        )

        state.selected_actions = copy.deepcopy(
            selected_actions
        )

        state.decision_logs = copy.deepcopy(
            decision_logs
        )

        return {
            "agent": self.name,
            "date": state.date,
            "inspection_alerts": inspection_alerts,
            "inspection_alert_count": len(inspection_alerts),
            "inspection_quantity": sum(a["inspection_quantity"] for a in inspection_alerts),
            "ml_price_response_operationally_approved": False,
            "evaluation_days": self.horizon,
            "optimization_method":
                "Expiry-aware greedy multi-objective optimization",
            "original_conflicts":
                len(state.detect_conflicts()),
            "evaluated_scenarios":
                evaluated_count,
            "selected_action_count":
                len(selected_actions),
            "selected_actions":
                selected_actions,
            "baseline_metrics":
                self.public_metrics(baseline),
            "optimized_metrics":
                self.public_metrics(current_metrics),
            "total_expected_impact":
                total_impact,
            "decision_logs":
                decision_logs,
            "requires_approval":
                bool(selected_actions),
            "status": "success"
        }
