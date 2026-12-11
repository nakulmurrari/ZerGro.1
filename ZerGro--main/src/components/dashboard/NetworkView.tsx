import React, { useMemo, useState } from 'react';
import { Search, Thermometer } from 'lucide-react';
import { INITIAL_NETWORK } from '../../data/seedData';
import { NetworkNode } from '../../types/zergro';

interface NetworkViewProps {
  nodes: NetworkNode[];
  onLogTempAudit: (nodeId: string) => void;
}

export const NetworkView: React.FC<NetworkViewProps> = ({ nodes, onLogTempAudit }) => {
  const [search, setSearch] = useState('');
  const [auditNode, setAuditNode] = useState<NetworkNode | null>(null);

  const shops = useMemo(() => INITIAL_NETWORK.map((fallback, index) => ({
    ...fallback,
    ...nodes[index],
    name: `S${index + 1}`,
    type: 'Supermarket' as const,
    city: 'Shop Network',
    manager: `S${index + 1} Manager`,
  })), [nodes]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return shops.filter((node) => !q || node.name.toLowerCase().includes(q));
  }, [shops, search]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#111815]">
          Shop Branch Network
        </h1>
        <p className="text-xs text-[#525E58] mt-1">
          {filtered.length} connected shops · IDs S1, S2, S3, S4, and S5
        </p>
      </div>

      <div className="rounded-xl border border-[#E4E8E5] bg-white p-4">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-[#525E58] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search shop ID (S1–S5)"
            aria-label="Search shop IDs"
            className="w-full pl-10 pr-4 py-2.5 min-h-[42px] rounded-lg border border-[#D4DCD7] bg-[#FAFAFA] text-sm text-[#111815] focus:outline-none focus:border-[#14532D] focus:bg-white"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {filtered.map((node) => (
          <article
            key={node.id}
            className="rounded-xl border border-[#E4E8E5] bg-white p-5 flex flex-col justify-between space-y-5"
          >
            <div>
              <p className="text-xs font-mono text-[#525E58]">
                Shop ID · {node.city}
              </p>
              <h2 className="font-display text-lg font-bold text-[#111815] mt-1">{node.name}</h2>
              <p className="text-xs text-[#525E58] mt-0.5">{node.manager}</p>

              <div className="mt-5 pt-4 border-t border-[#E4E8E5] grid grid-cols-3 gap-3 text-xs font-mono tabular-nums">
                <div>
                  <span className="block text-[#525E58]">Cold Temp</span>
                  <strong className="text-sm text-[#111815]">{node.coldChainTempC.toFixed(1)}°C</strong>
                </div>
                <div>
                  <span className="block text-[#525E58]">Fulfillment</span>
                  <strong className="text-sm text-[#16A34A]">{node.fulfillmentRate}%</strong>
                </div>
                <div>
                  <span className="block text-[#525E58]">Waste Cut</span>
                  <strong className="text-sm text-[#14532D]">−{node.wasteReductionPct}%</strong>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-[#E4E8E5] flex items-center justify-between gap-2 text-xs">
              <span className="text-[#525E58] font-mono">
                {node.activeSkus} SKUs · {node.lastAudit}
              </span>
              <button
                type="button"
                onClick={() => setAuditNode(node)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E4E8E5] hover:border-[#14532D] text-[#111815] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Thermometer className="w-3.5 h-3.5 text-[#14532D]" aria-hidden="true" />
                <span>Log Check</span>
              </button>
            </div>
          </article>
        ))}
      </div>

      {auditNode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="temp-audit-title"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setAuditNode(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#E4E8E5] p-6">
            <h2 id="temp-audit-title" className="font-display text-lg font-bold text-[#111815]">
              Log temperature audit
            </h2>
            <p className="mt-2 text-sm text-[#525E58]">
              Confirm the cold-chain reading for <strong className="text-[#111815]">{auditNode.name}</strong>.
              Current recorded temperature: <strong className="text-[#111815]">{auditNode.coldChainTempC.toFixed(1)}°C</strong>.
            </p>
            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setAuditNode(null)}
                className="px-4 py-2.5 rounded-lg border border-[#E4E8E5] text-sm font-medium hover:bg-[#F3F5F4] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onLogTempAudit(auditNode.id);
                  setAuditNode(null);
                }}
                className="px-4 py-2.5 rounded-lg bg-[#14532D] hover:bg-[#15803D] text-white text-sm font-semibold cursor-pointer"
              >
                Confirm &amp; Log
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
