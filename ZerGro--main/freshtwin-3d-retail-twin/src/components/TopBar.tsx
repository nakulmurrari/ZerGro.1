import { ArrowLeft, Eye, EyeOff, Glasses } from 'lucide-react';
import { STORES } from '../data/storeDataset';
import { StoreId } from '../types/twin';

export type DrawerTab = 'product' | 'simulate' | 'actions';

interface TopBarProps {
  activeStore: StoreId;
  onSelectStore: (storeId: StoreId) => void;
  activeTab: DrawerTab | null;
  onSelectTab: (tab: DrawerTab) => void;
  hudHidden: boolean;
  onToggleHud: () => void;
  xrSupported: boolean;
  xrActive: boolean;
  onToggleXr: () => void;
  pendingCount: number;
  onExit?: () => void;
}

const STORE_IDS: StoreId[] = ['S001', 'S002', 'S003', 'S004'];

export function TopBar({
  activeStore,
  onSelectStore,
  activeTab,
  onSelectTab,
  hudHidden,
  onToggleHud,
  xrSupported,
  xrActive,
  onToggleXr,
  pendingCount,
  onExit,
}: TopBarProps) {
  if (hudHidden) {
    return (
      <div className="fixed top-3 right-4 z-30 pointer-events-auto flex items-center gap-2">
        {onExit && (
          <button
            type="button"
            onClick={onExit}
            className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-800 bg-white/95 border border-slate-200 rounded-lg shadow-sm hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to ZERGRO</span>
          </button>
        )}
        <button
          type="button"
          onClick={onToggleHud}
          className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-800 bg-white/95 border border-slate-200 rounded-lg shadow-sm hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Eye className="w-4 h-4 text-green-700" />
          <span>Show Controls (H)</span>
        </button>
      </div>
    );
  }

  return (
    <header className="fixed top-0 left-0 right-0 z-30 h-14 px-4 flex items-center justify-between gap-4 bg-white/95 border-b border-slate-200 shadow-xs pointer-events-auto">
      <div className="flex items-center min-w-0">
        {onExit && (
          <button
            type="button"
            onClick={onExit}
            aria-label="Back to ZERGRO"
            className="mr-3 inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <img src="/assets/zergro-logo.png" alt="ZERGRO" className="h-7 w-auto" />
          </button>
        )}
      </div>

      {/* Store Selector S001 - S004 */}
      <div
        className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg shrink-0"
        role="group"
        aria-label="Store Selector"
      >
        {STORE_IDS.map((id) => {
          const active = activeStore === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectStore(id)}
              title={STORES[id].label}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-green-800 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
              }`}
            >
              {id}
            </button>
          );
        })}
        <span className="hidden lg:inline px-2 text-xs font-medium text-slate-600 whitespace-nowrap shrink-0">
          {STORES[activeStore].label.split('·')[1]?.trim()}
        </span>
      </div>

      {/* Simple 3-Tab Navigation + XR & Zen */}
      <div className="flex items-center gap-2 shrink-0">
        <nav className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
          <button
            type="button"
            onClick={() => onSelectTab('product')}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'product'
                ? 'bg-green-700 text-white shadow-xs'
                : 'text-slate-700 hover:text-slate-950 hover:bg-white/70'
            }`}
          >
            Products
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('simulate')}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'simulate'
                ? 'bg-green-700 text-white shadow-xs'
                : 'text-slate-700 hover:text-slate-950 hover:bg-white/70'
            }`}
          >
            Simulate
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('actions')}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'actions'
                ? 'bg-green-700 text-white shadow-xs'
                : 'text-slate-700 hover:text-slate-950 hover:bg-white/70'
            }`}
          >
            Actions ({pendingCount})
          </button>
        </nav>

        {xrSupported && (
          <button
            type="button"
            onClick={onToggleXr}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              xrActive
                ? 'bg-green-700 text-white border-green-800'
                : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Glasses className="w-3.5 h-3.5" />
            <span>{xrActive ? 'Exit XR' : 'Enter XR'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleHud}
          title="Hide panels (H)"
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          <EyeOff className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Hide UI</span>
        </button>
      </div>
    </header>
  );
}
