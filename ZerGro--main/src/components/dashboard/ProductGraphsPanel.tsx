import React, { useState } from 'react';
import { X } from 'lucide-react';
import { formatRupees } from '../../data/currency';
import { InventoryBatch } from '../../types/zergro';

interface ProductGraphsPanelProps {
  product: InventoryBatch;
}

export const ProductGraphsPanel: React.FC<ProductGraphsPanelProps> = ({ product }) => {
  const [hoveredCostIdx, setHoveredCostIdx] = useState<number | null>(null);
  const [hoveredWasteIdx, setHoveredWasteIdx] = useState<number | null>(null);

  const costPoints = product.previousCostHistory;
  const wastePoints = product.wastageHistory;
  const comparisons = product.costComparison;

  // Cost chart geometry
  const costValues = costPoints.map((p) => p.cost);
  const minCost = Math.min(...costValues) * 0.92;
  const maxCost = Math.max(...costValues) * 1.06;
  const costSpan = Math.max(0.01, maxCost - minCost);

  const firstCost = costPoints[0]?.cost ?? product.unitCost;
  const latestCost = costPoints[costPoints.length - 1]?.cost ?? product.unitCost;
  const costDeltaPct = Number((((latestCost - firstCost) / Math.max(0.01, firstCost)) * 100).toFixed(1));

  // Wastage geometry
  const maxWasteVal = Math.max(
    ...wastePoints.flatMap((w) => [w.wastedKg, w.savedKg]),
    1
  );
  const firstWaste = wastePoints[0]?.wastedKg ?? 1;
  const latestWaste = wastePoints[wastePoints.length - 1]?.wastedKg ?? 0;
  const wasteCutPct = Math.round(((firstWaste - latestWaste) / Math.max(1, firstWaste)) * 100);

  // Cost comparison geometry
  const maxComparison = Math.max(...comparisons.map((c) => c.cost), 1);
  const marketEntry = comparisons.find((c) => c.label.toLowerCase().includes('market'));
  const savingsPerUnit = marketEntry ? Number((marketEntry.cost - product.unitCost).toFixed(2)) : 0;

  const activeCost =
    hoveredCostIdx !== null ? costPoints[hoveredCostIdx] : costPoints[costPoints.length - 1];
  const activeWaste =
    hoveredWasteIdx !== null ? wastePoints[hoveredWasteIdx] : wastePoints[wastePoints.length - 1];

  const svgWidth = 420;
  const svgHeight = 156;
  const padX = 28;
  const padY = 18;
  const innerW = svgWidth - padX * 2;
  const innerH = svgHeight - padY * 2;

  const coords = costPoints.map((pt, idx) => {
    const x = padX + (idx / Math.max(1, costPoints.length - 1)) * innerW;
    const y = padY + (1 - (pt.cost - minCost) / costSpan) * innerH;
    return { x, y, ...pt };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x} ${svgHeight - padY} L ${coords[0].x} ${svgHeight - padY} Z`;

  return (
    <div className="space-y-5">
      {/* Product Header Strip */}
      <div className="flex flex-wrap items-baseline justify-between gap-3 pb-4 border-b border-[#E4E8E5]">
        <div>
          <p className="text-xs font-mono text-[#525E58]">
            {product.sku} · {product.category} · {product.branch}
          </p>
          <h3 className="font-display text-xl font-bold text-[#111815] mt-1">{product.name}</h3>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-mono tabular-nums">
          <span className="text-[#525E58]">
            Unit Cost: <strong className="text-[#111815]">{formatRupees(product.unitCost)}</strong>
          </span>
          <span className="text-[#525E58]">
            Stock: <strong className="text-[#111815]">{product.quantity} {product.unit}</strong>
          </span>
          <span className="text-[#525E58]">
            Shelf Life: <strong className="text-[#14532D]">{product.expiryDays}d</strong>
          </span>
        </div>
      </div>

      {/* 3 Informational Graphs Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {/* GRAPH 1: Previous Cost History */}
        <section className="rounded-xl border border-[#E4E8E5] bg-white p-4 sm:p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="font-display text-base font-semibold text-[#111815]">
                  Previous Cost Trend
                </h4>
                <p className="text-xs text-[#525E58] mt-0.5">6-month unit procurement price</p>
              </div>
              <span
                className={`font-mono text-xs font-semibold tabular-nums ${
                  costDeltaPct <= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
                }`}
              >
                {costDeltaPct > 0 ? `+${costDeltaPct}%` : `${costDeltaPct}%`}
              </span>
            </div>

            <div className="mt-3 px-3 py-2 rounded-lg bg-[#FAFAFA] border border-[#E4E8E5] flex items-center justify-between text-xs font-mono tabular-nums">
              <span className="text-[#525E58]">{activeCost.month} 2026</span>
              <strong className="text-[#111815]">{formatRupees(activeCost.cost)} / {product.unit.replace(/s$/, '')}</strong>
            </div>

            <div className="mt-3">
              <svg
                viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                className="w-full h-40 overflow-visible"
                role="img"
                aria-label={`Previous 6-month unit cost chart for ${product.name}`}
              >
                <defs>
                  <linearGradient id={`costGrad-${product.id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#14532D" stopOpacity="0.18" />
                    <stop offset="100%" stopColor="#14532D" stopOpacity="0.01" />
                  </linearGradient>
                </defs>

                {[0, 0.5, 1].map((ratio) => {
                  const y = padY + ratio * innerH;
                  return (
                    <line
                      key={ratio}
                      x1={padX}
                      x2={svgWidth - padX}
                      y1={y}
                      y2={y}
                      stroke="#E4E8E5"
                      strokeDasharray="3 3"
                    />
                  );
                })}

                <path d={areaPath} fill={`url(#costGrad-${product.id})`} />
                <path
                  d={linePath}
                  fill="none"
                  stroke="#14532D"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {coords.map((pt, idx) => {
                  const isActive =
                    hoveredCostIdx === idx ||
                    (hoveredCostIdx === null && idx === coords.length - 1);
                  return (
                    <g
                      key={pt.month}
                      onMouseEnter={() => setHoveredCostIdx(idx)}
                      onClick={() => setHoveredCostIdx(idx)}
                      className="cursor-pointer"
                    >
                      <circle cx={pt.x} cy={pt.y} r="14" fill="transparent" />
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isActive ? 5 : 3.5}
                        fill={isActive ? '#14532D' : '#FFFFFF'}
                        stroke="#14532D"
                        strokeWidth="2"
                      />
                      <text
                        x={pt.x}
                        y={svgHeight - 2}
                        textAnchor="middle"
                        className="fill-[#525E58] text-[10px] font-mono"
                      >
                        {pt.month}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>

          <p className="mt-3 pt-3 border-t border-[#E4E8E5] text-xs text-[#525E58] font-mono tabular-nums">
            Jun: {formatRupees(firstCost)} → Nov: {formatRupees(latestCost)}
          </p>
        </section>

        {/* GRAPH 2: Wastage vs Diverted Recovery */}
        <section className="rounded-xl border border-[#E4E8E5] bg-white p-4 sm:p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="font-display text-base font-semibold text-[#111815]">
                  Wastage &amp; Recovery
                </h4>
                <p className="text-xs text-[#525E58] mt-0.5">Monthly spoiled kg vs. saved kg</p>
              </div>
              <span className="font-mono text-xs font-semibold text-[#16A34A] tabular-nums">
                −{wasteCutPct}% waste
              </span>
            </div>

            <div className="mt-3 px-3 py-2 rounded-lg bg-[#FAFAFA] border border-[#E4E8E5] flex items-center justify-between text-xs font-mono tabular-nums">
              <span className="text-[#525E58]">{activeWaste.month} 2026</span>
              <span>
                <strong className="text-[#DC2626]">{activeWaste.wastedKg} kg</strong> lost ·{' '}
                <strong className="text-[#14532D]">{activeWaste.savedKg} kg</strong> saved
              </span>
            </div>

            <div className="mt-4 h-36 flex items-end justify-between gap-2 pt-2">
              {wastePoints.map((pt, idx) => {
                const wastedH = Math.max(8, Math.round((pt.wastedKg / maxWasteVal) * 100));
                const savedH = Math.max(8, Math.round((pt.savedKg / maxWasteVal) * 100));
                const isSelected = hoveredWasteIdx === idx;
                return (
                  <button
                    key={pt.month}
                    type="button"
                    onMouseEnter={() => setHoveredWasteIdx(idx)}
                    onFocus={() => setHoveredWasteIdx(idx)}
                    onClick={() => setHoveredWasteIdx(idx)}
                    className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 cursor-pointer group"
                  >
                    <div className="w-full h-28 flex items-end justify-center gap-1">
                      <div
                        style={{ height: `${wastedH}%` }}
                        className={`w-2.5 sm:w-3 rounded-t-xs transition-colors ${
                          isSelected ? 'bg-[#DC2626]' : 'bg-[#FCA5A5] group-hover:bg-[#DC2626]'
                        }`}
                        title={`Wasted: ${pt.wastedKg} kg`}
                      />
                      <div
                        style={{ height: `${savedH}%` }}
                        className={`w-2.5 sm:w-3 rounded-t-xs transition-colors ${
                          isSelected ? 'bg-[#14532D]' : 'bg-[#86EFAC] group-hover:bg-[#14532D]'
                        }`}
                        title={`Saved: ${pt.savedKg} kg`}
                      />
                    </div>
                    <span className="text-[11px] font-mono text-[#525E58]">{pt.month}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-3 pt-3 border-t border-[#E4E8E5] flex items-center gap-4 text-xs text-[#525E58]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#FCA5A5] inline-block" />
              Wasted (kg)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#14532D] inline-block" />
              Diverted / Saved (kg)
            </span>
          </div>
        </section>

        {/* GRAPH 3: Cost Comparison Benchmark */}
        <section className="rounded-xl border border-[#E4E8E5] bg-white p-4 sm:p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="font-display text-base font-semibold text-[#111815]">
                  Cost Comparison
                </h4>
                <p className="text-xs text-[#525E58] mt-0.5">Current cost vs. benchmarks</p>
              </div>
              {savingsPerUnit > 0 && (
                <span className="font-mono text-xs font-semibold text-[#14532D] tabular-nums">
                  Save {formatRupees(savingsPerUnit)}
                </span>
              )}
            </div>

            <div className="mt-5 space-y-3.5">
              {comparisons.map((row) => {
                const widthPct = Math.max(12, Math.round((row.cost / maxComparison) * 100));
                return (
                  <div key={row.label} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className={
                          row.highlight
                            ? 'font-semibold text-[#14532D]'
                            : 'font-medium text-[#525E58]'
                        }
                      >
                        {row.label}
                      </span>
                      <span className="font-mono font-semibold text-[#111815] tabular-nums">
                        {formatRupees(row.cost)}
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-[#EEF1EF] overflow-hidden">
                      <div
                        style={{ width: `${widthPct}%` }}
                        className={`h-full rounded-full ${
                          row.highlight ? 'bg-[#14532D]' : 'bg-[#94A39B]'
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <p className="mt-4 pt-3 border-t border-[#E4E8E5] text-xs text-[#525E58] font-mono tabular-nums">
            Est. savings on {product.quantity} {product.unit}:{' '}
            <strong className="text-[#14532D]">
              {formatRupees(Math.max(0, savingsPerUnit * product.quantity))}
            </strong>{' '}
            vs. market avg
          </p>
        </section>
      </div>
    </div>
  );
};

interface ProductGraphsModalProps {
  product: InventoryBatch | null;
  onClose: () => void;
}

export const ProductGraphsModal: React.FC<ProductGraphsModalProps> = ({ product, onClose }) => {
  if (!product) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Product graphs for ${product.name}`}
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-5"
    >
      <div className="w-full max-w-5xl rounded-2xl bg-[#FAFAFA] border border-[#E4E8E5] p-5 sm:p-7 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-3 mb-4">
          <span className="text-xs font-mono text-[#14532D]">
            Product Performance &amp; Cost Comparison Graphs
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product graphs"
            className="w-9 h-9 rounded-lg border border-[#E4E8E5] bg-white inline-flex items-center justify-center text-[#525E58] hover:text-[#111815] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ProductGraphsPanel product={product} />
      </div>
    </div>
  );
};
