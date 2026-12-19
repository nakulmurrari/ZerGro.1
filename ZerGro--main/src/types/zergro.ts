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
  | 'reports'
  | 'agents'
  | '3d-twin';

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

export type OrderStatus =
  | 'Pending'
  | 'Reviewed'
  | 'Modified'
  | 'Approved'
  | 'Dispatched'
  | 'In Transit'
  | 'Delivered';

export interface OrderItem {
  sku: string;
  name: string;
  quantity: number;
  unit: string;
}

export interface OrderModification {
  timestamp: string;
  actor: string;
  items: OrderItem[];
  note: string;
}

export interface PlannerReply {
  timestamp: string;
  action: 'Approved' | 'Adjusted' | 'Rejected';
  note: string;
  adjustedItems?: OrderItem[];
}

export interface SurplusOffer {
  id: string;
  sourceStore: string;
  targetStore: string;
  sku: string;
  productName: string;
  quantity: number;
  unit: string;
  status: 'Pending' | 'Accepted' | 'Declined';
  createdAt: string;
  respondedAt?: string;
}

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
  storeId?: string;
  items?: OrderItem[];
  modifications?: OrderModification[];
  plannerReply?: PlannerReply;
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
  isoDate?: string;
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
