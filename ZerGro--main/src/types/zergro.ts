export type UserRole = 'planner' | 'supermarket';

export type AppRoute = 'landing' | 'login' | 'dashboard';

export type DashboardTab =
  | 'overview'
  | 'map-weather'
  | 'inventory'
  | 'analytics'
  | 'orders'
  | 'planner'
  | 'network'
  | 'reports';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  organization: string;
  role: UserRole;
  location: string;
}

export type InventoryCategory = 'Produce' | 'Dairy' | 'Bakery' | 'Dry Goods' | 'Cold Beverage';
export type InventoryStatus = 'Optimal' | 'Low Stock' | 'Expiring Soon';

export interface ProductCostPoint {
  month: string;
  cost: number;
}

export interface ProductWastagePoint {
  month: string;
  wastedKg: number;
  savedKg: number;
}

export interface ProductCostBenchmark {
  label: string;
  cost: number;
  highlight?: boolean;
}

export interface InventoryBatch {
  id: string;
  sku: string;
  name: string;
  category: InventoryCategory;
  quantity: number;
  unit: string;
  minThreshold: number;
  unitCost: number;
  expiryDays: number;
  spoilage_adjustment: number;
  branch: string;
  supplier: string;
  status: InventoryStatus;
  markdownPercent: number;
  previousCostHistory: ProductCostPoint[];
  wastageHistory: ProductWastagePoint[];
  costComparison: ProductCostBenchmark[];
}

export type OrderStatus = 'Pending' | 'Approved' | 'In Transit' | 'Delivered';

export interface PurchaseOrder {
  id: string;
  supplier: string;
  destination: string;
  requestedByRole: UserRole;
  itemsSummary: string;
  totalCases: number;
  totalAmount: number;
  status: OrderStatus;
  deliveryDate: string;
  createdAt: string;
}

export type PlanStatus = 'Draft' | 'Scheduled' | 'PO Issued';

export interface DemandPlan {
  id: string;
  region: string;
  eventTitle: string;
  category: InventoryCategory;
  baselineCases: number;
  plannedCases: number;
  projectedWasteKg: number;
  targetDate: string;
  status: PlanStatus;
}

export type NodeType = 'Supermarket' | 'Regional Hub';

export interface NetworkNode {
  id: string;
  name: string;
  type: NodeType;
  city: string;
  activeSkus: number;
  coldChainTempC: number;
  fulfillmentRate: number;
  wasteReductionPct: number;
  manager: string;
  lastAudit: string;
}

export interface WeatherForecastDay {
  day: string;
  date: string;
  condition: string;
  tempHighC: number;
  tempLowC: number;
  precipChance: number;
  humidityPct: number;
  windKmh: number;
  supplyImpact: string;
}

export interface TrendPoint {
  label: string;
  orderedCases: number;
  soldCases: number;
  wasteDivertedKg: number;
}
