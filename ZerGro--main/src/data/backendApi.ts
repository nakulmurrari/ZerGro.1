export interface EngineHealth {
  status: string;
  simulation_date: string;
  approval_manager_initialized: boolean;
}
export interface AdvanceDayResult {
  status: 'success'; previous_date: string; date: string;
  completed_day: { date: string; received: number; sales: number; waste: number; stockouts: number; };
  opening_receipts: number; total_inventory: number; history_rows_added: number;
  previous_plan_archived: boolean;
}

export interface EnginePurchaseOrder {
  order_id: string;
  action_id: string | null;
  sku_id: string;
  product_name: string;
  store_id: string;
  store_name: string;
  original_quantity: number;
  received_quantity: number;
  remaining_quantity: number;
  estimated_purchase_cost: number;
  currency: 'INR';
  created_date: string;
  original_arrival_date: string;
  arrival_date: string | null;
  status: 'Scheduled' | 'Partially received' | 'Received' | 'Tracking discrepancy';
}

export interface EngineReplenishmentRecommendation {
  action_id: string;
  action_type: 'Replenishment';
  product_name: string;
  sku_id: string;
  store_id: string;
  quantity: number;
  arrival_date: string;
  estimated_purchase_cost: number;
  approval_status: string;
  execution_status: string;
  requires_inspection: boolean;
  order_id?: string;
}

export interface EnginePurchaseOrdersResponse {
  status: 'success';
  mode: 'simulation';
  date: string;
  total: number;
  orders: EnginePurchaseOrder[];
  recommendations: EngineReplenishmentRecommendation[];
  read_only: true;
}

const ENGINE_API_URL = import.meta.env.VITE_ENGINE_API_URL ?? 'http://127.0.0.1:8001';

async function engineRequest<T = unknown>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${ENGINE_API_URL}/api/engine${path}`, options);
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = body?.detail;
    const message = Array.isArray(detail)
      ? detail.map((item: { loc?: (string | number)[]; msg?: string }) =>
          `${item.loc?.join('.') ?? 'Request'}: ${item.msg ?? 'Invalid value'}`).join('; ')
      : typeof detail === 'string' ? detail : body?.message;
    throw new Error(message || `Engine request failed (${response.status})`);
  }
  if (body === null) throw new Error('Invalid response from Intelligence Engine.');
  if (body.success === false) throw new Error(body.message ?? 'Engine action failed.');
  return body as T;
}

function postJson(path: string, body: Record<string, unknown>) {
  return engineRequest(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function actionPath(actionId: string) {
  return `/actions/${encodeURIComponent(actionId)}`;
}

export const engineApi = {
  health: () => engineRequest<EngineHealth>('/health'),
  advanceDay: (expectedDate: string) => engineRequest<AdvanceDayResult>('/simulation/advance-day', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ expected_date: expectedDate }),
  }),
  archivedPlans: () => engineRequest('/simulation/archived-plans'),
  inventory: () => engineRequest('/inventory'),
  forecasts: () => engineRequest('/forecasts'),
  freshness: () => engineRequest('/freshness'),
  risks: () => engineRequest('/risks'),
  replenishment: () => engineRequest('/replenishment'),
  purchaseOrders: () => engineRequest<EnginePurchaseOrdersResponse>('/purchase-orders'),
  markdown: () => engineRequest('/markdown'),
  transfers: () => engineRequest('/transfers'),
  optimize: () => engineRequest('/optimize', { method: 'POST' }),
  actions: () => engineRequest('/actions'),
  getAction: (actionId: string) => engineRequest(actionPath(actionId)),
  approveAction: (actionId: string, planner: string) =>
    postJson(`${actionPath(actionId)}/approve`, { planner }),
  rejectAction: (actionId: string, planner: string, reason: string) =>
    postJson(`${actionPath(actionId)}/reject`, { planner, reason }),
  modifyAction: (actionId: string, planner: string, newValue: number, reason: string) =>
    postJson(`${actionPath(actionId)}/modify`, { planner, new_value: newValue, reason }),
  executeAction: (actionId: string, planner: string) =>
    postJson(`${actionPath(actionId)}/execute`, { planner }),
  approvalSummary: () => engineRequest('/approval/summary'),
  audit: (actionId?: string) => engineRequest(actionId
    ? `/approval/audit?action_id=${encodeURIComponent(actionId)}` : '/approval/audit'),
  llmHealth: () => engineRequest('/llm/health'),
  explainAction: (actionId: string, useLlm = true) =>
    engineRequest(`${actionPath(actionId)}/explain?use_llm=${useLlm}`, { method: 'POST' }),
  digitalTwinSummary: () => engineRequest('/digital-twin/summary'),
  digitalTwinComparison: () => engineRequest('/digital-twin/comparison'),
  digitalTwinDaily: () => engineRequest('/digital-twin/daily'),
  forecastAccuracy: () => engineRequest('/digital-twin/forecast-accuracy'),
  digitalTwinDecisions: () => engineRequest('/digital-twin/decisions'),
};
