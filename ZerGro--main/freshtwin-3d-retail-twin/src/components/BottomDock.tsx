import { CameraZone, VisualStatus } from '../types/twin';

interface BottomDockProps {
  activeZone: CameraZone;
  onSelectZone: (zone: CameraZone) => void;
  riskFilter: 'all' | VisualStatus;
  onSelectRiskFilter: (filter: 'all' | VisualStatus) => void;
  counts: { healthy: number; warning: number; critical: number };
}

const ZONES: Array<{ id: CameraZone; label: string }> = [
  { id: 'overview', label: 'Full Store' },
  { id: 'produce', label: 'Produce' },
  { id: 'dairy', label: 'Dairy' },
  { id: 'bakery', label: 'Bakery' },
  { id: 'checkout', label: 'Checkout' },
  { id: 'warehouse', label: 'Receiving Dock' },
];

export function BottomDock({
  activeZone,
  onSelectZone,
  riskFilter,
  onSelectRiskFilter,
  counts,
}: BottomDockProps) {
  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 max-w-[96vw] bg-white/95 border border-slate-200 rounded-xl shadow-md px-3 py-2 pointer-events-auto">
      <div className="flex flex-wrap items-center justify-center gap-3">
        <div className="flex items-center gap-1 overflow-x-auto" role="group" aria-label="Camera Views">
          {ZONES.map((z) => (
            <button
              key={z.id}
              type="button"
              onClick={() => onSelectZone(z.id)}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeZone === z.id
                  ? 'bg-green-800 text-white'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950'
              }`}
            >
              {z.label}
            </button>
          ))}
        </div>

        <div className="hidden sm:block h-5 w-px bg-slate-200" aria-hidden="true" />

        <div className="flex items-center gap-1" role="group" aria-label="Filter by Status">
          <button
            type="button"
            onClick={() => onSelectRiskFilter('all')}
            className={`px-2 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              riskFilter === 'all'
                ? 'bg-green-800 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            All ({counts.healthy + counts.warning + counts.critical})
          </button>
          <button
            type="button"
            onClick={() => onSelectRiskFilter('healthy')}
            className={`px-2 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              riskFilter === 'healthy'
                ? 'bg-emerald-700 text-white'
                : 'text-emerald-700 hover:bg-emerald-50'
            }`}
          >
            Healthy ({counts.healthy})
          </button>
          <button
            type="button"
            onClick={() => onSelectRiskFilter('warning')}
            className={`px-2 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              riskFilter === 'warning'
                ? 'bg-amber-600 text-white'
                : 'text-amber-700 hover:bg-amber-50'
            }`}
          >
            Watch ({counts.warning})
          </button>
          <button
            type="button"
            onClick={() => onSelectRiskFilter('critical')}
            className={`px-2 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              riskFilter === 'critical'
                ? 'bg-red-600 text-white'
                : 'text-red-700 hover:bg-red-50'
            }`}
          >
            Urgent ({counts.critical})
          </button>
        </div>
      </div>

      <div className="mt-1 text-center text-[11px] text-slate-500 whitespace-nowrap hidden md:block">
        Click any 3D crate or shelf to inspect · Drag to rotate · Scroll to zoom · WASD to walk
      </div>
    </div>
  );
}
