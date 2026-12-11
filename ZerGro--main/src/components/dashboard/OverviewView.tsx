import { EngineKpiCards } from './EngineKpiCards';
import React, { useState } from 'react';
import { ArrowRight, BarChart2, CheckCircle2, CloudSun, MapPin } from 'lucide-react';
import { formatRupees } from '../../data/currency';
import { ROLE_META, TREND_DATA } from '../../data/seedData';
import {
  AuthUser,
  DashboardTab,
  DemandPlan,
  InventoryBatch,
  PurchaseOrder,
} from '../../types/zergro';

interface OverviewViewProps {
  user: AuthUser;
  inventory: InventoryBatch[];
  orders: PurchaseOrder[];
  plans: DemandPlan[];
  onApplyMarkdown: (batchId: string, percent: number) => void;
  onAdvanceOrderStatus: (orderId: string) => void;
  onNavigateTab: (tab: DashboardTab) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  user,
  inventory,
  orders,
  plans,
  onApplyMarkdown,
  onAdvanceOrderStatus,
  onNavigateTab,
}) => {
  const [range, setRange] = useState<'7D' | '30D' | '90D'>('7D');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const expiringBatches = inventory.filter((b) => b.status === 'Expiring Soon');
  const openOrders = orders.filter((o) => o.status !== 'Delivered');

  const chartData = TREND_DATA[range];
  const maxCases = Math.max(...chartData.map((d) => d.orderedCases), 1);
  const roleMeta = ROLE_META[user.role];

  const activePoint = hoveredIdx !== null ? chartData[hoveredIdx] : chartData[chartData.length - 1];

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3">
        <div>
          <p className="text-xs font-mono text-[#14532D]">
            {roleMeta.label} · {user.organization}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#111815] mt-1">
            {roleMeta.focusHeadline}
          </h1>
        </div>
        <p className="text-xs text-[#525E58]">{user.location}</p>
      </div>

      {/* Role-Specific Quick Shortcuts */}
      {user.role === 'planner' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => onNavigateTab('map-weather')}
            className="text-left p-5 rounded-xl border border-[#14532D] bg-[#F3F5F4] hover:bg-[#EAF1EC] transition-colors flex items-center justify-between gap-4 cursor-pointer"
          >
            <div className="space-y-1">
              <p className="text-xs font-mono text-[#14532D] inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                <CloudSun className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Planner Exclusive Tool</span>
              </p>
              <p className="font-display text-lg font-bold text-[#111815]">
                Nearby supermarket map, 5-day weather forecasting, and product cost graphs
              </p>
              <p className="text-xs text-[#525E58]">
                Inspect nearby store capacities, manager contacts, and weather demand advisories.
              </p>
            </div>
            <ArrowRight className="w-5 h-5 text-[#14532D] shrink-0" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('analytics')}
            className="text-left p-5 rounded-xl border border-[#E4E8E5] bg-white hover:border-[#14532D] transition-colors flex items-center justify-between gap-4 cursor-pointer"
          >
            <div className="space-y-1">
              <p className="text-xs font-mono text-[#525E58] inline-flex items-center gap-1.5">
                <BarChart2 className="w-3.5 h-3.5 text-[#14532D]" aria-hidden="true" />
                <span>Per-Product Graphs</span>
              </p>
              <p className="font-display text-lg font-bold text-[#111815]">
                Previous Cost, Wastage &amp; Cost Comparison
              </p>
              <p className="text-xs text-[#525E58]">
                Compare 6-month price curves and wastage trends across all {inventory.length} products.
              </p>
            </div>
            <ArrowRight className="w-5 h-5 text-[#14532D] shrink-0" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Intelligence Engine KPI Grid */}
      <EngineKpiCards role={user.role} />

      {/* Main Two-Column Analytical + Actionable Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-7 rounded-xl border border-[#E4E8E5] bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E4E8E5]">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#111815]">
                Order Velocity &amp; Waste Diverted
              </h2>
              <p className="text-xs text-[#525E58] mt-0.5">
                Ordered cases vs. sold-through volume across connected branches
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F3F5F4] border border-[#E4E8E5]">
              {(['7D', '30D', '90D'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setRange(r);
                    setHoveredIdx(null);
                  }}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    range === r
                      ? 'bg-white text-[#111815] shadow-xs'
                      : 'text-[#525E58] hover:text-[#111815]'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 text-xs bg-[#FAFAFA] border border-[#E4E8E5] rounded-lg px-4 py-3">
            <span className="font-semibold text-[#111815]">Period: {activePoint.label}</span>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-mono tabular-nums">
              <span className="text-[#525E58]">
                Ordered: <strong className="text-[#111815]">{activePoint.orderedCases.toLocaleString()}</strong>
              </span>
              <span className="text-[#525E58]">
                Sold: <strong className="text-[#14532D]">{activePoint.soldCases.toLocaleString()}</strong>
              </span>
              <span className="text-[#525E58]">
                Waste Diverted: <strong className="text-[#16A34A]">{activePoint.wasteDivertedKg.toLocaleString()} kg</strong>
              </span>
            </div>
          </div>

          <div className="mt-6 h-56 flex items-end justify-between gap-2 sm:gap-4 pt-4">
            {chartData.map((point, idx) => {
              const orderedH = Math.round((point.orderedCases / maxCases) * 100);
              const soldH = Math.round((point.soldCases / maxCases) * 100);
              const isSelected = hoveredIdx === idx;
              return (
                <button
                  key={point.label}
                  type="button"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onFocus={() => setHoveredIdx(idx)}
                  onClick={() => setHoveredIdx(idx)}
                  className="flex-1 h-full flex flex-col items-center justify-end gap-2 group cursor-pointer focus-visible:outline-2 focus-visible:outline-[#14532D] rounded-md"
                >
                  <div className="w-full h-44 flex items-end justify-center gap-1 sm:gap-1.5">
                    <div
                      style={{ height: `${orderedH}%` }}
                      className={`w-3 sm:w-5 rounded-t-sm transition-colors ${
                        isSelected ? 'bg-[#94A39B]' : 'bg-[#D6DDD8] group-hover:bg-[#94A39B]'
                      }`}
                    />
                    <div
                      style={{ height: `${soldH}%` }}
                      className={`w-3 sm:w-5 rounded-t-sm transition-colors ${
                        isSelected ? 'bg-[#15803D]' : 'bg-[#14532D] group-hover:bg-[#15803D]'
                      }`}
                    />
                  </div>
                  <span className="text-xs font-mono text-[#525E58]">{point.label}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-4 pt-3 border-t border-[#E4E8E5] flex flex-wrap items-center gap-5 text-xs text-[#525E58]">
            <span className="inline-flex items-center gap-2">
              <span className="w-3 h-3 rounded-xs bg-[#D6DDD8] inline-block" />
              Ordered Cases
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-3 h-3 rounded-xs bg-[#14532D] inline-block" />
              Sold-Through Volume
            </span>
          </div>
        </section>

        {/* Right: Role-Tailored Action Queue */}
        <section className="xl:col-span-5 rounded-xl border border-[#E4E8E5] bg-white p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#E4E8E5]">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#111815]">
                {user.role === 'planner' ? 'Regional Forecast & PO Queue' : 'Shelf Expiry & Receiving Queue'}
              </h2>
              <p className="text-xs text-[#525E58] mt-0.5">
                {user.role === 'planner'
                  ? 'Active demand plans and open replenishment orders'
                  : 'Short-dated lots eligible for instant branch clearance'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab(user.role === 'planner' ? 'planner' : 'inventory')}
              className="text-xs font-semibold text-[#14532D] hover:underline whitespace-nowrap cursor-pointer"
            >
              {user.role === 'planner' ? 'Open planner' : 'View inventory'}
            </button>
          </div>

          <div className="mt-4 divide-y divide-[#E4E8E5]">
            {user.role === 'supermarket'
              ? expiringBatches.map((batch) => (
                  <div
                    key={batch.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#111815] truncate">{batch.name}</p>
                      <p className="text-xs text-[#525E58] mt-0.5 font-mono tabular-nums">
                        {batch.branch} · {batch.quantity} {batch.unit} ·{' '}
                        <span className="text-[#D97706] font-semibold">
                          {batch.expiryDays}d left
                        </span>
                      </p>
                    </div>

                    {batch.markdownPercent > 0 ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#16A34A] whitespace-nowrap shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        {batch.markdownPercent}% clearance active
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onApplyMarkdown(batch.id, 25)}
                        className="px-3 py-2 min-h-[36px] rounded-lg border border-[#14532D] text-[#14532D] hover:bg-[#14532D] hover:text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Apply 25% Markdown
                      </button>
                    )}
                  </div>
                ))
              : plans.slice(0, 3).map((plan) => (
                  <div
                    key={plan.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#111815] truncate">
                        {plan.eventTitle}
                      </p>
                      <p className="text-xs text-[#525E58] mt-0.5 font-mono tabular-nums">
                        {plan.region} · {plan.plannedCases} cases · {plan.status}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigateTab('planner')}
                      className="px-3 py-2 min-h-[36px] rounded-lg border border-[#E4E8E5] hover:border-[#14532D] text-xs font-semibold text-[#111815] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Tune Plan
                    </button>
                  </div>
                ))}

            {openOrders.slice(0, 2).map((order) => (
              <div
                key={order.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#111815] truncate">
                    {order.id} · {order.destination}
                  </p>
                  <p className="text-xs text-[#525E58] mt-0.5 font-mono tabular-nums">
                    {order.totalCases} cases · {formatRupees(order.totalAmount)} ·{' '}
                    <span className="text-[#111815] font-medium">{order.status}</span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onAdvanceOrderStatus(order.id)}
                  className="px-3 py-2 min-h-[36px] rounded-lg bg-[#111815] hover:bg-[#14532D] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {order.status === 'Pending'
                    ? 'Approve PO'
                    : order.status === 'Approved'
                      ? 'Dispatch'
                      : 'Confirm Delivery'}
                </button>
              </div>
            ))}
          </div>

          <div className="mt-4 pt-4 border-t border-[#E4E8E5]">
            <button
              type="button"
              onClick={() => onNavigateTab('orders')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#14532D] hover:text-[#15803D] cursor-pointer"
            >
              <span>Open all purchase orders</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
