import { lazy, Suspense, useEffect, useState } from 'react';
import { ArrowLeft, LoaderCircle, RefreshCw } from 'lucide-react';
import { DATASET_RECORDS } from '../../../freshtwin-3d-retail-twin/src/data/storeDataset';
import type {
  StoreSkuRecord,
  TwinWeatherForecastDay,
} from '../../../freshtwin-3d-retail-twin/src/types/twin';
import { loadSimulationInventory } from '../../data/inventoryAdapter';
import { mergeTwinInventory } from '../../data/freshTwinAdapter';
import { loadPlannerWeatherForecast } from '../../data/weatherForecast';

const FreshTwinApp = lazy(
  () => import('../../../freshtwin-3d-retail-twin/src/App'),
);

interface WeatherContext {
  currentDate: string;
  forecast: TwinWeatherForecastDay[];
  source: 'live' | 'regional';
}

interface FreshTwinViewProps {
  onExit: () => void;
}

export function FreshTwinView({ onExit }: FreshTwinViewProps) {
  const [records, setRecords] = useState<StoreSkuRecord[] | null>(null);
  const [weatherContext, setWeatherContext] = useState<WeatherContext | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    const weatherRequest = loadPlannerWeatherForecast();
    void weatherRequest.then((snapshot) => {
      if (!active) return;
      setWeatherContext({
        currentDate: snapshot.currentDate,
        source: snapshot.source,
        forecast: snapshot.forecast.map((day) => ({
          isoDate: day.isoDate ?? snapshot.currentDate,
          day: day.day,
          date: day.date,
          condition: day.condition,
          tempHighC: day.tempHighC,
          tempLowC: day.tempLowC,
          precipChance: day.precipChance,
          humidityPct: day.humidityPct,
          windKmh: day.windKmh,
        })),
      });
    });

    Promise.all([loadSimulationInventory(), weatherRequest])
      .then(([snapshot]) => {
        const mergedRecords = mergeTwinInventory(snapshot.positions);
        if (!active) return;
        setRecords(mergedRecords);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setRecords(null);
        setError(
          cause instanceof Error
            ? cause.message
            : 'Could not load simulation inventory.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [retry]);

  if (records && weatherContext) {
    return (
      <div className="fresh-twin-viewport fixed inset-0 z-[60] bg-slate-200">
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center bg-slate-100 text-sm text-slate-700">
              Loading 3D store…
            </div>
          }
        >
          <FreshTwinApp
            datasetRecords={records}
            initialSimulationDate={weatherContext.currentDate}
            weatherForecast={weatherContext.forecast}
            weatherForecastSource={weatherContext.source}
            onExit={onExit}
          />
        </Suspense>
      </div>
    );
  }

  return (
    <main className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-100 p-4">
      <section className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-lg">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-teal-50 p-3 text-teal-800">
            <RefreshCw className={`h-5 w-5 ${loading ? 'animate-spin' : ''}`} />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">3D Retail Twin</h1>
            <p className="text-sm text-slate-600">
              {loading ? 'Connecting to the simulation inventory…' : 'Simulation data is unavailable.'}
            </p>
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
            {error}
          </p>
        )}

        <p className="text-sm text-slate-600">
          The supplied FreshTwin dataset covers stores S001–S004 and 10 products.
          Inventory is loaded from the Intelligence Engine when it is available.
        </p>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to ZERGRO
          </button>
          {!loading && (
            <>
              <button
                type="button"
                onClick={() => setRetry((value) => value + 1)}
                className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
              >
                Retry engine connection
              </button>
              <button
                type="button"
                onClick={() => {
                  setRecords(DATASET_RECORDS);
                }}
                disabled={!weatherContext}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Open demonstration data
              </button>
            </>
          )}
          {loading && <LoaderCircle className="h-5 w-5 animate-spin text-teal-700" aria-label="Loading" />}
        </div>
      </section>
    </main>
  );
}
