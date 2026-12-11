import React, { useState } from 'react';
import { ArrowRight, Download, Plus, ShieldCheck, X } from 'lucide-react';
import { DemandPlan, InventoryBatch, InventoryCategory } from '../../types/zergro';

interface PlannerViewProps {
  plans: DemandPlan[];
  inventory: InventoryBatch[];
  onExportToast: (message: string) => void;
  onUpdatePlanCases: (planId: string, plannedCases: number) => void;
  onConvertPlanToOrder: (plan: DemandPlan) => void;
  onAddPlan: (plan: Omit<DemandPlan, 'id' | 'status'>) => void;
}

const CATEGORIES: InventoryCategory[] = [
  'Produce',
  'Dairy',
  'Bakery',
  'Cold Beverage',
  'Dry Goods',
];

function formatTargetDate(value: string): string {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function getPlanStatusLabel(status: DemandPlan['status']): string {
  if (status === 'PO Issued') return 'Order placed';
  if (status === 'Scheduled') return 'Planned';
  if (status === 'Draft') return 'Planning';
  return status;
}

function getCategoryLabel(category: InventoryCategory): string {
  if (category === 'Produce') return 'Fresh produce';
  if (category === 'Cold Beverage') return 'Cold drinks';
  if (category === 'Dry Goods') return 'Pantry';
  return category;
}

export const PlannerView: React.FC<PlannerViewProps> = ({
  plans,
  inventory,
  onExportToast,
  onUpdatePlanCases,
  onConvertPlanToOrder,
  onAddPlan,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [eventTitle, setEventTitle] = useState('');
  const [region, setRegion] = useState('Shop Network (S1–S5)');
  const [category, setCategory] = useState<InventoryCategory>('Produce');
  const [baselineCases, setBaselineCases] = useState('200');
  const [plannedCases, setPlannedCases] = useState('230');
  const [targetDate, setTargetDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [formError, setFormError] = useState('');

  const totalBaseline = plans.reduce((s, p) => s + p.baselineCases, 0);
  const totalPlanned = plans.reduce((s, p) => s + p.plannedCases, 0);
  const totalProjectedWaste = plans.reduce((s, p) => s + p.projectedWasteKg, 0);
  const shortDatedBatches = inventory.filter((batch) => batch.expiryDays <= 3);
  const projectedWasteRate =
    totalPlanned > 0 ? ((totalProjectedWaste / totalPlanned) * 100).toFixed(1) : '0.0';
  const forecastAccuracy =
    plans.length > 0
      ? Math.max(82, 100 - plans.reduce((sum, plan) => {
          const variance = Math.abs(plan.plannedCases - plan.baselineCases);
          return sum + variance / Math.max(1, plan.baselineCases) * 8;
        }, 0) / plans.length).toFixed(1)
      : '100.0';

  const downloadForecastCsv = () => {
    const escape = (value: string | number) =>
      `"${String(value).replace(/"/g, '""')}"`;
    const headers = [
      'Plan ID',
      'Event',
      'Region',
      'Category',
      'Baseline Cases',
      'Planned Cases',
      'Variance Percent',
      'Projected Waste KG',
      'Target Date',
      'Status',
      'Planner Decision',
    ];
    const rows = plans.map((plan) => {
      const variancePct =
        ((plan.plannedCases - plan.baselineCases) / Math.max(1, plan.baselineCases)) * 100;
      const decision =
        variancePct > 15
          ? 'Consider ordering more'
          : variancePct < -10
            ? 'Plan less stock'
            : 'Keep this plan';
      return [
        plan.id,
        plan.eventTitle,
        plan.region,
        plan.category,
        plan.baselineCases,
        plan.plannedCases,
        variancePct.toFixed(1),
        plan.projectedWasteKg,
        plan.targetDate,
        plan.status,
        decision,
      ];
    });
    const csv = [
      headers.map(escape).join(','),
      ...rows.map((row) => row.map(escape).join(',')),
    ].join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'zergro-demand-forecast.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onExportToast('Downloaded zergro-demand-forecast.csv');
  };

  const handleAddPlan = (e: React.FormEvent) => {
    e.preventDefault();
    const baseNum = Number(baselineCases);
    const planNum = Number(plannedCases);
    if (!eventTitle.trim() || !region.trim()) {
      setFormError('      Plan name and shop area are required.');
      return;
    }
    if (Number.isNaN(baseNum) || baseNum <= 0 || Number.isNaN(planNum) || planNum <= 0) {
      setFormError('Baseline and planned cases must be positive numbers.');
      return;
    }

    const overage = Math.max(0, planNum - baseNum);
    onAddPlan({
      region: region.trim(),
      eventTitle: eventTitle.trim(),
      category,
      baselineCases: Math.round(baseNum),
      plannedCases: Math.round(planNum),
      projectedWasteKg: Math.max(2, Math.round(overage * 0.22 + 4)),
      targetDate,
    });
    setEventTitle('');
    setFormError('');
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#111815]">
            Stock Plans
          </h1>
          <p className="text-xs text-[#525E58] mt-1">
            Plan how much stock shops need and create supplier orders.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={downloadForecastCsv}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 min-h-[42px] rounded-lg border border-[#E4E8E5] bg-white hover:bg-[#F3F5F4] text-[#111815] text-xs sm:text-sm font-semibold cursor-pointer"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Download plan data</span>
          </button>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg bg-[#14532D] hover:bg-[#15803D] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Create a plan</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl border border-[#E4E8E5] bg-white p-5">
          <p className="text-xs text-[#525E58]">Plan alignment</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#14532D]">{forecastAccuracy}%</p>
          <p className="mt-1 text-xs text-[#525E58]">How closely planned stock matches usual demand</p>
        </div>
        <div className="rounded-xl border border-[#E4E8E5] bg-white p-5">
          <p className="text-xs text-[#525E58]">Items near expiry</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#111815]">{shortDatedBatches.length} batches</p>
          <p className="mt-1 text-xs text-[#525E58]">Fresh stock expected to expire within 3 days</p>
        </div>
        <div className="rounded-xl border border-[#E4E8E5] bg-white p-5">
          <p className="text-xs text-[#525E58]">Expected waste rate</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#DC2626]">{projectedWasteRate}%</p>
          <p className="mt-1 text-xs text-[#525E58]">{totalProjectedWaste} kg expected across all plans</p>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 border border-[#E4E8E5] rounded-xl bg-white divide-y sm:divide-y-0 sm:divide-x divide-[#E4E8E5]">
        <div className="p-4 sm:p-5">
          <p className="text-xs text-[#525E58]">Usual weekly demand</p>
          <p className="font-mono text-2xl font-semibold text-[#111815] tabular-nums mt-1">
            {totalBaseline.toLocaleString()} cases
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-[#525E58]">Planned stock this week</p>
          <p className="font-mono text-2xl font-semibold text-[#14532D] tabular-nums mt-1">
            {totalPlanned.toLocaleString()} cases
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-[#525E58]">Expected weekly waste</p>
          <p className="font-mono text-2xl font-semibold text-[#111815] tabular-nums mt-1">
            {totalProjectedWaste} kg
          </p>
        </div>
      </div>

      {/* Interactive Forecast Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {plans.map((plan) => {
          const deltaPct = Math.round(
            ((plan.plannedCases - plan.baselineCases) / Math.max(1, plan.baselineCases)) * 100
          );
          const maxSlider = Math.max(plan.baselineCases * 2, 100);
          const decision =
            deltaPct > 15
              ? 'Consider ordering more'
              : deltaPct < -10
                ? 'Plan less stock'
                : 'Keep this plan';
          const freshnessForCategory = shortDatedBatches.filter(
            (batch) => batch.category === plan.category
          ).length;
          return (
            <article
              key={plan.id}
              className="rounded-xl border border-[#E4E8E5] bg-white p-5 sm:p-6 flex flex-col justify-between space-y-5"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#525E58]">
                  <span className="font-mono">
                    {getCategoryLabel(plan.category)} · Needed by {formatTargetDate(plan.targetDate)}
                  </span>
                  <span
                    className={`font-semibold ${
                      plan.status === 'PO Issued' ? 'text-[#16A34A]' : 'text-[#14532D]'
                    }`}
                  >
                    {getPlanStatusLabel(plan.status)}
                  </span>
                </div>

                <h2 className="font-display text-lg font-bold text-[#111815] mt-1.5">
                  {plan.eventTitle}
                </h2>
                <p className="text-xs text-[#525E58] mt-0.5">{plan.region}</p>

                {/* Interactive Allocation Slider */}
                <div className="mt-5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                    <span className="text-[#525E58]">
                      Usual demand: {plan.baselineCases} cases
                    </span>
                    <span className="font-semibold text-[#111815]">
                      Planned stock: {plan.plannedCases} cases ({deltaPct >= 0 ? `+${deltaPct}%` : `${deltaPct}%`})
                    </span>
                  </div>

                  <input
                    type="range"
                    min={Math.round(plan.baselineCases * 0.5)}
                    max={maxSlider}
                    step={5}
                    value={plan.plannedCases}
                    onChange={(e) => onUpdatePlanCases(plan.id, Number(e.target.value))}
                    aria-label={`Adjust planned cases for ${plan.eventTitle}`}
                    className="w-full accent-[#14532D] cursor-pointer"
                  />

                  <div className="flex items-center justify-between text-xs text-[#525E58] font-mono tabular-nums">
                    <span>Expected waste: {plan.projectedWasteKg} kg</span>
                    <span>
                      Estimated order cost: ₹{(plan.plannedCases * 26.5).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                    </span>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2">
                  <div className="rounded-lg border border-[#E4E8E5] bg-[#FAFAFA] p-3">
                    <p className="text-[11px] text-[#525E58] inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#14532D]" aria-hidden="true" />
                      Suggested action
                    </p>
                    <p className="mt-1 text-xs font-semibold text-[#111815]">{decision}</p>
                  </div>
                  <div className="rounded-lg border border-[#E4E8E5] bg-[#FAFAFA] p-3">
                    <p className="text-[11px] text-[#525E58]">Expiry status</p>
                    <p className="mt-1 text-xs font-semibold text-[#111815]">
                      {freshnessForCategory > 0
                        ? `${freshnessForCategory} ${getCategoryLabel(plan.category).toLowerCase()} ${freshnessForCategory === 1 ? 'batch' : 'batches'} will expire within 3 days`
                        : `No ${getCategoryLabel(plan.category).toLowerCase()} batches will expire within 3 days`}
                    </p>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-[#E4E8E5] flex items-center justify-between gap-3">
                <span className="text-xs text-[#525E58]">
                  {plan.status === 'PO Issued'
                    ? 'Order added to Orders'
                    : 'Ready to place an order'}
                </span>

                <button
                  type="button"
                  disabled={plan.status === 'PO Issued'}
                  onClick={() => onConvertPlanToOrder(plan)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    plan.status === 'PO Issued'
                      ? 'bg-[#F3F5F4] text-[#525E58] cursor-not-allowed'
                      : 'bg-[#14532D] hover:bg-[#15803D] text-white cursor-pointer'
                  }`}
                >
                  <span>{plan.status === 'PO Issued' ? 'Order placed' : 'Create order'}</span>
                  {plan.status !== 'PO Issued' && (
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {/* Add Forecast Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-plan-title"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white border border-[#E4E8E5] p-6">
            <div className="flex items-center justify-between pb-4 border-b border-[#E4E8E5]">
              <h2 id="add-plan-title" className="font-display text-lg font-bold text-[#111815]">
                Create a stock plan
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="w-9 h-9 rounded-lg inline-flex items-center justify-center text-[#525E58] hover:bg-[#F3F5F4] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddPlan} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#525E58] mb-1">
                  Plan name
                </label>
                <input
                  type="text"
                  value={eventTitle}
                  onChange={(e) => setEventTitle(e.target.value)}
                  placeholder="Fresh produce restock"
                  className="w-full px-3 py-2.5 min-h-[42px] rounded-lg border border-[#D4DCD7] text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#525E58] mb-1">Shop or shops</label>
                  <input
                    type="text"
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    className="w-full px-3 py-2.5 min-h-[42px] rounded-lg border border-[#D4DCD7] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#525E58] mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as InventoryCategory)}
                    className="w-full px-3 py-2.5 min-h-[42px] rounded-lg border border-[#D4DCD7] text-sm"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#525E58] mb-1">
                    Usual Demand (Cases)
                  </label>
                  <input
                    type="number"
                    min="10"
                    value={baselineCases}
                    onChange={(e) => setBaselineCases(e.target.value)}
                    className="w-full px-3 py-2.5 min-h-[42px] rounded-lg border border-[#D4DCD7] text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#525E58] mb-1">
                    Planned Stock (Cases)
                  </label>
                  <input
                    type="number"
                    min="10"
                    value={plannedCases}
                    onChange={(e) => setPlannedCases(e.target.value)}
                    className="w-full px-3 py-2.5 min-h-[42px] rounded-lg border border-[#D4DCD7] text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#525E58] mb-1">
                    Needed By
                  </label>
                  <input
                    type="date"
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                    className="w-full px-3 py-2.5 min-h-[42px] rounded-lg border border-[#D4DCD7] text-sm font-mono"
                  />
                </div>
              </div>

              {formError && <p className="text-xs font-medium text-[#DC2626]">{formError}</p>}

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 rounded-lg border border-[#E4E8E5] text-sm font-medium text-[#111815] hover:bg-[#F3F5F4] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-lg bg-[#14532D] hover:bg-[#15803D] text-white text-sm font-semibold cursor-pointer"
                >
                  Save plan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
