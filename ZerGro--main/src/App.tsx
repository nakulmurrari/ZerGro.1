/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { DashboardShell } from './components/DashboardShell';
import { LandingPage } from './components/LandingPage';
import { LoginPage } from './components/LoginPage';
import {
  buildDefaultProductGraphs,
  getDefaultSpoilageAdjustment,
  INITIAL_INVENTORY,
  INITIAL_NETWORK,
  INITIAL_ORDERS,
  INITIAL_PLANS,
  ROLE_META,
} from './data/seedData';
import {
  AppRoute,
  AuthUser,
  DashboardTab,
  DemandPlan,
  InventoryBatch,
  InventoryStatus,
  NetworkNode,
  OrderStatus,
  OrderItem,
  OrderModification,
  PlannerReply,
  PurchaseOrder,
  SurplusOffer,
  UserRole,
} from './types/zergro';
import { loadAppState, saveAppState } from './data/stateApi';
import { endDatabaseSession } from './data/authApi';

const STORAGE_KEY = 'zergro_state_v4';

interface PersistedState {
  inventory: InventoryBatch[];
  orders: PurchaseOrder[];
  plans: DemandPlan[];
  network: NetworkNode[];
  surplusOffers: SurplusOffer[];
}

function deriveBatchStatus(quantity: number, minThreshold: number, expiryDays: number): InventoryStatus {
  if (expiryDays <= 2) return 'Expiring Soon';
  if (quantity <= minThreshold) return 'Low Stock';
  return 'Optimal';
}

const LEGACY_SEED_ORDER_IDS = new Set([
  'PO-2026-8841',
  'PO-2026-8839',
  'PO-2026-8834',
  'PO-2026-8828',
  'PO-2026-8819',
]);

function removeLegacySeedOrders(orders: PurchaseOrder[]): PurchaseOrder[] {
  return orders.filter((order) => !LEGACY_SEED_ORDER_IDS.has(order.id));
}

function dateAfterDays(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

function normalizePlanLabels(plan: DemandPlan): DemandPlan {
  const source = `${plan.eventTitle} ${plan.region}`.toLowerCase();
  let eventTitle = plan.eventTitle;
  let region = plan.region;
  let targetDate = plan.targetDate;

  if (source.includes('coimbatore replenishment') || source.includes('sri kannan departmental')) {
    eventTitle = 'Produce restock';
    region = 'Shop S1';
  } else if (source.includes('karthigai deepam') || source.includes('festival produce restock')) {
    eventTitle = 'Festival produce restock';
    region = 'Shops S1–S2';
    if (targetDate < dateAfterDays(0)) targetDate = dateAfterDays(2);
  } else if (source.includes('weekend it corridor') || source.includes('weekend bakery restock')) {
    eventTitle = 'Weekend bakery restock';
    region = 'Shops S3–S4';
    if (targetDate < dateAfterDays(0)) targetDate = dateAfterDays(3);
  } else if (source.includes('monsoon cold-chain dairy') || source.includes('dairy restock')) {
    eventTitle = 'Dairy restock';
    region = 'Shops S4–S5';
    if (targetDate < dateAfterDays(0)) targetDate = dateAfterDays(4);
  } else if (
    source.includes('early december rice') ||
    source.includes('all 18 coimbatore branches') ||
    source.includes('rice and pantry restock')
  ) {
    eventTitle = 'Rice and pantry restock';
    region = 'All shops (S1–S5)';
    if (targetDate < dateAfterDays(0)) targetDate = dateAfterDays(5);
  } else if (/coimbatore|rs puram|gandhipuram|peelamedu|race course|saibaba colony/i.test(region)) {
    region = 'Shop Network (S1–S5)';
  }

  return { ...plan, eventTitle, region, targetDate };
}

function normalizePlans(plans: DemandPlan[]): DemandPlan[] {
  return plans.map(normalizePlanLabels);
}

function normalizeInventoryLabels(inventory: InventoryBatch[]): InventoryBatch[] {
  const legacyBranches: [string, string][] = [
    ['sri kannan', 'S1'],
    ['kovai pazhamudir', 'S2'],
    ['nilgiris supermarket', 'S3'],
    ['reliance fresh', 'S4'],
    ['kovai fresh mart', 'S5'],
  ];

  return inventory.map((batch) => {
    const branchName = batch.branch.toLowerCase();
    const branch = legacyBranches.find(([legacyName]) =>
      branchName.includes(legacyName)
    )?.[1] ?? batch.branch;

    return {
      ...batch,
      branch,
      costComparison: batch.costComparison.map((benchmark) => ({
        ...benchmark,
        label: benchmark.label.toLowerCase().includes('coimbatore')
          ? 'Regional Market Avg'
          : benchmark.label,
      })),
    };
  });
}

function loadPersistedState(): PersistedState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        inventory: INITIAL_INVENTORY,
        orders: INITIAL_ORDERS,
        plans: INITIAL_PLANS,
        network: INITIAL_NETWORK,
        surplusOffers: [],
      };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    const hydratedInventory = Array.isArray(parsed.inventory)
      ? normalizeInventoryLabels(parsed.inventory.map((batch) => ({
          ...batch,
          spoilage_adjustment:
            typeof batch.spoilage_adjustment === 'number'
              ? batch.spoilage_adjustment
              : getDefaultSpoilageAdjustment(batch.category),
        })))
      : INITIAL_INVENTORY;

    return {
      inventory: hydratedInventory,
      orders: Array.isArray(parsed.orders)
        ? removeLegacySeedOrders(parsed.orders)
        : INITIAL_ORDERS,
      plans: Array.isArray(parsed.plans) ? normalizePlans(parsed.plans) : INITIAL_PLANS,
      network: Array.isArray(parsed.network) ? parsed.network : INITIAL_NETWORK,
      surplusOffers: Array.isArray((parsed as PersistedState).surplusOffers)
        ? (parsed as PersistedState).surplusOffers
        : [],
    };
  } catch {
    return {
      inventory: INITIAL_INVENTORY,
      orders: INITIAL_ORDERS,
      plans: INITIAL_PLANS,
      network: INITIAL_NETWORK,
      surplusOffers: [],
    };
  }
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>('landing');
  const [preferredRole, setPreferredRole] = useState<UserRole>('planner');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeTab, setActiveTab] = useState<DashboardTab>('overview');
  const [toast, setToast] = useState<string | null>(null);

  const initial = loadPersistedState();
  const [inventory, setInventory] = useState<InventoryBatch[]>(initial.inventory);
  const [orders, setOrders] = useState<PurchaseOrder[]>(initial.orders);
  const [plans, setPlans] = useState<DemandPlan[]>(initial.plans);
  const [network, setNetwork] = useState<NetworkNode[]>(initial.network);
  const [surplusOffers, setSurplusOffers] = useState<SurplusOffer[]>(initial.surplusOffers);
  const [databaseLoaded, setDatabaseLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;

    void loadAppState()
      .then((stored) => {
        if (cancelled || !stored) return;
        if (Array.isArray(stored.inventory)) {
          setInventory(
            normalizeInventoryLabels(stored.inventory as InventoryBatch[])
          );
        }
        if (Array.isArray(stored.orders)) {
          setOrders(removeLegacySeedOrders(stored.orders as PurchaseOrder[]));
        }
        if (Array.isArray(stored.plans)) {
          setPlans(normalizePlans(stored.plans as DemandPlan[]));
        }
        if (Array.isArray(stored.network)) {
          setNetwork(stored.network as NetworkNode[]);
        }
        if (Array.isArray(stored.surplusOffers)) {
          setSurplusOffers(stored.surplusOffers as SurplusOffer[]);
        }
      })
      .catch(() => {
        // Keep the existing local fallback when PostgreSQL is unavailable.
      })
      .finally(() => {
        if (!cancelled) setDatabaseLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ inventory, orders, plans, network, surplusOffers })
      );
    } catch {
      // Ignore storage quota issues in restricted browsers
    }
  }, [inventory, orders, plans, network, surplusOffers]);

  useEffect(() => {
    if (!databaseLoaded) return;
    void saveAppState({ inventory, orders, plans, network, surplusOffers }).catch(() => {
      // Local browser persistence remains available if PostgreSQL is offline.
    });
  }, [databaseLoaded, inventory, orders, plans, network, surplusOffers]);

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 3400);
  };

  const handleOpenLogin = (role?: UserRole) => {
    if (role) setPreferredRole(role);
    setRoute('login');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleAuthenticate = (authenticatedUser: AuthUser) => {
    setUser(authenticatedUser);
    setActiveTab(authenticatedUser.role === 'planner' ? 'map-weather' : 'overview');
    setRoute('dashboard');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    showToast(`Signed in as ${authenticatedUser.name} (${ROLE_META[authenticatedUser.role].label})`);
  };

  const handleSignOut = () => {
    void endDatabaseSession().catch(() => {
      showToast('Signed out locally; the server session could not be revoked.');
    });
    setUser(null);
    setRoute('landing');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleAddBatch = (
    input: Omit<
      InventoryBatch,
      'id' | 'status' | 'markdownPercent' | 'previousCostHistory' | 'wastageHistory' | 'costComparison'
    >
  ) => {
    const graphs = buildDefaultProductGraphs(input.unitCost);
    const adjustment =
      typeof input.spoilage_adjustment === 'number'
        ? input.spoilage_adjustment
        : getDefaultSpoilageAdjustment(input.category);

    const effectiveExpiryDays = input.expiryDays;

    const newBatch: InventoryBatch = {
      ...input,
      id: `bat-${Date.now()}`,
      expiryDays: effectiveExpiryDays,
      spoilage_adjustment: adjustment,
      status: deriveBatchStatus(input.quantity, input.minThreshold, effectiveExpiryDays),
      markdownPercent: 0,
      ...graphs,
    };
    setInventory((prev) => [newBatch, ...prev]);
    showToast(`Added batch ${newBatch.sku} (${newBatch.name})`);
  };

  const handleAdjustQuantity = (batchId: string, delta: number) => {
    setInventory((prev) =>
      prev.map((item) => {
        if (item.id !== batchId) return item;
        const nextQty = Math.max(0, item.quantity + delta);
        return {
          ...item,
          quantity: nextQty,
          status: deriveBatchStatus(nextQty, item.minThreshold, item.expiryDays),
        };
      })
    );
  };

  const handleApplyMarkdown = (batchId: string, percent: number) => {
    setInventory((prev) =>
      prev.map((item) => (item.id === batchId ? { ...item, markdownPercent: percent } : item))
    );
    showToast(percent > 0 ? `Applied ${percent}% clearance markdown` : 'Restored standard shelf price');
  };

  const handleDeleteBatch = (batchId: string) => {
    setInventory((prev) => prev.filter((item) => item.id !== batchId));
    showToast('Removed batch from active ledger');
  };

  const handleCreateOrder = (input: Omit<PurchaseOrder, 'id' | 'status' | 'createdAt'>) => {
    const nextNum = 8842 + orders.length;
    const newOrder: PurchaseOrder = {
      ...input,
      id: `PO-2026-${nextNum}`,
      status: 'Pending',
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setOrders((prev) => [newOrder, ...prev]);
    showToast(`Created ${newOrder.id} for ${newOrder.destination}`);
  };

  const handleCreateStoreOrder = (storeId: string, items: OrderItem[], deliveryDate: string) => {
    if (!items.length) return;
    const nextNum = 8842 + orders.length;
    const totalCases = items.reduce((sum, item) => sum + item.quantity, 0);
    const totalAmount = items.reduce((sum, item) => {
      const batch = inventory.find((entry) => entry.sku === item.sku);
      return sum + item.quantity * (batch?.unitCost ?? 0);
    }, 0);
    const newOrder: PurchaseOrder = {
      id: `PO-2026-${nextNum}`,
      supplier: 'Dataset replenishment',
      destination: storeId,
      storeId,
      requestedByRole: 'supermarket',
      itemsSummary: items.map((item) => item.name).join(', '),
      items,
      totalCases,
      totalAmount: Number(totalAmount.toFixed(2)),
      status: 'Pending',
      deliveryDate,
      createdAt: new Date().toISOString().slice(0, 10),
      modifications: [],
    };
    setOrders((prev) => [newOrder, ...prev]);
    showToast(`Created ${newOrder.id} for ${storeId}`);
  };

  const handleModifyOrder = (
    orderId: string,
    items: OrderItem[],
    note: string,
    actor: string
  ) => {
    setOrders((prev) =>
      prev.map((order) => {
        if (order.id !== orderId) return order;
        const modification: OrderModification = {
          timestamp: new Date().toISOString(),
          actor,
          items,
          note,
        };
        return {
          ...order,
          items,
          itemsSummary: items.map((item) => item.name).join(', '),
          totalCases: items.reduce((sum, item) => sum + item.quantity, 0),
          status: 'Modified',
          modifications: [...(order.modifications ?? []), modification],
        };
      })
    );
    showToast(`${orderId} modified`);
  };

  const handlePlannerReply = (
    orderId: string,
    reply: PlannerReply
  ) => {
    setOrders((prev) =>
      prev.map((order) => {
        if (order.id !== orderId) return order;
        const status: OrderStatus =
          reply.action === 'Approved'
            ? 'Approved'
            : reply.action === 'Adjusted'
              ? 'Reviewed'
              : 'Reviewed';
        return { ...order, plannerReply: reply, status };
      })
    );
    showToast(`${orderId} updated`);
  };

  const handleSendSurplusOffers = (
    sourceStore: string,
    sku: string,
    productName: string,
    quantity: number,
    unit: string
  ) => {
    const targetStores = ['S1', 'S2', 'S3', 'S4', 'S5'].filter((store) => store !== sourceStore);
    const offers = targetStores.map((targetStore) => ({
      id: `SO-${Date.now()}-${sourceStore}-${targetStore}-${sku}`,
      sourceStore,
      targetStore,
      sku,
      productName,
      quantity,
      unit,
      status: 'Pending' as const,
      createdAt: new Date().toISOString(),
    }));
    setSurplusOffers((prev) => [...offers, ...prev]);
    showToast(`Sent surplus inquiries for ${productName}`);
  };

  const handleRespondToSurplus = (
    offerId: string,
    response: 'Accept' | 'Decline'
  ) => {
    const offer = surplusOffers.find((entry) => entry.id === offerId);
    if (!offer) return;
    if (response === 'Accept') {
      setInventory((prev) => prev.map((batch) => {
        if (batch.branch === offer.sourceStore && batch.sku === offer.sku) {
          return {
            ...batch,
            quantity: Math.max(0, batch.quantity - offer.quantity),
            status: deriveBatchStatus(
              Math.max(0, batch.quantity - offer.quantity),
              batch.minThreshold,
              batch.expiryDays
            ),
          };
        }
        if (batch.branch === offer.targetStore && batch.sku === offer.sku) {
          const quantity = batch.quantity + offer.quantity;
          return {
            ...batch,
            quantity,
            status: deriveBatchStatus(quantity, batch.minThreshold, batch.expiryDays),
          };
        }
        return batch;
      }));
    }
    setSurplusOffers((prev) =>
      prev.map((entry) =>
        entry.id === offerId
          ? {
              ...entry,
              status: response === 'Accept' ? 'Accepted' : 'Declined',
              respondedAt: new Date().toISOString(),
            }
          : entry
      )
    );
    showToast(`Surplus offer ${response === 'Accept' ? 'accepted' : 'declined'}`);
  };

  const handleAdvanceOrderStatus = (orderId: string) => {
    const nextStatusMap: Record<OrderStatus, OrderStatus> = {
      Pending: 'Approved',
      Reviewed: 'Approved',
      Modified: 'Approved',
      Approved: 'In Transit',
      Dispatched: 'In Transit',
      'In Transit': 'Delivered',
      Delivered: 'Delivered',
    };
    let label = '';
    setOrders((prev) =>
      prev.map((order) => {
        if (order.id !== orderId) return order;
        const next = nextStatusMap[order.status];
        label = `${order.id} updated to ${next}`;
        return { ...order, status: next };
      })
    );
    if (label) showToast(label);
  };

  const handleUpdatePlanCases = (planId: string, plannedCases: number) => {
    setPlans((prev) =>
      prev.map((plan) => {
        if (plan.id !== planId) return plan;
        const overage = Math.max(0, plannedCases - plan.baselineCases);
        return {
          ...plan,
          plannedCases,
          projectedWasteKg: Math.max(2, Math.round(overage * 0.22 + 4)),
        };
      })
    );
  };

  const handleConvertPlanToOrder = (plan: DemandPlan) => {
    handleCreateOrder({
      supplier: 'Nilgiri Organic Growers',
      destination: plan.region,
      requestedByRole: user?.role ?? 'planner',
      itemsSummary: `${plan.eventTitle} (${plan.category})`,
      totalCases: plan.plannedCases,
      totalAmount: Number((plan.plannedCases * 26.5).toFixed(2)),
      deliveryDate: plan.targetDate,
    });
    setPlans((prev) =>
      prev.map((item) => (item.id === plan.id ? { ...item, status: 'PO Issued' } : item))
    );
  };

  const handleAddPlan = (input: Omit<DemandPlan, 'id' | 'status'>) => {
    const newPlan: DemandPlan = {
      ...input,
      id: `pln-${Date.now()}`,
      status: 'Draft',
    };
    setPlans((prev) => [newPlan, ...prev]);
    showToast(`Added "${newPlan.eventTitle}" to Demand Planner`);
  };

  const handleLogTempAudit = (nodeId: string) => {
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setNetwork((prev) =>
      prev.map((node) =>
        node.id === nodeId ? { ...node, lastAudit: `Verified ${nowTime}` } : node
      )
    );
    showToast('Cold-chain temperature audit logged');
  };

  if (route === 'login') {
    return (
      <LoginPage
        initialRole={preferredRole}
        onBackToLanding={() => setRoute('landing')}
        onAuthenticate={handleAuthenticate}
      />
    );
  }

  if (route === 'dashboard' && user) {
    return (
      <DashboardShell
        user={user}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onSignOut={handleSignOut}
        inventory={inventory}
        orders={orders}
        surplusOffers={surplusOffers}
        plans={plans}
        network={network}
        onAddBatch={handleAddBatch}
        onAdjustQuantity={handleAdjustQuantity}
        onApplyMarkdown={handleApplyMarkdown}
        onDeleteBatch={handleDeleteBatch}
        onCreateOrder={handleCreateOrder}
        onCreateStoreOrder={handleCreateStoreOrder}
        onModifyOrder={handleModifyOrder}
        onPlannerReply={handlePlannerReply}
        onSendSurplusOffers={handleSendSurplusOffers}
        onRespondToSurplus={handleRespondToSurplus}
        onAdvanceOrderStatus={handleAdvanceOrderStatus}
        onUpdatePlanCases={handleUpdatePlanCases}
        onConvertPlanToOrder={handleConvertPlanToOrder}
        onAddPlan={handleAddPlan}
        onLogTempAudit={handleLogTempAudit}
        toastMessage={toast}
        onShowToast={showToast}
      />
    );
  }

  return <LandingPage onOpenLogin={handleOpenLogin} />;
}
