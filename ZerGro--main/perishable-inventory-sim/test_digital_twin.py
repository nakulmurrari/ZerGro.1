import argparse
from pathlib import Path
import pandas as pd
from src.simulation.digital_twin import run_digital_twin

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--days',type=int,default=2)
    args = parser.parse_args()
    out = Path('results')/'digital_twin'/f'{args.days}_days'
    metrics = run_digital_twin(args.days,out)
    for name in ('baseline','zergro'):
        m = metrics[name]
        assert m['simulation_days'] == args.days
        assert m['total_demand'] == m['total_sales'] + m['total_stockouts']
        assert m['initial_inventory'] + m['total_received'] == m['total_sales'] + m['total_waste'] + m['total_donated'] + m['closing_inventory']
        records = pd.read_csv(out/f'{name}_detailed_results.csv')
        assert len(records) == args.days*40
        assert not records.duplicated(['date','store_id','sku_id']).any()
    forecasts = pd.read_csv(out/'digital_twin_forecast_accuracy.csv')
    assert len(forecasts) == args.days*40
    assert forecasts['predicted_demand'].ge(0).all()
    print('PASS: Daily forecasts, duration, inventory and demand balances')
    print('Results:',out)
    print('===== DIGITAL TWIN TESTS PASSED =====')
