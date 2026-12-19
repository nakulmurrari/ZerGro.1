import React, { useState } from 'react';
import {
  BarChart2,
  BarChart3,
  Box,
  Building2,
  Bot,
  CalendarRange,
  ClipboardList,
  CloudSun,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  X,
} from 'lucide-react';
import { ROLE_META } from '../data/seedData';
import { formatRupees } from '../data/currency';
import {
  AuthUser,
  DashboardTab,
  DemandPlan,
  InventoryBatch,
  NetworkNode,
  PurchaseOrder,
  OrderItem,
  PlannerReply,
  SurplusOffer,
  UserRole,
} from '../types/zergro';
import { SimulationInventoryView } from './dashboard/SimulationInventoryView';
import { NetworkView } from './dashboard/NetworkView';
import { AgentsView } from './dashboard/AgentsView';
import { OrdersView } from './dashboard/OrdersView';
import { OverviewView } from './dashboard/OverviewView';
import { PlannerMapWeatherView } from './dashboard/PlannerMapWeatherView';
import { PlannerView } from './dashboard/PlannerView';
import { ProductAnalyticsView } from './dashboard/ProductAnalyticsView';
import { ReportsView } from './dashboard/ReportsView';
import { SimulationDayControl } from './dashboard/SimulationDayControl';
import { FreshTwinView } from './dashboard/FreshTwinView';

interface DashboardShellProps {
  user: AuthUser;
  activeTab: DashboardTab;
  onSelectTab: (tab: DashboardTab) => void;
  onSignOut: () => void;
  inventory: InventoryBatch[];
  orders: PurchaseOrder[];
  plans: DemandPlan[];
  network: NetworkNode[];
  surplusOffers: SurplusOffer[];
  onCreateStoreOrder: (storeId: string, items: OrderItem[], deliveryDate: string) => void;
  onModifyOrder: (orderId: string, items: OrderItem[], note: string, actor: string) => void;
  onPlannerReply: (orderId: string, reply: PlannerReply) => void;
  onSendSurplusOffers: (sourceStore: string, sku: string, productName: string, quantity: number, unit: string) => void;
  onRespondToSurplus: (offerId: string, response: 'Accept' | 'Decline') => void;
  onAddBatch: (
    batch: Omit<
      InventoryBatch,
      'id' | 'status' | 'markdownPercent' | 'previousCostHistory' | 'wastageHistory' | 'costComparison'
    >
  ) => void;
  onAdjustQuantity: (batchId: string, delta: number) => void;
  onApplyMarkdown: (batchId: string, percent: number) => void;
  onDeleteBatch: (batchId: string) => void;
  onCreateOrder: (order: Omit<PurchaseOrder, 'id' | 'status' | 'createdAt'>) => void;
  onAdvanceOrderStatus: (orderId: string) => void;
  onUpdatePlanCases: (planId: string, plannedCases: number) => void;
  onConvertPlanToOrder: (plan: DemandPlan) => void;
  onAddPlan: (plan: Omit<DemandPlan, 'id' | 'status'>) => void;
  onLogTempAudit: (nodeId: string) => void;
  toastMessage: string | null;
  onShowToast: (msg: string) => void;
}

type NavEntry = {
  id: DashboardTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
};

const ROLE_NAV_ITEMS: Record<UserRole, NavEntry[]> = {
  planner: [
    { id: 'overview', label: 'Planner Overview', icon: LayoutDashboard },
    { id: 'map-weather', label: 'Nearby Map & Weather', icon: CloudSun },
    { id: 'planner', label: 'Demand Planner', icon: CalendarRange },
    { id: 'analytics', label: 'Product Graphs', icon: BarChart2 },
    { id: '3d-twin', label: '3D Retail Twin', icon: Box },
    { id: 'orders', label: 'Purchase Orders', icon: ClipboardList },
    { id: 'agents', label: 'Product Info', icon: Bot },
  ],
  supermarket: [
    { id: 'overview', label: 'Chain Overview', icon: LayoutDashboard },
    { id: 'inventory', label: 'Inventory & Clearance', icon: Package },
    { id: 'orders', label: 'Store Receiving & POs', icon: ClipboardList },
    { id: 'network', label: 'Branch Network', icon: Building2 },
    { id: '3d-twin', label: '3D Retail Twin', icon: Box },
    { id: 'reports', label: 'Waste Reports & CSV', icon: BarChart3 },
    { id: 'agents', label: 'Product Info', icon: Bot },
  ],
};

export const DashboardShell: React.FC<DashboardShellProps> = ({
  user,
  activeTab,
  onSelectTab,
  onSignOut,
  inventory,
  orders,
  surplusOffers,
  plans,
  network,
  onApplyMarkdown,
  onAdvanceOrderStatus,
  onUpdatePlanCases,
  onConvertPlanToOrder,
  onAddPlan,
  onLogTempAudit,
  onCreateStoreOrder,
  onModifyOrder,
  onPlannerReply,
  onSendSurplusOffers,
  onRespondToSurplus,
  toastMessage,
  onShowToast,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [simulationRevision, setSimulationRevision] = useState(0);
  const [advancing, setAdvancing] = useState(false);

  const navItems = ROLE_NAV_ITEMS[user.role];
  const currentTabLabel = navItems.find((i) => i.id === activeTab)?.label ?? navItems[0].label;
  const aiContext = [
    `Active dashboard section: ${currentTabLabel}.`,
    `User role: ${ROLE_META[user.role].label}; organization: ${user.organization}.`,
    `Live store orders: ${orders.map((order) => `${order.id} at ${order.storeId ?? order.destination}; status ${order.status}; items ${order.items?.map((item) => `${item.name} (${item.quantity} ${item.unit})`).join(', ') ?? 'items unavailable'}`).join('; ') || 'No loaded store orders.'}`,
    `Live surplus offers: ${surplusOffers.map((offer) => `${offer.sourceStore} to ${offer.targetStore}: ${offer.productName} (${offer.quantity} ${offer.unit}); status ${offer.status}`).join('; ') || 'No loaded surplus offers.'}`,
    activeTab === 'overview'
      ? `Overview: ${inventory.length} tracked inventory batches, ${orders.filter((order) => order.status !== 'Delivered').length} open orders, ${plans.length} active demand plans.`
      : '',
    activeTab === 'map-weather'
      ? `Nearby store and weather planning. Current inventory: ${inventory.map((batch) => `${batch.name} (${batch.quantity} ${batch.unit}, ${batch.expiryDays} days to expiry)`).join('; ')}`
      : '',
    activeTab === 'planner'
      ? `Demand plans: ${plans.map((plan) => `${plan.eventTitle}: ${plan.plannedCases} cases for ${plan.targetDate} (${plan.status})`).join('; ')}`
      : '',
    activeTab === 'analytics'
      ? `Product analytics: ${inventory.map((batch) => `${batch.name} at ${formatRupees(batch.unitCost)}/${batch.unit}, ${batch.quantity} ${batch.unit}, ${batch.expiryDays} days to expiry`).join('; ')}`
      : '',
    activeTab === 'orders'
      ? 'Purchase orders: read-only Intelligence Engine simulation orders.'
      : '',
    activeTab === 'inventory'
      ? 'Inventory and clearance: read-only Intelligence Engine simulation inventory.'
      : '',
    activeTab === 'network'
      ? `Branch network: ${network.map((node) => `${node.name}, ${node.activeSkus} SKUs, ${node.coldChainTempC} C cold-chain temperature, ${node.fulfillmentRate}% fulfillment`).join('; ')}`
      : '',
    activeTab === 'reports'
      ? `Waste reporting context: ${inventory.length} batches; ${inventory.filter((batch) => batch.status === 'Expiring Soon').length} expiring soon; ${orders.length} purchase orders; ${plans.length} demand plans.`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const handlePrimaryHeaderAction = () => {
    onSelectTab('orders');
  };

  if (activeTab === '3d-twin') {
    return (
      <FreshTwinView
        onExit={() => onSelectTab(user.role === 'planner' ? 'map-weather' : 'overview')}
      />
    );
  }

  const sidebarContent = (
    <div className="h-full flex flex-col justify-between bg-white border-r border-[#E4E8E5]">
      <div className="p-5 overflow-y-auto">
        <div className="flex items-center justify-between">
          <img src="/assets/zergro-logo.png" alt="ZERGRO" className="h-10 w-auto" />
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close sidebar"
            className="lg:hidden w-9 h-9 rounded-lg inline-flex items-center justify-center text-[#525E58] hover:bg-[#F3F5F4] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs font-mono text-[#14532D] mt-2">
          {ROLE_META[user.role].label} Portal
        </p>

        <nav aria-label="Workspace navigation" className="mt-6 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  setDrawerOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 min-h-[42px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-[#14532D] text-white'
                    : 'text-[#525E58] hover:bg-[#F3F5F4] hover:text-[#111815]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

      </div>

      {/* Account Footer */}
      <div className="p-4 border-t border-[#E4E8E5]">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#111815] truncate">{user.name}</p>
            <p className="text-xs text-[#525E58] truncate">{user.organization}</p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            title="Sign out"
            className="w-9 h-9 rounded-lg border border-[#E4E8E5] inline-flex items-center justify-center text-[#525E58] hover:text-[#111815] hover:bg-[#F3F5F4] shrink-0 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#111815] flex">
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:block w-[264px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile / Tablet Slide-Over Drawer */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="w-[272px] max-w-[85vw] h-full shadow-xl">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Close navigation backdrop"
            onClick={() => setDrawerOpen(false)}
            className="flex-1 bg-black/40 cursor-pointer"
          />
        </div>
      )}

      {/* Main Workspace Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-md border-b border-[#E4E8E5] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open workspace navigation"
              className="lg:hidden w-10 h-10 rounded-lg border border-[#E4E8E5] inline-flex items-center justify-center text-[#111815] hover:bg-[#F3F5F4] shrink-0 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <img
                src="/assets/zergro-logo.png"
                alt="ZERGRO"
                className="h-7 w-auto lg:hidden shrink-0"
              />
              <span className="hidden sm:inline text-[#525E58] whitespace-nowrap">
                {ROLE_META[user.role].label}
              </span>
              <span className="hidden sm:inline text-[#C2CBC5]" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-[#111815] truncate">{currentTabLabel}</span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {activeTab !== 'inventory' && (
            <button
              type="button"
              onClick={handlePrimaryHeaderAction}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg bg-[#14532D] hover:bg-[#15803D] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ClipboardList className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Purchase Orders</span>
            </button>
            )}
          </div>
        </header>


        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          <SimulationDayControl canAdvance={user.role === 'planner'}
            onDateChanged={() => setSimulationRevision(n => n + 1)}
            onBusyChange={setAdvancing} />
          <div key={simulationRevision} inert={advancing}>
          {activeTab === 'overview' && (
            <OverviewView
              user={user}
              inventory={inventory}
              orders={orders}
              plans={plans}
              onApplyMarkdown={onApplyMarkdown}
              onAdvanceOrderStatus={onAdvanceOrderStatus}
              onNavigateTab={onSelectTab}
            />
          )}

          {/* Planner-ONLY Map, Nearby Supermarkets & Weather Forecast */}
          {user.role === 'planner' && activeTab === 'map-weather' && (
            <PlannerMapWeatherView inventory={inventory} />
          )}

          {/* Planner-ONLY Demand Planner */}
          {user.role === 'planner' && activeTab === 'planner' && (
            <PlannerView
              plans={plans}
              inventory={inventory}
              onExportToast={onShowToast}
              onUpdatePlanCases={onUpdatePlanCases}
              onConvertPlanToOrder={onConvertPlanToOrder}
              onAddPlan={onAddPlan}
            />
          )}

          {/* Planner-ONLY Full-Page Product Cost/Wastage/Comparison Graphs */}
          {user.role === 'planner' && activeTab === 'analytics' && (
            <ProductAnalyticsView inventory={inventory} />
          )}

          {/* Supermarket-ONLY Branch Inventory, Clearance & Product Graphs Modal */}
          {user.role === 'supermarket' && activeTab === 'inventory' && (
            <SimulationInventoryView />
          )}

          {/* Shared Purchase Orders Workflow */}
          {activeTab === 'orders' && (
                    <OrdersView
                      currentRole={user.role}
                      currentStoreId={user.location.match(/S[1-5]/)?.[0]}
                      inventory={inventory}
                      orders={orders}
                      surplusOffers={surplusOffers}
                      onCreateStoreOrder={onCreateStoreOrder}
                      onModifyOrder={onModifyOrder}
                      onPlannerReply={onPlannerReply}
                      onSendSurplusOffers={onSendSurplusOffers}
                      onRespondToSurplus={onRespondToSurplus}
                    />
          )}

          {/* Supermarket-ONLY Branch Network & Cold-Chain Audits */}
          {user.role === 'supermarket' && activeTab === 'network' && (
            <NetworkView nodes={network} onLogTempAudit={onLogTempAudit} />
          )}

          {/* Supermarket-ONLY Waste Reports & CSV */}
          {user.role === 'supermarket' && activeTab === 'reports' && (
            <ReportsView
              inventory={inventory}
              orders={orders}
              plans={plans}
              onExportToast={onShowToast}
            />
          )}

          {activeTab === 'agents' && (
            <AgentsView
              key="agents"
              inventory={inventory}
              workspaceContext={aiContext}
              sectionLabel={currentTabLabel}
              planner={user.email}
              canManage={user.role === 'planner'}
            />
          )}
          </div>
        </main>
      </div>

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 px-4 py-3 rounded-lg bg-[#111815] text-white text-xs font-medium shadow-lg"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
};
