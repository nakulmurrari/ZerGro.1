import React, { useEffect, useState } from 'react';
import { Database, Download, Printer } from 'lucide-react';
import { formatRupees } from '../../data/currency';
import { DemandPlan, InventoryBatch, PurchaseOrder } from '../../types/zergro';
import { loadRawDataset, RawDatasetSummary } from '../../data/datasetLoader';

interface ReportsViewProps {
  inventory: InventoryBatch[];
  orders: PurchaseOrder[];
  plans: DemandPlan[];
  onExportToast: (message: string) => void;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  inventory,
  orders,
  plans,
  onExportToast,
}) => {
  const [datasetSummaries, setDatasetSummaries] = useState<RawDatasetSummary[]>([]);
  const [datasetError, setDatasetError] = useState('');

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      loadRawDataset(
        'Retail Store Inventory',
        '/data/raw/Retail/retail_store_inventory.csv'
      ),
      loadRawDataset(
        'Dairy Goods Sales',
        '/data/raw/Dairy/dairy_dataset.csv'
      ),
    ])
      .then((summaries) => {
        if (!cancelled) setDatasetSummaries(summaries);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setDatasetError(error instanceof Error ? error.message : 'Dataset loading failed');
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);
  const categoryBreakdown = Array.from(
    inventory.reduce((map, item) => {
      const current = map.get(item.category) || { units: 0, value: 0, expiring: 0 };
      current.units += item.quantity;
      current.value += item.quantity * item.unitCost;
      if (item.status === 'Expiring Soon') current.expiring += item.quantity;
      map.set(item.category, current);
      return map;
    }, new Map<string, { units: number; value: number; expiring: number }>())
  );

  const totalInventoryValue = inventory.reduce((sum, b) => sum + b.quantity * b.unitCost, 0);
  const totalOrderSpend = orders.reduce((sum, o) => sum + o.totalAmount, 0);

  const downloadCsv = (filename: string, headers: string[], rows: (string | number)[][]) => {
    const csvEscape = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [headers.map(csvEscape).join(','), ...rows.map((r) => r.map(csvEscape).join(','))];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onExportToast(`Downloaded ${filename}`);
  };

  const handleExportInventory = () => {
    downloadCsv(
      'zergro-inventory-ledger.csv',
      ['SKU', 'Product', 'Category', 'Quantity', 'Unit', 'Unit Cost (INR)', 'Expiry Days', 'Branch', 'Supplier', 'Status'],
      inventory.map((b) => [
        b.sku,
        b.name,
        b.category,
        b.quantity,
        b.unit,
        b.unitCost,
        b.expiryDays,
        b.branch,
        b.supplier,
        b.status,
      ])
    );
  };

  const handleExportOrders = () => {
    downloadCsv(
      'zergro-purchase-orders.csv',
      ['Order ID', 'Supplier', 'Destination', 'Items', 'Cases', 'Total (INR)', 'Status', 'Delivery Date'],
      orders.map((o) => [
        o.id,
        o.supplier,
        o.destination,
        o.itemsSummary,
        o.totalCases,
        o.totalAmount,
        o.status,
        o.deliveryDate,
      ])
    );
  };

  const handleExportPlans = () => {
    downloadCsv(
      'zergro-demand-forecast.csv',
      [
        'Plan ID',
        'Event',
        'Region',
        'Category',
        'Baseline Cases',
        'Planned Cases',
        'Projected Waste KG',
        'Target Date',
        'Status',
        'Variance Percent',
        'Planner Decision',
      ],
      plans.map((plan) => {
        const variancePct =
          ((plan.plannedCases - plan.baselineCases) / Math.max(1, plan.baselineCases)) * 100;
        const decision =
          variancePct > 15
            ? 'Review increase'
            : variancePct < -10
              ? 'Reduce allocation'
              : 'Maintain allocation';
        return [
          plan.id,
          plan.eventTitle,
          plan.region,
          plan.category,
          plan.baselineCases,
          plan.plannedCases,
          plan.projectedWasteKg,
          plan.targetDate,
          plan.status,
          variancePct.toFixed(1),
          decision,
        ];
      })
    );
  };

  const handleExportFreshness = () => {
    downloadCsv(
      'zergro-freshness-report.csv',
      ['SKU', 'Product', 'Category', 'Branch', 'Expiry Days', 'Quantity', 'Unit', 'Freshness Status', 'Markdown Percent'],
      inventory.map((batch) => {
        const freshness =
          batch.expiryDays <= 2
            ? 'Critical'
            : batch.expiryDays <= 5
              ? 'Short-Dated'
              : 'Fresh';
        return [
          batch.sku,
          batch.name,
          batch.category,
          batch.branch,
          batch.expiryDays,
          batch.quantity,
          batch.unit,
          freshness,
          batch.markdownPercent,
        ];
      })
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#111815]">
            Zero-Waste Reports &amp; Exports
          </h1>
          <p className="text-xs text-[#525E58] mt-1">
            Audit category valuations, short-dated exposure, and export structured CSV ledgers
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportInventory}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[40px] rounded-lg bg-[#14532D] hover:bg-[#15803D] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download Inventory CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportOrders}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[40px] rounded-lg border border-[#E4E8E5] bg-white hover:bg-[#F3F5F4] text-[#111815] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download Orders CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportPlans}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[40px] rounded-lg border border-[#E4E8E5] bg-white hover:bg-[#F3F5F4] text-[#111815] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download Forecast CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportFreshness}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[40px] rounded-lg border border-[#E4E8E5] bg-white hover:bg-[#F3F5F4] text-[#111815] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download Freshness CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[40px] rounded-lg border border-[#E4E8E5] bg-white hover:bg-[#F3F5F4] text-[#111815] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Print Summary</span>
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-[#E4E8E5] bg-white p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#111815] inline-flex items-center gap-2">
              <Database className="w-4 h-4 text-[#14532D]" aria-hidden="true" />
              Integrated Raw Datasets
            </h2>
            <p className="text-xs text-[#525E58] mt-0.5">
              Source CSV files loaded directly into ZERGRO reports
            </p>
          </div>
          {datasetSummaries.length === 2 && (
            <span className="text-xs font-mono font-semibold text-[#16A34A]">
              2 datasets ready
            </span>
          )}
        </div>

        {datasetError && (
          <p className="text-xs font-medium text-[#DC2626]">{datasetError}</p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {datasetSummaries.map((dataset) => (
            <article key={dataset.path} className="rounded-lg border border-[#E4E8E5] p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-[#111815]">{dataset.name}</p>
                  <p className="mt-1 text-xs text-[#525E58] break-all">{dataset.path}</p>
                </div>
                <span className="font-mono text-xs font-semibold text-[#14532D] whitespace-nowrap">
                  {dataset.rows.toLocaleString()} rows
                </span>
              </div>
              <p className="mt-3 text-xs text-[#525E58]">
                {dataset.columns.length} fields · {dataset.columns.slice(0, 5).join(' · ')}
                {dataset.columns.length > 5 ? ' · …' : ''}
              </p>
            </article>
          ))}
        </div>
      </div>

      {/* Financial & Shrinkage Summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="rounded-xl border border-[#E4E8E5] bg-white p-5 sm:p-6">
          <p className="text-xs text-[#525E58]">Active Stock On-Hand Valuation</p>
          <p className="font-mono text-3xl font-semibold text-[#111815] tabular-nums mt-2">
            {formatRupees(totalInventoryValue)}
          </p>
          <p className="text-xs text-[#525E58] mt-1">
            Calculated live across {inventory.length} wholesale &amp; branch lots
          </p>
        </div>

        <div className="rounded-xl border border-[#E4E8E5] bg-white p-5 sm:p-6">
          <p className="text-xs text-[#525E58]">Total Purchase Order Volume</p>
          <p className="font-mono text-3xl font-semibold text-[#14532D] tabular-nums mt-2">
            {formatRupees(totalOrderSpend)}
          </p>
          <p className="text-xs text-[#525E58] mt-1">
            Across {orders.length} active and delivered replenishment orders
          </p>
        </div>
      </div>

      {/* Category Breakdown */}
      <div className="rounded-xl border border-[#E4E8E5] bg-white p-5 sm:p-6 space-y-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#111815]">
            Valuation &amp; Expiry Exposure by Category
          </h2>
          <p className="text-xs text-[#525E58] mt-0.5">
            Share of active inventory value across produce, dairy, bakery, beverages, and dry goods
          </p>
        </div>

        <div className="space-y-4">
          {categoryBreakdown.map(([cat, stats]) => {
            const pct = totalInventoryValue > 0 ? Math.round((stats.value / totalInventoryValue) * 100) : 0;
            return (
              <div key={cat} className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#111815]">{cat}</span>
                  <span className="font-mono tabular-nums text-[#525E58]">
                    {stats.units} units · {formatRupees(stats.value)} ({pct}%)
                    {stats.expiring > 0 ? ` · ${stats.expiring} short-dated` : ''}
                  </span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-[#EEF1EF] overflow-hidden">
                  <div
                    style={{ width: `${Math.max(4, pct)}%` }}
                    className="h-full bg-[#14532D] rounded-full"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
