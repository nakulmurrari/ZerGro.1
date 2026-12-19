export type StoreId = 'S001' | 'S002' | 'S003' | 'S004';

export type ProductId =
  | 'P001'
  | 'P002'
  | 'P003'
  | 'P004'
  | 'P005'
  | 'P006'
  | 'P007'
  | 'P008'
  | 'P009'
  | 'P010';

export type ProductCategory = 'produce' | 'dairy' | 'bakery';

export type VisualStatus = 'healthy' | 'warning' | 'critical';

export type FreshnessRiskLevel = 'Low' | 'Moderate' | 'High' | 'Critical' | 'No Stock';

export type WeatherCondition = 'cool_18' | 'mild_24' | 'warm_32' | 'heatwave_38';

export type CameraZone =
  | 'overview'
  | 'produce'
  | 'dairy'
  | 'bakery'
  | 'checkout'
  | 'warehouse';

export interface StoreInfo {
  id: StoreId;
  label: string;
  zoneName: string;
  leadTimeDays: number;
  etaDate: string;
}

export interface ProductCatalogEntry {
  id: ProductId;
  name: string;
  category: ProductCategory;
  sectionLabel: string;
  aisleLabel: string;
  retailPriceInr: number;
  unitCostInr: number;
  maxCapacity: number;
  baseShelfLifeDays: number;
  worldPos: [number, number, number];
  rotationY?: number;
}

export interface StoreSkuRecord {
  storeId: StoreId;
  productId: ProductId;
  // Demand Agent
  predictedDemand: number;
  historicalAverage: number;
  temperatureC: number;
  // Freshness Agent
  inventory: number;
  freshnessPct: number | null;
  nearExpiry: number;
  freshnessRisk: FreshnessRiskLevel;
  assessmentMethod: 'rule_based' | 'hybrid';
  // Inventory Risk Agent
  expectedStockout: number;
  expectedWaste: number;
  excessInventory: number;
  coverageDays: number;
  riskTypes: string;
  // Replenishment Agent
  recommendedOrderQty: number;
  arrivalDate: string;
  leadTimeDays: number;
  purchaseCostInr: number;
  // Markdown Agent
  markdownDiscountPct: number;
  markdownNewPriceInr: number;
  markdownWasteReduction: number;
  markdownProfitChangeInr: number;
}

export type ActionType = 'Replenishment' | 'Markdown' | 'Transfer';
export type ApprovalStatus = 'Pending' | 'Approved' | 'Rejected' | 'Modified';
export type ExecutionStatus = 'Not Executed' | 'Executed';

export interface OptimizationAction {
  id: string;
  actionCode: string;
  type: ActionType;
  storeId: StoreId;
  targetStoreId?: StoreId;
  productId: ProductId;
  productName: string;
  quantity: number;
  discountPct?: number;
  costInr: number;
  arrivalDate?: string;
  expectedProfitChangeInr: number;
  wasteReductionUnits: number;
  stockoutReductionUnits: number;
  reason: string;
  approvalStatus: ApprovalStatus;
  executionStatus: ExecutionStatus;
}

export interface LiveSkuState extends ProductCatalogEntry {
  storeId: StoreId;
  inventory: number;
  freshnessPct: number | null;
  nearExpiry: number;
  freshnessRisk: FreshnessRiskLevel;
  predictedDemand: number;
  historicalAverage: number;
  expectedStockout: number;
  expectedWaste: number;
  excessInventory: number;
  coverageDays: number;
  riskTypes: string;
  recommendedOrderQty: number;
  arrivalDate: string;
  leadTimeDays: number;
  purchaseCostInr: number;
  markdownDiscountPct: number;
  effectivePriceInr: number;
  visualStatus: VisualStatus;
  isStockAdjusted: boolean;
}

export interface SimulationControls {
  simulationDate: string;
  dayOffset: number;
  demandMultiplier: number; // 0.5 to 2.0
  weather: WeatherCondition;
  deliveryDelayDays: number; // 0 to 3
  stockOverrides: Record<string, number>;
}

export interface TwinWeatherForecastDay {
  isoDate: string;
  day: string;
  date: string;
  condition: string;
  tempHighC: number;
  tempLowC: number;
  precipChance: number;
  humidityPct: number;
  windKmh: number;
}

export interface StoreKpis {
  totalInventory: number;
  predictedDemand: number;
  nearExpiryUnits: number;
  expectedWasteUnits: number;
  expectedStockoutUnits: number;
  pendingActionsCount: number;
  executedActionsCount: number;
  expectedProfitImpactInr: number;
  healthyCount: number;
  warningCount: number;
  criticalCount: number;
}
