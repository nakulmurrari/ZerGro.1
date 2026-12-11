import json
import csv
import logging
from pathlib import Path
from threading import Lock
from uuid import uuid4, UUID
from fastapi import HTTPException
from src.simulation.digital_twin import run_digital_twin

ROOT = Path(__file__).resolve().parents[2] / 'results' / 'digital_twin'
RUN_LOCK = Lock()
FILES = {'summary': 'digital_twin_summary.json', 'comparison': 'digital_twin_comparison.csv', 'forecast-accuracy': 'digital_twin_forecast_accuracy.csv', 'decisions': 'digital_twin_decision_logs.json'}

def directory(run_id):
    if run_id == 'validated':
        return ROOT / '14_days_validated'
    try:
        if str(UUID(run_id)) != run_id:
            raise ValueError()
    except ValueError:
        raise HTTPException(404, 'Unknown simulation run.')
    path = ROOT / 'api_runs' / run_id
    if not (path / 'complete.json').is_file():
        raise HTTPException(404, 'Completed simulation run not found.')
    return path

def read(path):
    try:
        if path.suffix == '.json':
            return json.loads(path.read_text(encoding='utf-8'))
        with path.open(encoding='utf-8-sig', newline='') as f:
            rows = list(csv.DictReader(f))
        for row in rows:
            if '' in row:
                row['metric'] = row.pop('')
            for key, value in row.items():
                if key not in ('metric', 'date', 'store_id', 'sku_id'):
                    try:
                        row[key] = float(value) if '.' in value or 'e' in value.lower() else int(value)
                    except (ValueError, TypeError, AttributeError):
                        pass
        return rows
    except FileNotFoundError:
        raise HTTPException(404, 'Simulation result file not found.')

def get_result(kind, run_id='validated'):
    path = directory(run_id)
    data = ({name: read(path / f'{name}_daily_results.csv') for name in ('baseline','zergro')} if kind == 'daily' else read(path / FILES[kind]))
    return {'status':'success', 'mode':'simulation', 'run_id':run_id, 'source':'saved_validated_run' if run_id == 'validated' else 'new_simulation', 'real_approval':False, 'data':data}

def run(days):
    if not RUN_LOCK.acquire(blocking=False):
        raise HTTPException(409, 'A simulation is already running.')
    try:
        run_id = str(uuid4())
        path = ROOT / 'api_runs' / run_id
        run_digital_twin(days=days, output_dir=path)
        result = read(path / FILES['summary'])
        (path / 'complete.json').write_text(json.dumps({'days':days}), encoding='utf-8')
        return {'status':'success','mode':'simulation','run_id':run_id,'real_approval':False,'data':result}
    except Exception:
        logging.exception('Digital twin run failed')
        raise HTTPException(500, 'Simulation failed. Check the server terminal.')
    finally:
        RUN_LOCK.release()
