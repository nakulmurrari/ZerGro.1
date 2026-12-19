import {
  DATASET_RECORDS,
  PRODUCT_CATALOG,
  SIMULATION_START_DATE,
} from '../data/storeDataset';
import {
  FreshnessRiskLevel,
  LiveSkuState,
  OptimizationAction,
  ProductId,
  SimulationControls,
  StoreId,
  StoreKpis,
  StoreSkuRecord,
  VisualStatus,
  WeatherCondition,
} from '../types/twin';

export const DEFAULT_CONTROLS: SimulationControls = {
  simulationDate: SIMULATION_START_DATE,
  dayOffset: 0,
  demandMultiplier: 1.0,
  weather: 'warm_32',
  deliveryDelayDays: 0,
  stockOverrides: {},
};

const WEATHER_DEMAND_FACTOR: Record<WeatherCondition, number> = {
  cool_18: 0.92,
  mild_24: 0.97,
  warm_32: 1.0, // Dataset baseline temperature: 32°C
  heatwave_38: 1.14,
};

const WEATHER_FRESHNESS_PENALTY: Record<WeatherCondition, number> = {
  cool_18: -8, // Improves freshness
  mild_24: -3,
  warm_32: 0,
  heatwave_38: 12, // Heatwave accelerates spoilage
};

export function addDaysToIso(isoDate: string, days: number): string {
  const base = new Date(`${isoDate}T00:00:00Z`).getTime();
  return new Date(base + days * 86400000).toISOString().slice(0, 10);
}

function mapVisualStatus(
  inventory: number,
  freshnessRisk: FreshnessRiskLevel,
  expectedStockout: number,
  expectedWaste: number,
): VisualStatus {
  if (
    inventory <= 0 ||
    freshnessRisk === 'No Stock' ||
    freshnessRisk === 'Critical' ||
    expectedWaste > 0 ||
    expectedStockout >= 15
  ) {
    return 'critical';
  }
  if (
    freshnessRisk === 'High' ||
    freshnessRisk === 'Moderate' ||
    expectedStockout > 0
  ) {
    return 'warning';
  }
  return 'healthy';
}

export function computeLiveStoreStates(
  controls: SimulationControls,
  actions: OptimizationAction[],
  datasetRecords: readonly StoreSkuRecord[] = DATASET_RECORDS,
): Record<StoreId, LiveSkuState[]> {
  const isBaseline =
    controls.dayOffset === 0 &&
    controls.demandMultiplier === 1.0 &&
    controls.weather === 'warm_32' &&
    controls.deliveryDelayDays === 0 &&
    Object.keys(controls.stockOverrides).length === 0 &&
    actions.every((a) => a.executionStatus === 'Not Executed');

  const result: Record<StoreId, LiveSkuState[]> = {
    S001: [],
    S002: [],
    S003: [],
    S004: [],
  };

  for (const rec of datasetRecords) {
    const catalog = PRODUCT_CATALOG[rec.productId];
    const overrideKey = `${rec.storeId}:${rec.productId}`;
    const hasOverride = Object.prototype.hasOwnProperty.call(
      controls.stockOverrides,
      overrideKey,
    );

    if (isBaseline) {
      const visualStatus = mapVisualStatus(
        rec.inventory,
        rec.freshnessRisk,
        rec.expectedStockout,
        rec.expectedWaste,
      );
      result[rec.storeId].push({
        ...catalog,
        storeId: rec.storeId,
        inventory: rec.inventory,
        freshnessPct: rec.freshnessPct,
        nearExpiry: rec.nearExpiry,
        freshnessRisk: rec.freshnessRisk,
        predictedDemand: rec.predictedDemand,
        historicalAverage: rec.historicalAverage,
        expectedStockout: rec.expectedStockout,
        expectedWaste: rec.expectedWaste,
        excessInventory: rec.excessInventory,
        coverageDays: rec.coverageDays,
        riskTypes: rec.riskTypes,
        recommendedOrderQty: rec.recommendedOrderQty,
        arrivalDate: addDaysToIso(rec.arrivalDate, controls.deliveryDelayDays),
        leadTimeDays: rec.leadTimeDays + controls.deliveryDelayDays,
        purchaseCostInr: rec.purchaseCostInr,
        markdownDiscountPct: 0,
        effectivePriceInr: catalog.retailPriceInr,
        visualStatus,
        isStockAdjusted: false,
      });
      continue;
    }

    // Dynamic simulation mode
    const storeActions = actions.filter(
      (a) => a.executionStatus === 'Executed' && (a.storeId === rec.storeId || a.targetStoreId === rec.storeId),
    );

    let inventory = hasOverride ? controls.stockOverrides[overrideKey] : rec.inventory;
    let markdownDiscountPct = 0;

    // Apply executed actions
    for (const act of storeActions) {
      if (act.productId !== rec.productId) continue;
      if (act.type === 'Replenishment' && act.storeId === rec.storeId) {
        inventory += act.quantity;
      } else if (act.type === 'Transfer') {
        if (act.storeId === rec.storeId) inventory = Math.max(0, inventory - act.quantity);
        if (act.targetStoreId === rec.storeId) inventory += act.quantity;
      } else if (act.type === 'Markdown' && act.storeId === rec.storeId) {
        markdownDiscountPct = Math.max(markdownDiscountPct, act.discountPct ?? 0);
      }
    }

    const weatherFactor = WEATHER_DEMAND_FACTOR[controls.weather];
    const markdownLift = markdownDiscountPct >= 30 ? 1.4 : markdownDiscountPct >= 15 ? 1.22 : 1.0;
    const predictedDemand = Math.max(
      1,
      Math.round(rec.predictedDemand * controls.demandMultiplier * weatherFactor * markdownLift),
    );

    // Simulate daily consumption if day advanced
    if (controls.dayOffset > 0 && !hasOverride) {
      inventory = Math.max(0, inventory - Math.round(predictedDemand * 0.45 * controls.dayOffset));
    }

    const freshnessPenalty =
      WEATHER_FRESHNESS_PENALTY[controls.weather] + controls.dayOffset * 12;

    const baseFreshness = rec.freshnessPct ?? (inventory > 0 ? 85 : null);
    const freshnessPct =
      inventory <= 0 || baseFreshness === null
        ? null
        : Math.max(5, Math.min(100, Number((baseFreshness - freshnessPenalty).toFixed(1))));

    const nearExpiry =
      inventory <= 0
        ? 0
        : freshnessPct !== null && freshnessPct <= 50
          ? Math.min(inventory, Math.max(rec.nearExpiry, Math.round(inventory * 0.6)))
          : 0;

    let freshnessRisk: FreshnessRiskLevel = rec.freshnessRisk;
    if (inventory <= 0) freshnessRisk = 'No Stock';
    else if (freshnessPct !== null && freshnessPct < 35) freshnessRisk = 'Critical';
    else if (freshnessPct !== null && freshnessPct <= 50) freshnessRisk = 'High';
    else if (freshnessPct !== null && freshnessPct <= 65) freshnessRisk = 'Moderate';
    else freshnessRisk = 'Low';

    const coverageDays = Number((inventory / Math.max(1, predictedDemand)).toFixed(2));
    const expectedStockout = Math.max(0, predictedDemand - inventory);

    // Markdown reduces expected waste
    const rawWaste =
      freshnessPct !== null && freshnessPct < 40 && inventory > predictedDemand
        ? Math.max(0, inventory - predictedDemand)
        : 0;
    const expectedWaste =
      markdownDiscountPct > 0
        ? Math.max(0, Math.round(rawWaste * (1 - markdownDiscountPct / 100 * 1.6)))
        : rawWaste;

    const excessInventory = Math.max(0, inventory - predictedDemand * 2);

    const riskParts: string[] = [];
    if (expectedWaste > 0) riskParts.push('Urgent Waste Risk');
    if (expectedStockout > 0) riskParts.push('Stockout Risk');
    if (excessInventory > 0) riskParts.push('Excess Inventory');
    const riskTypes = riskParts.length > 0 ? riskParts.join(', ') : 'Healthy Inventory';

    const visualStatus = mapVisualStatus(
      inventory,
      freshnessRisk,
      expectedStockout,
      expectedWaste,
    );

    const effectivePriceInr = Number(
      (catalog.retailPriceInr * (1 - markdownDiscountPct / 100)).toFixed(2),
    );

    result[rec.storeId].push({
      ...catalog,
      storeId: rec.storeId,
      inventory,
      freshnessPct,
      nearExpiry,
      freshnessRisk,
      predictedDemand,
      historicalAverage: rec.historicalAverage,
      expectedStockout,
      expectedWaste,
      excessInventory,
      coverageDays,
      riskTypes,
      recommendedOrderQty: rec.recommendedOrderQty,
      arrivalDate: addDaysToIso(rec.arrivalDate, controls.deliveryDelayDays + controls.dayOffset),
      leadTimeDays: rec.leadTimeDays + controls.deliveryDelayDays,
      purchaseCostInr: rec.purchaseCostInr,
      markdownDiscountPct,
      effectivePriceInr,
      visualStatus,
      isStockAdjusted: hasOverride,
    });
  }

  return result;
}

export function computeKpisForItems(
  items: LiveSkuState[],
  actions: OptimizationAction[],
): StoreKpis {
  const totalInventory = items.reduce((sum, i) => sum + i.inventory, 0);
  const predictedDemand = items.reduce((sum, i) => sum + i.predictedDemand, 0);
  const nearExpiryUnits = items.reduce((sum, i) => sum + i.nearExpiry, 0);
  const expectedWasteUnits = items.reduce((sum, i) => sum + i.expectedWaste, 0);
  const expectedStockoutUnits = items.reduce((sum, i) => sum + i.expectedStockout, 0);

  const pendingActionsCount = actions.filter((a) => a.approvalStatus === 'Pending').length;
  const executedActionsCount = actions.filter((a) => a.executionStatus === 'Executed').length;
  const expectedProfitImpactInr = actions
    .filter((a) => a.approvalStatus !== 'Rejected')
    .reduce((sum, a) => sum + a.expectedProfitChangeInr, 0);

  return {
    totalInventory,
    predictedDemand,
    nearExpiryUnits,
    expectedWasteUnits,
    expectedStockoutUnits,
    pendingActionsCount,
    executedActionsCount,
    expectedProfitImpactInr: Number(expectedProfitImpactInr.toFixed(1)),
    healthyCount: items.filter((i) => i.visualStatus === 'healthy').length,
    warningCount: items.filter((i) => i.visualStatus === 'warning').length,
    criticalCount: items.filter((i) => i.visualStatus === 'critical').length,
  };
}

export function getProductById(
  items: LiveSkuState[],
  id: ProductId | null,
): LiveSkuState | null {
  if (!id) return null;
  return items.find((i) => i.id === id) ?? null;
}
