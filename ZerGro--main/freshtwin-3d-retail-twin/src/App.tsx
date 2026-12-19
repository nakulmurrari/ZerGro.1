/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BottomDock } from './components/BottomDock';
import { HoverTooltip } from './components/HoverTooltip';
import { KpiStrip } from './components/KpiStrip';
import { DrawerTab, TopBar } from './components/TopBar';
import { TwinDrawer } from './components/TwinDrawer';
import {
  DATASET_RECORDS,
  INITIAL_ACTIONS,
} from './data/storeDataset';
import {
  addDaysToIso,
  computeKpisForItems,
  computeLiveStoreStates,
  DEFAULT_CONTROLS,
} from './services/twinEngine';
import { SupermarketSceneController } from './three/SupermarketScene';
import {
  CameraZone,
  OptimizationAction,
  ProductId,
  SimulationControls,
  StoreSkuRecord,
  StoreId,
  TwinWeatherForecastDay,
  VisualStatus,
  WeatherCondition,
} from './types/twin';

interface FreshTwinAppProps {
  datasetRecords?: StoreSkuRecord[];
  initialSimulationDate?: string;
  weatherForecast?: TwinWeatherForecastDay[];
  weatherForecastSource?: 'live' | 'regional';
  onExit?: () => void;
}

function weatherForTemperature(tempC: number): WeatherCondition {
  if (tempC >= 36) return 'heatwave_38';
  if (tempC >= 29) return 'warm_32';
  if (tempC >= 22) return 'mild_24';
  return 'cool_18';
}

const ZONE_KEYS: Record<string, CameraZone> = {
  Digit1: 'overview',
  Digit2: 'produce',
  Digit3: 'dairy',
  Digit4: 'bakery',
  Digit5: 'checkout',
  Digit6: 'warehouse',
};

export default function App({
  datasetRecords = DATASET_RECORDS,
  initialSimulationDate,
  weatherForecast = [],
  weatherForecastSource = 'regional',
  onExit,
}: FreshTwinAppProps) {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneControllerRef = useRef<SupermarketSceneController | null>(null);

  const [storeId, setStoreId] = useState<StoreId>('S001');
  const initialControls = useMemo<SimulationControls>(
    () => ({
      ...DEFAULT_CONTROLS,
      simulationDate: initialSimulationDate ?? DEFAULT_CONTROLS.simulationDate,
      weather: weatherForecast[0]
        ? weatherForTemperature(weatherForecast[0].tempHighC)
        : DEFAULT_CONTROLS.weather,
    }),
    [initialSimulationDate, weatherForecast],
  );
  const [controls, setControls] = useState<SimulationControls>(initialControls);
  const [actions, setActions] = useState<OptimizationAction[]>(INITIAL_ACTIONS);

  const [selectedProductId, setSelectedProductId] = useState<ProductId | null>(null);
  const [hoveredProductId, setHoveredProductId] = useState<ProductId | null>(null);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);

  const [activeTab, setActiveTab] = useState<DrawerTab | null>('product');
  const [activeZone, setActiveZone] = useState<CameraZone>('overview');
  const [riskFilter, setRiskFilter] = useState<'all' | VisualStatus>('all');
  const [hudHidden, setHudHidden] = useState(false);

  const [xrSupported, setXrSupported] = useState(false);
  const [xrActive, setXrActive] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  const allStoreStates = useMemo(
    () => computeLiveStoreStates(controls, actions, datasetRecords),
    [controls, actions, datasetRecords],
  );

  const storeItems = allStoreStates[storeId];

  const chainItems = useMemo(
    () => [
      ...allStoreStates.S001,
      ...allStoreStates.S002,
      ...allStoreStates.S003,
      ...allStoreStates.S004,
    ],
    [allStoreStates],
  );

  const storeKpis = useMemo(
    () =>
      computeKpisForItems(
        storeItems,
        actions.filter((a) => a.storeId === storeId || a.targetStoreId === storeId),
      ),
    [storeItems, actions, storeId],
  );

  const chainKpis = useMemo(
    () => computeKpisForItems(chainItems, actions),
    [chainItems, actions],
  );

  const selectedItem = useMemo(
    () => storeItems.find((i) => i.id === selectedProductId) ?? null,
    [storeItems, selectedProductId],
  );

  const hoveredItem = useMemo(
    () => storeItems.find((i) => i.id === hoveredProductId) ?? null,
    [storeItems, hoveredProductId],
  );

  // Mount Three.js scene once
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const initial = computeLiveStoreStates(DEFAULT_CONTROLS, INITIAL_ACTIONS, datasetRecords).S001;
    const controller = new SupermarketSceneController(container, initial, {
      onSelectProduct: (id) => {
        setSelectedProductId(id);
        if (id) {
          setActiveTab('product');
          setHudHidden(false);
        }
      },
      onHoverProduct: (id, pos) => {
        setHoveredProductId(id);
        setHoverPos(pos ?? null);
      },
      onXrSupportDetected: (supported) => setXrSupported(supported),
      onXrSessionChange: (active) => setXrActive(active),
      onContextLost: (lost) => setContextLost(lost),
    });

    sceneControllerRef.current = controller;

    return () => {
      controller.dispose();
      sceneControllerRef.current = null;
    };
  }, [datasetRecords]);

  // Sync live store state & weather lighting into 3D scene
  useEffect(() => {
    const ctrl = sceneControllerRef.current;
    if (!ctrl) return;
    ctrl.updateInventoryVisuals(storeItems);
    ctrl.setWeatherAtmosphere(controls.weather);
  }, [storeItems, controls.weather]);

  useEffect(() => {
    sceneControllerRef.current?.setRiskFilter(riskFilter);
  }, [riskFilter]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }

      if (e.code === 'KeyH') {
        setHudHidden((prev) => !prev);
      } else if (e.code === 'Escape') {
        sceneControllerRef.current?.selectProduct(null);
        setSelectedProductId(null);
      } else if (ZONE_KEYS[e.code]) {
        const zone = ZONE_KEYS[e.code];
        setActiveZone(zone);
        sceneControllerRef.current?.focusZone(zone);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSelectZone = useCallback((zone: CameraZone) => {
    setActiveZone(zone);
    sceneControllerRef.current?.focusZone(zone);
  }, []);

  const handleSelectProduct = useCallback((id: ProductId) => {
    sceneControllerRef.current?.selectProduct(id);
  }, []);

  const handleFocusProduct = useCallback((id: ProductId) => {
    sceneControllerRef.current?.focusProduct(id);
  }, []);

  const handleSelectTab = useCallback((tab: DrawerTab) => {
    setActiveTab((prev) => (prev === tab ? null : tab));
  }, []);

  const handleAdvanceDay = useCallback(() => {
    setControls((prev) => {
      const nextOffset = prev.dayOffset + 1;
      return {
        ...prev,
        dayOffset: nextOffset,
        simulationDate: addDaysToIso(prev.simulationDate, 1),
      };
    });
  }, []);

  const handleResetAll = useCallback(() => {
    setControls(initialControls);
    setActions(INITIAL_ACTIONS);
  }, [initialControls]);

  const handleApproveAction = useCallback((actionId: string) => {
    setActions((prev) =>
      prev.map((a) => (a.id === actionId ? { ...a, approvalStatus: 'Approved' } : a)),
    );
  }, []);

  const handleRejectAction = useCallback((actionId: string) => {
    setActions((prev) =>
      prev.map((a) => (a.id === actionId ? { ...a, approvalStatus: 'Rejected' } : a)),
    );
  }, []);

  const handleExecuteAction = useCallback((actionId: string) => {
    setActions((prev) =>
      prev.map((a) =>
        a.id === actionId
          ? { ...a, approvalStatus: 'Approved', executionStatus: 'Executed' }
          : a,
      ),
    );
  }, []);

  const handleExecuteAllStore = useCallback((targetStoreId: StoreId) => {
    setActions((prev) =>
      prev.map((a) =>
        a.storeId === targetStoreId && a.approvalStatus !== 'Rejected'
          ? { ...a, approvalStatus: 'Approved', executionStatus: 'Executed' }
          : a,
      ),
    );
  }, []);

  const handleToggleXr = useCallback(() => {
    sceneControllerRef.current?.toggleXRSession().catch(() => {
      // Ignore declined XR session
    });
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden bg-slate-200">
      <div
        ref={canvasMountRef}
        className="fixed inset-0 w-full h-full z-0"
        aria-label="3D Supermarket Digital Twin"
      />

      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/90 text-white p-6">
          <div className="max-w-md bg-slate-800 border border-slate-700 rounded-xl p-6 text-center space-y-2">
            <h2 className="text-base font-bold">3D Viewport Paused</h2>
            <p className="text-xs text-slate-300">
              WebGL context was interrupted. Waiting for GPU restoration or reload to continue.
            </p>
          </div>
        </div>
      )}

      <TopBar
        activeStore={storeId}
        onSelectStore={setStoreId}
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        hudHidden={hudHidden}
        onToggleHud={() => setHudHidden((prev) => !prev)}
        xrSupported={xrSupported}
        xrActive={xrActive}
        onToggleXr={handleToggleXr}
        pendingCount={chainKpis.pendingActionsCount}
        onExit={onExit}
      />

      {!hudHidden && (
        <>
          <KpiStrip
            storeId={storeId}
            storeKpis={storeKpis}
            chainKpis={chainKpis}
            weather={controls.weather}
            weatherForecast={
              weatherForecast.length
                ? weatherForecast[Math.min(controls.dayOffset, weatherForecast.length - 1)]
                : undefined
            }
            demandMultiplier={controls.demandMultiplier}
            simulationDate={controls.simulationDate}
          />

          <TwinDrawer
            activeTab={activeTab}
            onClose={() => setActiveTab(null)}
            storeId={storeId}
            items={storeItems}
            selectedItem={selectedItem}
            onSelectProduct={handleSelectProduct}
            onFocusProduct={handleFocusProduct}
            controls={controls}
            weatherForecast={weatherForecast}
            weatherForecastSource={weatherForecastSource}
            onUpdateControls={setControls}
            onAdvanceDay={handleAdvanceDay}
            onResetAll={handleResetAll}
            actions={actions}
            onApproveAction={handleApproveAction}
            onRejectAction={handleRejectAction}
            onExecuteAction={handleExecuteAction}
            onExecuteAllStore={handleExecuteAllStore}
          />

          <BottomDock
            activeZone={activeZone}
            onSelectZone={handleSelectZone}
            riskFilter={riskFilter}
            onSelectRiskFilter={setRiskFilter}
            counts={{
              healthy: storeKpis.healthyCount,
              warning: storeKpis.warningCount,
              critical: storeKpis.criticalCount,
            }}
          />

          <HoverTooltip item={hoveredItem} pos={hoverPos} />
        </>
      )}
    </div>
  );
}
