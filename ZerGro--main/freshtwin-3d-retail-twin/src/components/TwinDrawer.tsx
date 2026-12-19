import { useState } from 'react';
import {
  ArrowLeftRight,
  CalendarPlus,
  Check,
  CheckCheck,
  CloudSun,
  Crosshair,
  Flame,
  Minus,
  PackageCheck,
  Plus,
  RotateCcw,
  Snowflake,
  Sun,
  Tag,
  X,
} from 'lucide-react';
import { MODEL_MAE, MODEL_WAPE_PCT } from '../data/storeDataset';
import {
  ActionType,
  LiveSkuState,
  OptimizationAction,
  ProductId,
  SimulationControls,
  StoreId,
  TwinWeatherForecastDay,
  WeatherCondition,
} from '../types/twin';
import { StatusIndicator } from './StatusIndicator';
import { DrawerTab } from './TopBar';

interface TwinDrawerProps {
  activeTab: DrawerTab | null;
  onClose: () => void;
  storeId: StoreId;
  items: LiveSkuState[];
  selectedItem: LiveSkuState | null;
  onSelectProduct: (id: ProductId) => void;
  onFocusProduct: (id: ProductId) => void;
  controls: SimulationControls;
  weatherForecast: TwinWeatherForecastDay[];
  weatherForecastSource: 'live' | 'regional';
  onUpdateControls: (updater: (prev: SimulationControls) => SimulationControls) => void;
  onAdvanceDay: () => void;
  onResetAll: () => void;
  actions: OptimizationAction[];
  onApproveAction: (actionId: string) => void;
  onRejectAction: (actionId: string) => void;
  onExecuteAction: (actionId: string) => void;
  onExecuteAllStore: (storeId: StoreId) => void;
}

const WEATHER_CARDS: Array<{
  id: WeatherCondition;
  label: string;
  hint: string;
  Icon: typeof Sun;
}> = [
  { id: 'cool_18', label: '18°C Cool', hint: 'Slower spoilage', Icon: Snowflake },
  { id: 'mild_24', label: '24°C Mild', hint: 'Balanced shelf life', Icon: CloudSun },
  { id: 'warm_32', label: '32°C Warm', hint: 'Warm-weather scenario', Icon: Sun },
  { id: 'heatwave_38', label: '38°C Heatwave', hint: '+14% demand, faster expiry', Icon: Flame },
];

export function TwinDrawer({
  activeTab,
  onClose,
  storeId,
  items,
  selectedItem,
  onSelectProduct,
  onFocusProduct,
  controls,
  weatherForecast,
  weatherForecastSource,
  onUpdateControls,
  onAdvanceDay,
  onResetAll,
  actions,
  onApproveAction,
  onRejectAction,
  onExecuteAction,
  onExecuteAllStore,
}: TwinDrawerProps) {
  const [actionScope, setActionScope] = useState<'store' | 'all'>('store');
  const [actionTypeFilter, setActionTypeFilter] = useState<'All' | ActionType>('All');
  const [actionSearch, setActionSearch] = useState('');

  if (!activeTab) return null;

  const setProductStock = (productId: ProductId, nextQty: number) => {
    const key = `${storeId}:${productId}`;
    onUpdateControls((prev) => ({
      ...prev,
      stockOverrides: {
        ...prev.stockOverrides,
        [key]: Math.max(0, Math.round(nextQty)),
      },
    }));
  };

  const resetProductOverride = (productId: ProductId) => {
    const key = `${storeId}:${productId}`;
    onUpdateControls((prev) => {
      const next = { ...prev.stockOverrides };
      delete next[key];
      return { ...prev, stockOverrides: next };
    });
  };

  const itemActions = selectedItem
    ? actions.filter(
        (a) =>
          a.productId === selectedItem.id &&
          (a.storeId === storeId || a.targetStoreId === storeId),
      )
    : [];

  const filteredActions = actions.filter((a) => {
    if (actionScope === 'store' && a.storeId !== storeId && a.targetStoreId !== storeId) {
      return false;
    }
    if (actionTypeFilter !== 'All' && a.type !== actionTypeFilter) {
      return false;
    }
    if (actionSearch.trim()) {
      const q = actionSearch.toLowerCase();
      return (
        a.productName.toLowerCase().includes(q) ||
        a.productId.toLowerCase().includes(q) ||
        a.storeId.toLowerCase().includes(q) ||
        a.actionCode.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const storePendingCount = actions.filter(
    (a) =>
      a.storeId === storeId &&
      a.executionStatus === 'Not Executed' &&
      a.approvalStatus !== 'Rejected',
  ).length;

  return (
    <aside
      aria-label="Digital Twin Inspector and Controls"
      className="fixed top-16 right-4 bottom-24 z-20 w-[375px] max-w-[calc(100vw-2rem)] bg-white/95 border border-slate-200 rounded-xl shadow-lg flex flex-col overflow-hidden pointer-events-auto"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-slate-950 truncate">
            {activeTab === 'product' && 'Product Inspector'}
            {activeTab === 'simulate' && 'What-If Simulator'}
            {activeTab === 'actions' && 'Optimization Actions'}
          </h2>
          <p className="text-[11px] text-slate-500 font-mono-tabular truncate">
            Store {storeId} · {controls.simulationDate} · Model WAPE {MODEL_WAPE_PCT}%
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close panel"
          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-md transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto thin-scroll p-4 space-y-4">
        {/* TAB 1: PRODUCTS */}
        {activeTab === 'product' && (
          <>
            {selectedItem ? (
              <div className="space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-mono-tabular text-slate-500">
                      {selectedItem.id} · {selectedItem.storeId} · {selectedItem.sectionLabel}
                    </div>
                    <h3 className="text-base font-bold text-slate-950 mt-0.5">
                      {selectedItem.name}
                    </h3>
                    <div className="text-xs text-slate-600 font-mono-tabular mt-0.5">
                      Price ₹{selectedItem.effectivePriceInr.toFixed(2)}
                      {selectedItem.markdownDiscountPct > 0 && (
                        <span className="ml-1.5 text-green-700 font-semibold">
                          ({selectedItem.markdownDiscountPct}% off)
                        </span>
                      )}
                      <span className="mx-1.5">·</span>
                      <span>Cost ₹{selectedItem.unitCostInr}</span>
                    </div>
                  </div>
                  <StatusIndicator
                    status={selectedItem.visualStatus}
                    labelOverride={selectedItem.freshnessRisk}
                  />
                </div>

                {/* Clean 6-metric Grid */}
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                  <div className="p-2.5 bg-slate-50 border border-slate-200/80 rounded-lg">
                    <div className="text-[11px] text-slate-500">Current Stock</div>
                    <div className="text-sm font-bold text-slate-950 font-mono-tabular">
                      {selectedItem.inventory} units
                    </div>
                  </div>
                  <div className="p-2.5 bg-slate-50 border border-slate-200/80 rounded-lg">
                    <div className="text-[11px] text-slate-500">Freshness</div>
                    <div className="text-sm font-bold text-slate-950 font-mono-tabular">
                      {selectedItem.freshnessPct !== null
                        ? `${selectedItem.freshnessPct}%`
                        : 'No Stock'}
                    </div>
                  </div>
                  <div className="p-2.5 bg-slate-50 border border-slate-200/80 rounded-lg">
                    <div className="text-[11px] text-slate-500">Predicted Demand</div>
                    <div className="text-sm font-bold text-slate-950 font-mono-tabular">
                      {selectedItem.predictedDemand}u{' '}
                      <span className="text-[10px] font-normal text-slate-500">
                        (avg {selectedItem.historicalAverage})
                      </span>
                    </div>
                  </div>
                  <div className="p-2.5 bg-slate-50 border border-slate-200/80 rounded-lg">
                    <div className="text-[11px] text-slate-500">Stock Coverage</div>
                    <div className="text-sm font-bold text-slate-950 font-mono-tabular">
                      {selectedItem.coverageDays} days
                    </div>
                  </div>
                  <div className="p-2.5 bg-slate-50 border border-slate-200/80 rounded-lg">
                    <div className="text-[11px] text-slate-500">Expected Stockout</div>
                    <div
                      className={`text-sm font-bold font-mono-tabular ${
                        selectedItem.expectedStockout > 0 ? 'text-red-700' : 'text-emerald-700'
                      }`}
                    >
                      {selectedItem.expectedStockout} units
                    </div>
                  </div>
                  <div className="p-2.5 bg-slate-50 border border-slate-200/80 rounded-lg">
                    <div className="text-[11px] text-slate-500">Expected Waste</div>
                    <div
                      className={`text-sm font-bold font-mono-tabular ${
                        selectedItem.expectedWaste > 0 ? 'text-red-700' : 'text-emerald-700'
                      }`}
                    >
                      {selectedItem.expectedWaste} units
                    </div>
                  </div>
                </div>

                {/* Risk Summary Line */}
                <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 flex items-center justify-between gap-2">
                  <span>
                    <span className="font-semibold">Status:</span> {selectedItem.riskTypes}
                  </span>
                  <button
                    type="button"
                    onClick={() => onFocusProduct(selectedItem.id)}
                    className="inline-flex items-center gap-1 text-green-700 font-semibold hover:underline shrink-0"
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    <span>Focus</span>
                  </button>
                </div>

                {/* Interactive Stock Adjuster */}
                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="product-stock-slider"
                      className="text-xs font-semibold text-slate-800"
                    >
                      Adjust Store Stock
                    </label>
                    {selectedItem.isStockAdjusted && (
                      <button
                        type="button"
                        onClick={() => resetProductOverride(selectedItem.id)}
                        className="text-[11px] font-semibold text-green-700 hover:underline"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setProductStock(selectedItem.id, selectedItem.inventory - 10)
                      }
                      className="p-1.5 border border-slate-200 rounded-md hover:bg-slate-100 text-slate-700"
                      aria-label="Decrease stock by 10"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      id="product-stock-slider"
                      type="range"
                      min={0}
                      max={selectedItem.maxCapacity}
                      value={Math.min(selectedItem.maxCapacity, selectedItem.inventory)}
                      onChange={(e) =>
                        setProductStock(selectedItem.id, Number(e.target.value))
                      }
                      className="flex-1 accent-green-700"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setProductStock(selectedItem.id, selectedItem.inventory + 10)
                      }
                      className="p-1.5 border border-slate-200 rounded-md hover:bg-slate-100 text-slate-700"
                      aria-label="Increase stock by 10"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Contextual Recommended Actions for Selected Item */}
                {itemActions.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 space-y-2">
                    <div className="text-xs font-semibold text-slate-800">
                      Recommended Actions for {selectedItem.name}
                    </div>
                    {itemActions.map((act) => (
                      <div
                        key={act.id}
                        className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
                          <span>
                            {act.type}
                            {act.type === 'Transfer'
                              ? ` (${act.storeId} → ${act.targetStoreId})`
                              : act.discountPct
                                ? ` (-${act.discountPct}%)`
                                : ` (+${act.quantity}u)`}
                          </span>
                          <span className="font-mono-tabular text-green-700">
                            +₹{act.expectedProfitChangeInr}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-tabular">
                          {act.actionCode}
                          {act.costInr > 0 && ` · ₹${act.costInr.toLocaleString()}`}
                          {act.arrivalDate && ` · ETA ${act.arrivalDate}`}
                        </div>
                        <div className="flex items-center gap-2 pt-1">
                          {act.executionStatus === 'Executed' ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                              <Check className="w-3.5 h-3.5" />
                              Executed
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onExecuteAction(act.id)}
                              className="px-2.5 py-1 text-xs font-semibold text-white bg-green-700 hover:bg-green-800 rounded-md transition-colors"
                            >
                              Approve & Execute
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
                Click any product crate or shelf in the 3D supermarket—or select one from the list below—to inspect freshness, stock coverage, and recommendations.
              </div>
            )}

            {/* All 10 Store Products List */}
            <div className="pt-2 border-t border-slate-200 space-y-2">
              <div className="text-xs font-semibold text-slate-800">
                Store {storeId} Products (10)
              </div>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                {items.map((item) => {
                  const isSel = selectedItem?.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectProduct(item.id);
                        onFocusProduct(item.id);
                      }}
                      className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors ${
                        isSel ? 'bg-green-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {item.name} ({item.id})
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-tabular">
                          {item.inventory}u stock · {item.predictedDemand}u demand
                        </div>
                      </div>
                      <StatusIndicator
                        status={item.visualStatus}
                        labelOverride={item.freshnessRisk}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* TAB 2: SIMULATE */}
        {activeTab === 'simulate' && (
          <div className="space-y-4">
            {/* Day Simulation */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">
                  Simulation Date
                </span>
                <span className="text-xs font-bold font-mono-tabular text-slate-950">
                  {controls.simulationDate}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Advance the day to simulate demand consumption and freshness decay across all 4 stores.
              </p>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={onAdvanceDay}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-green-800 hover:bg-green-900 rounded-md transition-colors"
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  <span>Advance Day (+1)</span>
                </button>
                <button
                  type="button"
                  onClick={onResetAll}
                  className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {weatherForecast.length > 0 && (
              <section className="space-y-2 border-t border-slate-100 pt-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-800">
                    5-Day Weather Forecast
                  </h3>
                  <span className="text-[10px] text-slate-500">
                    {weatherForecastSource === 'live' ? 'Live forecast' : 'Regional estimate'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {weatherForecast.map((day) => (
                    <div
                      key={day.isoDate}
                      className="rounded-md border border-green-100 bg-green-50/60 p-2"
                    >
                      <div className="flex items-center justify-between gap-1 text-[10px] font-semibold text-slate-800">
                        <span>{day.day} · {day.date}</span>
                        <span>{day.tempHighC}° / {day.tempLowC}°</span>
                      </div>
                      <p className="mt-1 text-[10px] text-slate-600">{day.condition}</p>
                      <p className="text-[10px] text-slate-500">
                        Rain {day.precipChance}% · Humidity {day.humidityPct}%
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Customer Demand */}
            <div className="space-y-1.5 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="sim-demand-mult"
                  className="text-xs font-semibold text-slate-800"
                >
                  Customer Demand
                </label>
                <span className="text-xs font-bold font-mono-tabular text-green-700">
                  {controls.demandMultiplier.toFixed(2)}x
                </span>
              </div>
              <input
                id="sim-demand-mult"
                type="range"
                min={0.5}
                max={2.0}
                step={0.05}
                value={controls.demandMultiplier}
                onChange={(e) =>
                  onUpdateControls((prev) => ({
                    ...prev,
                    demandMultiplier: Number(e.target.value),
                  }))
                }
                className="w-full accent-green-700"
              />
              <div className="flex justify-between text-[11px] text-slate-400 font-mono-tabular">
                <span>0.50x Quiet</span>
                <span>1.00x Normal</span>
                <span>2.00x Rush</span>
              </div>
            </div>

            {/* Temperature / Weather */}
            <div className="space-y-1.5 pt-2 border-t border-slate-100">
              <div className="text-xs font-semibold text-slate-800">
                Scenario Temperature & Weather
              </div>
              <div className="grid grid-cols-2 gap-2">
                {WEATHER_CARDS.map(({ id, label, hint, Icon }) => {
                  const active = controls.weather === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() =>
                        onUpdateControls((prev) => ({ ...prev, weather: id }))
                      }
                      className={`p-2 rounded-lg border text-left transition-colors ${
                        active
                          ? 'bg-green-800 text-white border-green-800'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-semibold">
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{label}</span>
                      </div>
                      <div
                        className={`text-[10px] mt-0.5 ${
                          active ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {hint}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Delivery Delay */}
            <div className="space-y-1.5 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="sim-delay-days"
                  className="text-xs font-semibold text-slate-800"
                >
                  Supplier Delivery Delay
                </label>
                <span className="text-xs font-bold font-mono-tabular text-amber-700">
                  +{controls.deliveryDelayDays} days
                </span>
              </div>
              <input
                id="sim-delay-days"
                type="range"
                min={0}
                max={3}
                step={1}
                value={controls.deliveryDelayDays}
                onChange={(e) =>
                  onUpdateControls((prev) => ({
                    ...prev,
                    deliveryDelayDays: Number(e.target.value),
                  }))
                }
                className="w-full accent-amber-600"
              />
            </div>

            <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500">
              Forecast model baseline: MAE {MODEL_MAE} · WAPE {MODEL_WAPE_PCT}%
            </div>
          </div>
        )}

        {/* TAB 3: ACTIONS (36 DATASET RECOMMENDATIONS) */}
        {activeTab === 'actions' && (
          <div className="space-y-3">
            {/* Execute All Banner */}
            {storePendingCount > 0 && (
              <button
                type="button"
                onClick={() => onExecuteAllStore(storeId)}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-green-700 hover:bg-green-800 rounded-lg transition-colors"
              >
                <CheckCheck className="w-4 h-4" />
                <span>Approve & Execute All {storeId} Actions ({storePendingCount})</span>
              </button>
            )}

            {/* Filters */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                  <button
                    type="button"
                    onClick={() => setActionScope('store')}
                    className={`px-2 py-1 text-[11px] font-semibold rounded ${
                      actionScope === 'store'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    {storeId} Only
                  </button>
                  <button
                    type="button"
                    onClick={() => setActionScope('all')}
                    className={`px-2 py-1 text-[11px] font-semibold rounded ${
                      actionScope === 'all'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    All 4 Stores (36)
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1 overflow-x-auto">
                {(['All', 'Replenishment', 'Markdown', 'Transfer'] as const).map(
                  (t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setActionTypeFilter(t)}
                      className={`px-2 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap ${
                        actionTypeFilter === t
                          ? 'bg-green-800 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {t}
                    </button>
                  ),
                )}
              </div>

              <input
                type="search"
                value={actionSearch}
                onChange={(e) => setActionSearch(e.target.value)}
                placeholder="Search action ID, store, or product..."
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-green-600"
              />
            </div>

            {/* Action Cards */}
            <div className="space-y-2.5">
              {filteredActions.map((act) => {
                const TypeIcon =
                  act.type === 'Replenishment'
                    ? PackageCheck
                    : act.type === 'Markdown'
                      ? Tag
                      : ArrowLeftRight;

                const isExecuted = act.executionStatus === 'Executed';
                const isRejected = act.approvalStatus === 'Rejected';

                return (
                  <div
                    key={act.id}
                    className={`p-3 rounded-lg border space-y-2 ${
                      isExecuted
                        ? 'bg-emerald-50/70 border-emerald-200'
                        : isRejected
                          ? 'bg-slate-50 border-slate-200 opacity-65'
                          : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-950">
                        <TypeIcon className="w-3.5 h-3.5 text-green-700 shrink-0" />
                        <span>
                          {act.productName} ({act.productId}) ·{' '}
                          {act.type === 'Transfer'
                            ? `${act.storeId} → ${act.targetStoreId}`
                            : act.storeId}
                        </span>
                      </span>
                      <span className="text-[11px] font-semibold text-slate-600">
                        {isExecuted ? 'Executed' : act.approvalStatus}
                      </span>
                    </div>

                    <div className="text-[11px] font-mono-tabular text-slate-500">
                      {act.actionCode}
                    </div>

                    <div className="text-xs font-mono-tabular text-slate-800">
                      {act.type === 'Markdown' ? (
                        <span>
                          Discount {act.discountPct}% · {act.quantity}u rescued
                        </span>
                      ) : (
                        <span>
                          {act.quantity} units
                          {act.costInr > 0 && ` · ₹${act.costInr.toLocaleString()}.00`}
                          {act.arrivalDate && ` · ETA ${act.arrivalDate}`}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 pt-1 text-[11px] font-mono-tabular text-slate-600">
                      <div>
                        Profit: <span className="font-semibold text-slate-900">₹{act.expectedProfitChangeInr}</span>
                      </div>
                      <div>
                        Waste: <span className="font-semibold text-slate-900">-{act.wasteReductionUnits}u</span>
                      </div>
                      <div>
                        Stockout: <span className="font-semibold text-slate-900">-{act.stockoutReductionUnits}u</span>
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-500">{act.reason}</div>

                    {/* Approve / Reject / Execute Controls */}
                    {!isExecuted && !isRejected && (
                      <div className="flex items-center gap-1.5 pt-1">
                        {act.approvalStatus === 'Pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => onApproveAction(act.id)}
                              className="px-2.5 py-1 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => onRejectAction(act.id)}
                              className="px-2.5 py-1 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-md"
                            >
                              Reject
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => onExecuteAction(act.id)}
                          className="ml-auto px-2.5 py-1 text-xs font-semibold text-white bg-green-700 hover:bg-green-800 rounded-md"
                        >
                          Execute
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
