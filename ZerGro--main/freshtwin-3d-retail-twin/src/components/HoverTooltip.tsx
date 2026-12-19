import { LiveSkuState } from '../types/twin';
import { StatusIndicator } from './StatusIndicator';

interface HoverTooltipProps {
  item: LiveSkuState | null;
  pos: { x: number; y: number } | null;
}

export function HoverTooltip({ item, pos }: HoverTooltipProps) {
  if (!item || !pos) return null;

  const left = Math.min(window.innerWidth - 260, pos.x + 16);
  const top = Math.max(64, Math.min(window.innerHeight - 130, pos.y - 14));

  return (
    <div
      className="fixed z-40 w-60 bg-slate-950 text-white border border-slate-700 rounded-lg shadow-lg p-3 pointer-events-none"
      style={{ left, top }}
    >
      <div className="text-[11px] font-mono-tabular text-slate-400 mb-0.5">
        {item.id} · {item.storeId} · ₹{item.effectivePriceInr}
      </div>
      <div className="text-sm font-semibold text-white mb-1.5">{item.name}</div>
      <div className="flex items-center justify-between gap-2 text-xs text-slate-300 font-mono-tabular mb-2">
        <span>Stock: {item.inventory}u</span>
        <span>Demand: {item.predictedDemand}u</span>
        <span>
          {item.freshnessPct !== null ? `${item.freshnessPct}% fresh` : 'No Stock'}
        </span>
      </div>
      <div className="flex items-center justify-between">
        <StatusIndicator status={item.visualStatus} labelOverride={item.freshnessRisk} />
        <span className="text-[11px] text-slate-400">Click to inspect</span>
      </div>
    </div>
  );
}
