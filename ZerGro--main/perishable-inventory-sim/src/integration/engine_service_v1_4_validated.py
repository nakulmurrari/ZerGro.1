import copy
from src.llm.explanation_agent import ExplanationAgent
from src.approval.approval_manager import ApprovalManager
from threading import RLock

from src.simulation.inventory_simulator import InventorySimulator

from src.agents.demand_agent import DemandAgent
from src.agents.freshness_agent import FreshnessAgent
from src.agents.inventory_agent import InventoryRiskAgent
from src.agents.replenishment_agent import ReplenishmentAgent
from src.agents.markdown_agent import MarkdownAgent
from src.agents.transfer_agent import TransferAgent
from src.agents.boss_agent import BossAgent
from src.agents.shared_state import SharedAgentState

from src.utils.sensor_simulator import SensorSimulator


class WorkflowConflict(Exception):
    pass


class EngineService:

    def __init__(self):

        self.lock = RLock()

        # Initialize simulator
        self.simulator = InventorySimulator()

        # Initialize all agents
        self.demand_agent = DemandAgent()

        self.sensors = SensorSimulator()

        self.freshness_agent = FreshnessAgent(
            self.simulator,
            sensor_provider=self.sensors
        )

        self.risk_agent = InventoryRiskAgent(
            self.simulator
        )

        self.replenishment_agent = ReplenishmentAgent(
            self.simulator
        )

        self.markdown_agent = MarkdownAgent(
            self.simulator
        )

        self.transfer_agent = TransferAgent(
            self.simulator
        )

        self.boss_agent = BossAgent(
            self.simulator,
            horizon=3
        )

        # Prediction storage
        self.forecasts = {}
        self.freshness_results = {}
        self.risk_results = {}

        # Decision storage
        self.replenishment_results = {}
        self.markdown_results = {}
        self.transfer_results = []

        self.shared_state = None
        self.optimization_plan = None
        self.approval_manager = None

        self.temperature = 32.0
        self.decisions_generated = False
        self.explanation_agent = ExplanationAgent()
        self.explanation_lock = RLock()

    def get_health(self):

        with self.lock:

            return {
                "status": "ok",
                "engine": "ZerGro",
                "mode": "simulation",
                "simulation_date": str(
                    self.simulator.current_date.date()
                ),
                "inventory_positions": len(
                    self.simulator.inventory
                ),
                "total_inventory": int(
                    self.simulator.get_total_inventory()
                ),
                "demand_agent_loaded": True,
                "freshness_agent_loaded": True,
                "inventory_risk_agent_loaded": True,
                "replenishment_agent_loaded": True,
                "markdown_agent_loaded": True,
                "transfer_agent_loaded": True,
                "boss_agent_loaded": True,
                "total_agents": 7
            }

    def get_inventory(self):

        with self.lock:

            positions = []

            for store_id, sku_id in self.simulator.inventory:

                positions.append({
                    "store_id": store_id,
                    "sku_id": sku_id,
                    "quantity": int(
                        self.simulator.get_inventory(
                            store_id, sku_id
                        )
                    ),
                    "near_expiry_quantity": int(
                        self.simulator.get_near_expiry(
                            store_id, sku_id
                        )
                    ),
                    "batches": copy.deepcopy(
                        self.simulator.inventory[
                            (store_id, sku_id)
                        ]
                    )
                })

            return {
                "status": "success",
                "mode": "simulation",
                "date": str(
                    self.simulator.current_date.date()
                ),
                "total_positions": len(positions),
                "total_inventory": int(
                    self.simulator.get_total_inventory()
                ),
                "inventory": positions
            }

    def generate_predictions(self, temperature=32.0):

        with self.lock:
            if self.approval_manager is not None:
                raise WorkflowConflict("A registered plan already exists.")

            date = str(
                self.simulator.current_date.date()
            )

            forecasts = {}
            freshness_results = {}
            risk_results = {}

            for store_id, sku_id in self.simulator.inventory:

                key = (store_id, sku_id)

                demand = self.demand_agent.predict(
                    store_id=store_id,
                    sku_id=sku_id,
                    forecast_date=date,
                    temperature=temperature,
                    event_flag=0,
                    promotion_flag=0
                )

                freshness = self.freshness_agent.analyze(
                    store_id,
                    sku_id
                )

                risk = self.risk_agent.analyze(
                    demand,
                    freshness
                )

                forecasts[key] = demand
                freshness_results[key] = freshness
                risk_results[key] = risk

            self.forecasts = forecasts
            self.freshness_results = freshness_results
            self.risk_results = risk_results

            self.temperature = temperature

            # Invalidate previous recommendations
            self.replenishment_results = {}
            self.markdown_results = {}
            self.transfer_results = []
            self.shared_state = None
            self.optimization_plan = None
            self.decisions_generated = False

            return {
                "status": "success",
                "mode": "simulation",
                "date": date,
                "temperature": temperature,
                "event_flag": 0,
                "promotion_flag": 0,

                "total_positions": len(self.forecasts),

                "total_predicted_demand": sum(
                    int(result["predicted_demand"])
                    for result in self.forecasts.values()
                ),

                "total_expected_stockouts": sum(
                    int(result["expected_stockout"])
                    for result in self.risk_results.values()
                ),

                "total_expected_waste": sum(
                    int(result["expected_waste"])
                    for result in self.risk_results.values()
                ),

                "forecasts": copy.deepcopy(
                    list(self.forecasts.values())
                ),

                "freshness": copy.deepcopy(
                    list(self.freshness_results.values())
                ),

                "risks": copy.deepcopy(
                    list(self.risk_results.values())
                )
            }

    def get_forecasts(self):

        with self.lock:

            if not self.forecasts:
                self.generate_predictions(self.temperature)

            return {
                "status": "success",
                "total": len(self.forecasts),
                "forecasts": copy.deepcopy(
                    list(self.forecasts.values())
                )
            }

    def get_freshness(self):

        with self.lock:

            if not self.freshness_results:
                self.generate_predictions(self.temperature)

            return {
                "status": "success",
                "total": len(self.freshness_results),
                "freshness": copy.deepcopy(
                    list(self.freshness_results.values())
                )
            }

    def get_risks(self):

        with self.lock:

            if not self.risk_results:
                self.generate_predictions(self.temperature)

            return {
                "status": "success",
                "total": len(self.risk_results),
                "risks": copy.deepcopy(
                    list(self.risk_results.values())
                )
            }

    # Generate decision-making agent recommendations
    def generate_decisions(self):

        with self.lock:
            if self.approval_manager is not None:
                raise WorkflowConflict("A registered plan already exists.")

            if not self.forecasts:
                self.generate_predictions(self.temperature)

            state = SharedAgentState(self.simulator)

            replenishment_results = {}
            markdown_results = {}

            for key, risk in self.risk_results.items():

                demand = self.forecasts[key]
                freshness = self.freshness_results[key]

                state.add_demand(copy.deepcopy(demand))
                state.add_freshness(copy.deepcopy(freshness))
                state.add_inventory_risk(copy.deepcopy(risk))

                replenishment = (
                    self.replenishment_agent.recommend(risk)
                )

                markdown = (
                    self.markdown_agent.recommend(risk)
                )

                replenishment_results[key] = replenishment
                markdown_results[key] = markdown

                state.add_replenishment(
                    copy.deepcopy(replenishment)
                )

                state.add_markdown(
                    copy.deepcopy(markdown)
                )

            transfer_results = (
                self.transfer_agent.recommend_network(
                    list(self.risk_results.values())
                )
            )

            for transfer in transfer_results:

                state.add_transfer(
                    copy.deepcopy(transfer)
                )

            self.replenishment_results = replenishment_results
            self.markdown_results = markdown_results
            self.transfer_results = transfer_results

            self.shared_state = state
            self.optimization_plan = None
            self.decisions_generated = True

            return {
                "status": "success",
                "mode": "simulation",
                "total_positions": len(self.risk_results),
                "replenishment_candidates": sum(
                    int(result.get("recommended_quantity", 0)) > 0
                    for result in self.replenishment_results.values()
                ),
                "markdown_candidates": sum(
                    float(result.get("recommended_discount", 0)) > 0
                    for result in self.markdown_results.values()
                ),
                "transfer_candidates": len(
                    self.transfer_results
                )
            }

    # Replenishment API data
    def get_replenishment(self):

        with self.lock:

            if not self.decisions_generated:
                self.generate_decisions()

            return {
                "status": "success",
                "mode": "simulation",
                "total": len(self.replenishment_results),
                "recommendations": copy.deepcopy(
                    list(self.replenishment_results.values())
                )
            }

    # Markdown API data
    def get_markdown(self):

        with self.lock:

            if not self.decisions_generated:
                self.generate_decisions()

            return {
                "status": "success",
                "mode": "simulation",
                "total": len(self.markdown_results),
                "recommendations": copy.deepcopy(
                    list(self.markdown_results.values())
                )
            }

    # Transfer API data
    def get_transfers(self):

        with self.lock:

            if not self.decisions_generated:
                self.generate_decisions()

            return {
                "status": "success",
                "mode": "simulation",
                "total": len(self.transfer_results),
                "recommendations": copy.deepcopy(
                    self.transfer_results
                )
            }

    # Boss Agent optimization
    def optimize(self):
        with self.lock:
            cached = self.approval_manager is not None
            if not cached:
                if not self.decisions_generated:
                    self.generate_decisions()
                plan = self.boss_agent.optimize(copy.deepcopy(self.shared_state))
                manager = ApprovalManager(self.simulator, self.boss_agent, {
                    key: int(value["predicted_demand"])
                    for key, value in self.forecasts.items()
                })
                manager.register_plan(plan)
                self.optimization_plan = copy.deepcopy(plan)
                self.approval_manager = manager
            plan = copy.deepcopy(self.optimization_plan)
            plan["selected_actions"] = self.approval_manager.get_actions()
            return {"status": "success", "mode": "simulation", "cached": cached,
                    "requires_approval": True, "metrics_basis": "original planning snapshot",
                    "plan": plan}

    def require_approval_manager(self):
        if self.approval_manager is None:
            raise WorkflowConflict("Run optimization first.")
        return self.approval_manager

    def get_recommendations(self):
        with self.lock:
            if self.approval_manager is None:
                return {"status": "not_generated", "total": 0, "recommendations": []}
            actions = self.approval_manager.get_actions()
            return {"status": "success", "mode": "simulation", "date": self.optimization_plan["date"],
                    "total": len(actions), "requires_approval": True, "recommendations": actions}

    def get_actions(self, status=None):
        with self.lock:
            actions = self.require_approval_manager().get_actions(status)
            return {"status": "success", "total": len(actions), "actions": actions}

    def get_action(self, action_id):
        with self.lock:
            return self.require_approval_manager().get_action(action_id)

    def approve_action(self, action_id, planner):
        with self.lock:
            return self.require_approval_manager().approve(action_id, planner)

    def reject_action(self, action_id, planner, reason):
        with self.lock:
            return self.require_approval_manager().reject(action_id, planner, reason)

    def modify_action(self, action_id, planner, new_value, reason):
        with self.lock:
            return self.require_approval_manager().modify(action_id, planner, new_value, reason)

    def execute_action(self, action_id):
        with self.lock:
            return self.require_approval_manager().execute(action_id)

    def get_approval_summary(self):
        with self.lock:
            return {"status": "success", **self.require_approval_manager().summary()}

    def get_approval_audit(self, action_id=None):
        with self.lock:
            history = self.require_approval_manager().audit.get_history(action_id)
            return {"status": "success", "total": len(history), "history": history}


    def get_llm_health(self):
        connection = self.explanation_agent.client.check_connection()
        ready = connection.get("connected", False) and connection.get("model_available", False)
        return {"status": "ok" if ready else "degraded", "agent": "Explanation Agent",
                "llm_ready": ready, "fallback_available": True, "mode": "simulation", **connection}

    def explain_action(self, action_id, use_llm=True):
        with self.lock:
            snapshot = copy.deepcopy(self.require_approval_manager().get_action(action_id))
            if snapshot is None:
                return None
        with self.explanation_lock:
            result = self.explanation_agent.explain(copy.deepcopy(snapshot), use_llm=use_llm)
        with self.lock:
            if self.require_approval_manager().get_action(action_id) != snapshot:
                raise WorkflowConflict("Action changed during explanation. Request a new explanation.")
        return {**result, "mode": "simulation", "revision": snapshot.get("revision"),
                "approval_status": snapshot.get("approval_status"),
                "execution_status": snapshot.get("execution_status"), "read_only": True,
                "action_changed": False, "metrics_basis": "registered recommendation estimates"}

    def explain_plan(self, use_llm=True, max_llm_actions=3):
        with self.lock:
            actions = copy.deepcopy(self.require_approval_manager().get_actions())
            plan = {"date": self.optimization_plan["date"], "selected_actions": copy.deepcopy(actions)}
        with self.explanation_lock:
            result = self.explanation_agent.explain_plan(plan, use_llm=use_llm, max_llm_actions=max_llm_actions)
        with self.lock:
            if self.require_approval_manager().get_actions() != actions:
                raise WorkflowConflict("Recommendations changed during explanation. Request a new explanation.")
        action_map = {action["action_id"]: action for action in actions}
        for explanation in result.get("explanations", []):
            action = action_map.get(explanation.get("action_id"))
            if action is not None:
                for field in ("approval_status", "execution_status", "revision"):
                    explanation[field] = action.get(field)
        return {**result, "mode": "simulation", "read_only": True,
                "max_llm_actions": max_llm_actions, "action_changed": False,
                "metrics_basis": "registered recommendation estimates"}
