import { useState } from 'react';
import {
  StoreId,
  StoreKpis,
  TwinWeatherForecastDay,
  WeatherCondition,
} from '../types/twin';

interface KpiStripProps {
  storeId: StoreId;
  storeKpis: StoreKpis;
  chainKpis: StoreKpis;
  weather: WeatherCondition;
  weatherForecast?: TwinWeatherForecastDay;
  demandMultiplier: number;
  simulationDate: string;
}

const WEATHER_LABELS: Record<WeatherCondition, string> = {
  cool_18: '18°C Cool',
  mild_24: '24°C Mild',
  warm_32: '32°C Warm',
  heatwave_38: '38°C Heatwave',
};

export function KpiStrip({
  storeId,
  storeKpis,
  chainKpis,
  weather,
  weatherForecast,
  demandMultiplier,
  simulationDate,
}: KpiStripProps) {
  const [scope, setScope] = useState<'store' | 'chain'>('chain');
  const activeKpis = scope === 'store' ? storeKpis : chainKpis;

  return (
    <section
      aria-label="Inventory Summary"
      className="fixed top-16 left-4 z-20 max-w-[calc(100vw-2rem)] lg:max-w-[calc(100vw-420px)] bg-white/95 border border-slate-200 rounded-xl shadow-sm px-3.5 py-2.5 pointer-events-auto"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 pb-2 mb-2 border-b border-slate-100 text-xs">
        <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
          <button
            type="button"
            onClick={() => setScope('chain')}
            className={`px-2 py-0.5 text-[11px] font-semibold rounded transition-colors ${
              scope === 'chain' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All 4 Stores
          </button>
          <button
            type="button"
            onClick={() => setScope('store')}
            className={`px-2 py-0.5 text-[11px] font-semibold rounded transition-colors ${
              scope === 'store' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {storeId} Only
          </button>
        </div>

        <div className="flex items-center gap-2 font-mono-tabular text-[11px] text-slate-500 whitespace-nowrap">
          <span>{simulationDate}</span>
          <span aria-hidden="true">·</span>
          <span>
            {weatherForecast
              ? `${weatherForecast.tempHighC}°C ${weatherForecast.condition}`
              : WEATHER_LABELS[weather]}
          </span>
          <span aria-hidden="true">·</span>
          <span>Demand {demandMultiplier.toFixed(2)}x</span>
        </div>
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
        <div>
          <div className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
            Stock on Hand
          </div>
          <div className="text-sm font-bold text-slate-950 font-mono-tabular">
            {activeKpis.totalInventory.toLocaleString()}u
          </div>
        </div>

        <div>
          <div className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
            Predicted Demand
          </div>
          <div className="text-sm font-bold text-slate-950 font-mono-tabular">
            {activeKpis.predictedDemand.toLocaleString()}u
          </div>
        </div>

        <div>
          <div className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
            Near-Expiry
          </div>
          <div className="text-sm font-bold text-amber-700 font-mono-tabular">
            {activeKpis.nearExpiryUnits.toLocaleString()}u
          </div>
        </div>

        <div>
          <div className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
            Expected Waste
          </div>
          <div className="text-sm font-bold text-red-700 font-mono-tabular">
            {activeKpis.expectedWasteUnits.toLocaleString()}u
          </div>
        </div>

        <div>
          <div className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
            Stockouts
          </div>
          <div className="text-sm font-bold text-red-700 font-mono-tabular">
            {activeKpis.expectedStockoutUnits.toLocaleString()}u
          </div>
        </div>

        <div>
          <div className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
            Plan Profit Impact
          </div>
          <div className="text-sm font-bold text-green-700 font-mono-tabular">
            ₹{activeKpis.expectedProfitImpactInr.toLocaleString()}
          </div>
        </div>
      </div>
    </section>
  );
}
