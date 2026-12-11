import copy
from uuid import uuid4
from threading import RLock

from src.approval.action_validator import ActionValidator
from src.approval.audit_logger import AuditLogger


class ApprovalManager:

    def __init__(
        self,
        simulator,
        boss_agent,
        demand_predictions
    ):

        self.simulator = simulator
        self.boss = boss_agent

        self.demand_predictions = copy.deepcopy(
            demand_predictions
        )

        self.validator = ActionValidator(
            simulator,
            boss_agent
        )

        self.audit = AuditLogger()

        self.actions = {}

        self.executed_positions = set()

        self.plan_registered = False

        self.lock = RLock()

        print(
            "Approval Manager initialized successfully."
        )


    # Standard response

    def response(self, success, message, action=None):

        return {
            "success": success,
            "message": message,
            "action": copy.deepcopy(action)
        }


    # Register Boss Agent recommendations

    def register_plan(self, plan):

        with self.lock:

            if self.plan_registered:
                raise ValueError(
                    "A plan is already registered."
                )

            current_date = str(
                self.simulator.current_date.date()
            )

            if plan.get("date") != current_date:
                raise ValueError("Plan date is stale.")

            occupied = set()
            prepared = {}

            for original in plan["selected_actions"]:

                action = copy.deepcopy(original)

                if action.get("date") != current_date:
                    raise ValueError("Action date mismatch.")

                positions = self.boss.affected_positions(
                    action
                )

                if positions & occupied:
                    raise ValueError(
                        "Conflicting actions in plan."
                    )

                occupied.update(positions)

                action_id = (
                    f"{current_date}-"
                    f"{action['action_id']}-"
                    f"{uuid4().hex[:8]}"
                )

                action["original_action_id"] = (
                    action["action_id"]
                )

                action["action_id"] = action_id

                action["approval_status"] = "Pending"

                action["execution_status"] = "Not Executed"

                action["requires_approval"] = True

                action["revision"] = 1

                action["approved_by"] = None

                action["original_recommendation"] = (
                    copy.deepcopy(original)
                )

                prepared[action_id] = action

            self.actions.update(prepared)

            self.plan_registered = True

            for action_id, action in prepared.items():

                self.audit.log(
                    action_id,
                    "Registered",
                    details=action
                )

            return self.get_actions()


    # Retrieve recommendations

    def get_actions(self, status=None):

        with self.lock:

            actions = list(self.actions.values())

            if status is not None:

                actions = [
                    action for action in actions
                    if action["approval_status"] == status
                ]

            return copy.deepcopy(actions)


    def get_action(self, action_id):

        with self.lock:

            return copy.deepcopy(
                self.actions.get(action_id)
            )


    # Validate and recalculate impact

    def review_action(self, action):

        positions = self.boss.affected_positions(action)

        if positions & self.executed_positions:

            return {
                "valid": False,
                "reason": (
                    "An action has already been executed "
                    "for an affected inventory position."
                )
            }

        result = self.validator.evaluate_impact(
            action,
            self.demand_predictions
        )

        if not result["valid"]:
            return result

        # Preserve the original replenishment limit.
        # Larger orders require a new optimization.

        if action["action_type"] == "Replenishment":

            original_quantity = action[
                "original_recommendation"
            ]["quantity"]

            if action["quantity"] > original_quantity:

                return {
                    "valid": False,
                    "reason": (
                        "Quantity exceeds the optimized "
                        "replenishment limit."
                    )
                }

        impact = result["expected_impact"]

        # Recheck the Boss Agent's expiry-rescue policy.

        conservative = {
            key: max(0, int(quantity * 0.8))
            for key, quantity
            in self.demand_predictions.items()
        }

        saved = 0

        urgent = (
            action["action_type"] in (
                "Markdown", "Transfer"
            )
            and any(
                batch["quantity"] > 0
                and 0 < batch["remaining_life"] <= 2
                for key in positions
                for batch in self.simulator.inventory[key]
            )
        )

        if urgent:

            before = self.boss.evaluate_scenario(
                self.simulator,
                conservative
            )

            trial = copy.deepcopy(self.simulator)

            if not self.boss.apply_action(trial, action):

                return {
                    "valid": False,
                    "reason": "Stress scenario failed."
                }

            after = self.boss.evaluate_scenario(
                trial,
                conservative
            )

            saved = (
                before["urgent_waste"]
                - after["urgent_waste"]
            )

        scales = self.boss.get_normalization(
            self.demand_predictions
        )

        rescue = (
            saved > 0
            and impact["expected_waste_reduction"] >= 0
            and impact["expected_stockout_reduction"] >= 0
            and impact["expected_profit_change"]
            >= -0.01 * scales["financial"]
        )

        impact["stress_urgent_waste_reduction"] = saved

        impact["expiry_rescue_priority"] = rescue

        if impact["utility_gain"] <= 0 and not rescue:

            return {
                "valid": False,
                "reason": (
                    "Action no longer satisfies "
                    "the optimization policy."
                )
            }

        return result


    # Approve an action

    def approve(self, action_id, planner):

        with self.lock:

            action = self.actions.get(action_id)

            if action is None:
                return self.response(
                    False, "Action not found."
                )

            if not str(planner or "").strip():
                return self.response(
                    False, "Planner name is required."
                )

            if action["approval_status"] != "Pending":

                return self.response(
                    False,
                    "Only pending actions can be approved."
                )

            review = self.review_action(action)

            if not review["valid"]:

                self.audit.log(
                    action_id,
                    "Approval Blocked",
                    planner,
                    review
                )

                return self.response(
                    False,
                    review["reason"]
                )

            action.update(review["expected_impact"])

            action["review"] = review

            action["approval_status"] = "Approved"

            action["approved_by"] = planner

            self.audit.log(
                action_id,
                "Approved",
                planner,
                action
            )

            return self.response(
                True,
                "Action approved successfully.",
                action
            )


    # Reject an action

    def reject(
        self,
        action_id,
        planner,
        reason
    ):

        with self.lock:

            action = self.actions.get(action_id)

            if action is None:
                return self.response(
                    False, "Action not found."
                )

            if not str(planner or "").strip():
                return self.response(
                    False, "Planner name is required."
                )

            if not str(reason or "").strip():
                return self.response(
                    False, "Rejection reason is required."
                )

            if (
                action["approval_status"]
                not in ("Pending", "Approved")
                or action["execution_status"]
                != "Not Executed"
            ):

                return self.response(
                    False,
                    "Action cannot be rejected."
                )

            action["approval_status"] = "Rejected"

            action["rejection_reason"] = reason

            action["rejected_by"] = planner

            action["approved_by"] = None

            self.audit.log(
                action_id,
                "Rejected",
                planner,
                {"reason": reason}
            )

            return self.response(
                True,
                "Action rejected successfully.",
                action
            )


    # Modify quantity or discount

    def modify(
        self,
        action_id,
        planner,
        new_value,
        reason
    ):

        with self.lock:

            action = self.actions.get(action_id)

            if action is None:
                return self.response(
                    False, "Action not found."
                )

            if not str(planner or "").strip():
                return self.response(
                    False, "Planner name is required."
                )

            if not str(reason or "").strip():
                return self.response(
                    False, "Modification reason is required."
                )

            if (
                action["approval_status"]
                not in ("Pending", "Approved")
                or action["execution_status"]
                != "Not Executed"
            ):

                return self.response(
                    False,
                    "Action cannot be modified."
                )

            modified = copy.deepcopy(action)

            if action["action_type"] == "Markdown":

                modified["discount"] = new_value

            else:

                modified["quantity"] = new_value

            review = self.review_action(modified)

            if not review["valid"]:

                self.audit.log(
                    action_id,
                    "Modification Blocked",
                    planner,
                    review
                )

                return self.response(
                    False,
                    review["reason"]
                )

            modified.update(review["expected_impact"])

            modified["review"] = review

            # Refresh quantity-dependent metadata

            if modified["action_type"] == "Replenishment":

                product = self.boss.products[
                    modified["sku_id"]
                ]

                modified["estimated_purchase_cost"] = round(
                    modified["quantity"]
                    * float(product["cost_price"]),
                    2
                )

            # Previous ML evidence may no longer apply
            # to the modified discount.

            if modified["action_type"] == "Markdown":

                modified.setdefault(
                    "evidence", {}
                )["price_response"] = None

            modified["approval_status"] = "Pending"

            modified["approved_by"] = None

            modified["revision"] += 1

            modified["modified_by"] = planner

            modified["modification_reason"] = reason

            modified["reason"] = (
                "Planner modification; impact recalculated."
            )

            self.actions[action_id] = modified

            self.audit.log(
                action_id,
                "Modified",
                planner,
                {
                    "before": action,
                    "after": modified,
                    "reason": reason
                }
            )

            return self.response(
                True,
                "Action modified. New approval required.",
                modified
            )


    # Execute only approved actions

    def execute(self, action_id):

        with self.lock:

            action = self.actions.get(action_id)

            if action is None:
                return self.response(
                    False, "Action not found."
                )

            if action["execution_status"] == "Executed":

                return self.response(
                    False,
                    "Action has already been executed."
                )

            if action["approval_status"] != "Approved":

                return self.response(
                    False,
                    "Human approval is required."
                )

            review = self.review_action(action)

            if not review["valid"]:

                action["approval_status"] = "Pending"

                action["approved_by"] = None

                self.audit.log(
                    action_id,
                    "Execution Blocked",
                    details=review
                )

                return self.response(
                    False,
                    review["reason"]
                )

            # Require renewed approval if expected
            # impact changed since the planner approved.

            if (
                review["expected_impact"]
                != action["review"]["expected_impact"]
            ):

                action.update(review["expected_impact"])

                action["review"] = review

                action["approval_status"] = "Pending"

                action["approved_by"] = None

                self.audit.log(
                    action_id,
                    "Reapproval Required",
                    details=review
                )

                return self.response(
                    False,
                    "Expected impact changed. Approve again."
                )

            # Apply to a copy before committing changes.

            trial = copy.deepcopy(self.simulator)
            existing_order_count = len(trial.pending_orders)

            success = self.boss.apply_action(
                trial,
                copy.deepcopy(action)
            )

            if not success:

                return self.response(
                    False,
                    "Execution failed."
                )

            # Link only the new order created by this execution.
            linked_order = None
            if action["action_type"] == "Replenishment":
                new_orders = trial.pending_orders[existing_order_count:]
                if len(new_orders) != 1:
                    return self.response(False, "Expected exactly one new purchase order.")
                order = new_orders[0]
                if (
                    not order.get("order_id")
                    or order.get("action_id") is not None
                    or order["store_id"] != action["store_id"]
                    or order["sku_id"] != action["sku_id"]
                    or order["quantity"] != action["quantity"]
                ):
                    return self.response(False, "Purchase order does not match approved action.")
                order["action_id"] = action_id
                linked_order = order["order_id"]
                for log in reversed(trial.action_logs):
                    if log.get("order_id") == linked_order:
                        log["action_id"] = action_id
                        break

            self.audit.log(
                action_id,
                "Execution Authorized",
                action["approved_by"]
            )

            # Commit successful simulator state.

            self.simulator.__dict__.update(
                trial.__dict__
            )

            action["execution_status"] = "Executed"
            if linked_order is not None:
                action["order_id"] = linked_order

            self.executed_positions.update(
                self.boss.affected_positions(action)
            )

            self.audit.log(
                action_id,
                "Executed",
                action["approved_by"],
                action
            )

            return self.response(
                True,
                "Approved action executed successfully.",
                action
            )


    # Approval summary

    def summary(self):

        with self.lock:

            actions = list(self.actions.values())

            return {
                "total_actions": len(actions),

                "pending": sum(
                    a["approval_status"] == "Pending"
                    for a in actions
                ),

                "approved": sum(
                    a["approval_status"] == "Approved"
                    for a in actions
                ),

                "rejected": sum(
                    a["approval_status"] == "Rejected"
                    for a in actions
                ),

                "modified": sum(
                    a["revision"] > 1
                    for a in actions
                ),

                "executed": sum(
                    a["execution_status"] == "Executed"
                    for a in actions
                ),

                "requires_inspection": sum(
                    bool(a.get("requires_inspection"))
                    for a in actions
                )
            }


    def save_audit(self):

        return self.audit.save()
