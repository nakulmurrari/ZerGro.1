"""Paired policy simulation. All actions are virtual, not real approvals."""
import copy
import json
import math
from pathlib import Path
import pandas as pd
from src.simulation.inventory_simulator import InventorySimulator
from src.utils.performance_metrics import calculate_metrics
from src.config.settings import TRAINING_DAYS
from src.agents.demand_agent import DemandAgent
from src.agents.freshness_agent import FreshnessAgent
from src.agents.inventory_agent import InventoryRiskAgent
from src.agents.replenishment_agent import ReplenishmentAgent
from src.agents.markdown_agent import MarkdownAgent
from src.agents.transfer_agent import TransferAgent
from src.agents.shared_state import SharedAgentState
from src.agents.boss_agent import BossAgent
from src.utils.sensor_simulator import SensorSimulator


def baseline_policy(sim, averages, boss):
    for store, sku in sim.inventory:
        demand = averages[(store, sku)]
        lead = int(boss.stores[store]['lead_time_days'])
        position = sim.get_inventory(store, sku) + sum(o['quantity'] for o in sim.pending_orders if (o['store_id'], o['sku_id']) == (store, sku))
        if position <= math.ceil(demand * (lead + .5)):
            quantity = min(max(0, math.ceil(demand * (lead + 1.5)) - position), boss.get_free_capacity(sim, store))
            if quantity > 0:
                sim.replenish(store, sku, quantity)
        if sim.get_near_expiry(store, sku) > 0:
            boss.apply_action(sim, {'action_type':'Markdown','store_id':store,'sku_id':sku,'discount':20})


def validate(sim):
    assert sim.initial_inventory + sim.total_received == sim.total_sales + sim.total_waste + sim.donated_units + sim.get_total_inventory()
    assert sim.total_demand == sim.total_sales + sim.total_stockouts
    assert len(sim.daily_records) == sim.day * len(sim.inventory)
    assert all(b['quantity'] > 0 and b['remaining_life'] > 0 for batches in sim.inventory.values() for b in batches)


def run_digital_twin(days=14, output_dir=None):
    if not isinstance(days, int) or not 1 <= days <= 14:
        raise ValueError('days must be an integer from 1 to 14')
    baseline = InventorySimulator()
    ai = copy.deepcopy(baseline)
    assert baseline.inventory == ai.inventory
    dates = sorted(baseline.history['date'].unique())[:TRAINING_DAYS]
    averages = baseline.history[baseline.history['date'].isin(dates)].groupby(['store_id','sku_id'])['actual_demand'].mean().to_dict()
    demand_agent = DemandAgent()
    sensors = SensorSimulator()
    base_boss = BossAgent(baseline)
    daily = {'baseline': [], 'zergro': []}
    decisions, forecasts = [], []
    for day in range(days):
        date = str(ai.current_date.date())
        assert ai.current_date == baseline.current_date
        print(f'\nDAY {day+1}/{days}: {date}', flush=True)
        # Observe today's scheduled receipts before either policy decides.
        received_base = baseline.process_incoming_orders()
        received_ai = ai.process_incoming_orders()
        baseline_policy(baseline, averages, base_boss)
        boss = BossAgent(ai, horizon=3)
        freshness = FreshnessAgent(ai, sensor_provider=sensors)
        risk_agent = InventoryRiskAgent(ai)
        replenishment = ReplenishmentAgent(ai)
        markdown = MarkdownAgent(ai)
        transfer = TransferAgent(ai)
        state = SharedAgentState(ai)
        predictions = {}
        for store, sku in ai.inventory:
            prediction = demand_agent.predict(store, sku, date, temperature=32, selling_price=float(boss.products[sku]['selling_price']))
            predictions[(store, sku)] = prediction
            state.add_demand(prediction)
            fresh = freshness.analyze(store, sku)
            state.add_freshness(fresh)
            risk = risk_agent.analyze(prediction, fresh)
            state.add_inventory_risk(risk)
            state.add_replenishment(replenishment.recommend(risk))
            state.add_markdown(markdown.recommend(risk))
        for action in transfer.recommend_network(list(state.inventory_risks.values())):
            state.add_transfer(action)
        plan = boss.optimize(state)
        # Virtual execution only. Hold actions touching inspection-alert positions.
        held = set((a['store_id'], a['sku_id']) for a in plan['inspection_alerts'])
        for action in plan['selected_actions']:
            blocked = bool(boss.affected_positions(action) & held)
            executed = False if blocked else boss.apply_action(ai, action)
            if not blocked and not executed:
                raise RuntimeError('Virtual plan replay failed: ' + action['action_id'])
            decisions.append({'date':date, 'action':action, 'virtual_status':'Held for inspection' if blocked else 'Simulated', 'real_approval':False})
        # Counterfactual full-price demand for forecast scoring, using the same shock.
        saved = ai.markdowns.copy()
        ai.markdowns.clear()
        reference = {key: ai.generate_demand(*key) for key in ai.inventory}
        ai.markdowns.update(saved)
        base_result = baseline.simulate_day()
        ai_result = ai.simulate_day()
        base_result['received'] += received_base
        ai_result['received'] += received_ai
        daily['baseline'].append(base_result)
        daily['zergro'].append(ai_result)
        rows = []
        for record in ai.daily_records[-len(ai.inventory):]:
            key = (record['store_id'], record['sku_id'])
            p = predictions[key]
            rows.append({'date':pd.Timestamp(date),'store_id':key[0],'sku_id':key[1],'product_name':p['product_name'],'actual_demand':record['demand'],'selling_price':p['selling_price']*(1-record['markdown_percentage']/100)})
            forecasts.append({'date':date,'store_id':key[0],'sku_id':key[1],'predicted_demand':p['predicted_demand'],'reference_full_price_demand':reference[key],'realized_demand':record['demand'],'absolute_error':abs(p['predicted_demand']-reference[key])})
        demand_agent.history = pd.concat([demand_agent.history,pd.DataFrame(rows)],ignore_index=True)
        validate(baseline)
        validate(ai)
        print('Daily waste:',base_result['waste'], 'vs',ai_result['waste'],flush=True)
    metrics = {'baseline':calculate_metrics(baseline),'zergro':calculate_metrics(ai)}
    for name, sim in [('baseline',baseline),('zergro',ai)]:
        metrics[name]['pending_units'] = sum(o['quantity'] for o in sim.pending_orders)
    out = Path(output_dir) if output_dir else ai.root/'results'/'digital_twin'
    out.mkdir(parents=True,exist_ok=True)
    for name,sim in [('baseline',baseline),('zergro',ai)]:
        pd.DataFrame(daily[name]).to_csv(out/f'{name}_daily_results.csv',index=False)
        pd.DataFrame(sim.daily_records).to_csv(out/f'{name}_detailed_results.csv',index=False)
        pd.DataFrame(sim.action_logs).to_csv(out/f'{name}_action_logs.csv',index=False)
    pd.DataFrame(metrics).to_csv(out/'digital_twin_comparison.csv')
    pd.DataFrame(forecasts).to_csv(out/'digital_twin_forecast_accuracy.csv',index=False)
    for filename,data in [('digital_twin_summary.json',metrics),('digital_twin_decision_logs.json',decisions)]:
        (out/filename).write_text(json.dumps(data,indent=2,default=lambda x: x.item() if hasattr(x,'item') else str(x)),encoding='utf-8')
    print(json.dumps(metrics,indent=2,default=str))
    return metrics
