import React, { useEffect, useState } from 'react';
import { Search, RefreshCw } from 'lucide-react';
import { formatRupees } from '../../data/currency';
import { engineApi, type EnginePurchaseOrdersResponse } from '../../data/backendApi';
import type { UserRole } from '../../types/zergro';

const statuses = ['All', 'Scheduled', 'Partially received', 'Received', 'Tracking discrepancy'];
const panel = 'rounded-xl border border-[#E4E8E5] bg-white';
const btn = 'px-4 py-2.5 rounded-lg bg-[#14532D] hover:bg-[#15803D] text-white text-xs font-semibold cursor-pointer';
export const OrdersView: React.FC<{ currentRole: UserRole }> = ({ currentRole }) => {
  const [data, setData] = useState<EnginePurchaseOrdersResponse | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [synced, setSynced] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    let sequence = 0;
    const load = async () => {
      const request = ++sequence;
      try {
        const result = await engineApi.purchaseOrders();
        if (result.status !== 'success' || result.mode !== 'simulation' || !result.read_only || !Array.isArray(result.orders) || !Array.isArray(result.recommendations) || result.total !== result.orders.length) throw new Error('Invalid purchase order response.');
        if (active && request === sequence) { setData(result); setError(''); setSynced(new Date().toLocaleTimeString()); }
      } catch (e) {
        if (active && request === sequence) { setData(null); setError(e instanceof Error ? e.message : 'Unable to load purchase orders'); }
      } finally { if (active && request === sequence) setLoading(false); }
    };
    setLoading(true); void load();
    const update = () => { void load(); };
    const timer = window.setInterval(update, 5000);
    window.addEventListener('focus', update);
    window.addEventListener('zergro:inventory-changed', update);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', update); window.removeEventListener('zergro:inventory-changed', update); };
  }, [refresh]);
  const orders = data?.orders ?? [];
  const recommendations = data?.recommendations ?? [];
  const q = search.trim().toLowerCase();
  const matches = (...fields: (string | null)[]) => fields.join(' ').toLowerCase().includes(q);
  const filtered = orders.filter(o => (filter === 'All' || o.status === filter) && matches(o.order_id,o.action_id,o.store_id,o.store_name,o.product_name,o.sku_id));
  const recs = recommendations.filter(r => matches(r.action_id,r.store_id,r.product_name,r.sku_id));
  return <div className="space-y-6">
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div><h1 className="font-display text-2xl font-bold text-[#111815]">Replenishment &amp; Chain Purchase Orders</h1><p className="text-xs text-[#525E58] mt-1">Intelligence Engine simulation · {data?.date ?? 'Date unavailable'} · {data ? `Last synced ${synced}` : 'Not synchronized'}</p></div>
      <button type="button" className={btn} onClick={() => setRefresh(n => n+1)}><RefreshCw className="w-4 h-4 inline mr-2"/>Refresh orders</button>
    </div>
    <p className="text-xs text-[#525E58]">Read-only simulation records. Approval and execution are handled by the AI Agents workflow. No real shipments or manual receipt confirmation.</p>
    {loading && <p role="status">Loading purchase orders...</p>}
    {error && <p role="alert" className="text-sm text-red-700">{error} — use Refresh orders to retry.</p>}
    {data && !loading && <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        { [['Recommendations', recommendations.length], ['Created orders',orders.length], ['Remaining units',orders.reduce((n,o)=>n+o.remaining_quantity,0)], ['Received units',orders.reduce((n,o)=>n+o.received_quantity,0)]].map(([label,value]) => <div key={label} className={`${panel} p-4`}><p className="text-xs text-[#525E58]">{label}</p><p className="text-xl font-bold text-[#14532D]">{value}</p></div>)}
      </div>
      <div className={`${panel} p-4 flex flex-col lg:flex-row gap-3`}><div className="relative flex-1"><Search className="w-4 h-4 absolute left-3 top-3 text-[#525E58]"/><input type="search" aria-label="Search orders and recommendations" placeholder="Search PO, action, store or product..." value={search} onChange={e=>setSearch(e.target.value)} className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[#D4DCD7] bg-[#FAFAFA] text-sm"/></div><div className="flex gap-1 overflow-x-auto rounded-lg bg-[#F3F5F4] p-1">{statuses.map(st=><button key={st} type="button" onClick={()=>setFilter(st)} className={`px-3 py-1.5 text-xs rounded-md whitespace-nowrap ${filter===st?'bg-white shadow-xs':'text-[#525E58]'}`}>{st}</button>)}</div></div>
      <h2 className="font-display font-bold">Purchase Orders ({filtered.length} of {orders.length})</h2>
      {!filtered.length && <div className={`${panel} p-5 text-sm text-[#525E58]`}>{orders.length?'No orders match your filters.':'No purchase orders created. An approved recommendation must be executed first.'}</div>}
      {!!filtered.length && <>
        <div className={`hidden lg:block overflow-x-auto ${panel}`}><table className="w-full text-left text-sm"><thead className="bg-[#FAFAFA] text-xs text-[#525E58]"><tr>{['Order ID / Created','Destination','Product','Ordered / Received / Remaining','Estimated cost (₹)','Arrival / State','Linked action'].map(h=><th key={h} className="p-3">{h}</th>)}</tr></thead><tbody className="divide-y divide-[#E4E8E5]">{filtered.map(o=><tr key={o.order_id}><td className="p-3 break-all font-mono text-xs">{o.order_id}<p>{o.created_date}</p></td><td className="p-3">{o.store_name} ({o.store_id})</td><td className="p-3">{o.product_name} ({o.sku_id})</td><td className="p-3 font-mono">{o.original_quantity} / {o.received_quantity} / {o.remaining_quantity}</td><td className="p-3">{formatRupees(o.estimated_purchase_cost)}</td><td className="p-3"><strong>{o.status}</strong><p>ETA {o.arrival_date ?? 'None'}</p><p className="text-xs">Original: {o.original_arrival_date}</p></td><td className="p-3 break-all text-xs">{o.action_id ?? 'Not linked'}</td></tr>)}</tbody></table></div>
        <div className="lg:hidden space-y-3">{filtered.map(o=><div key={o.order_id} className={`${panel} p-4 space-y-2 text-sm`}><p className="font-mono break-all text-xs">{o.order_id}</p><strong>{o.product_name} ({o.sku_id}) · {o.store_name} ({o.store_id})</strong><p>{o.status} · {formatRupees(o.estimated_purchase_cost)}</p><p>Ordered {o.original_quantity} · Received {o.received_quantity} · Remaining {o.remaining_quantity}</p><p>Created {o.created_date} · ETA {o.arrival_date ?? 'None'}</p><p>Original arrival: {o.original_arrival_date}</p><p className="break-all text-xs">Action: {o.action_id ?? 'Not linked'}</p></div>)}</div>
      </>}
      <div className="flex flex-wrap justify-between items-center gap-3"><h2 className="font-display font-bold">AI Replenishment Recommendations ({recs.length} of {recommendations.length})</h2><button type="button" className={btn} onClick={()=>document.getElementById('engine-order-review')?.scrollIntoView({behavior:'smooth'})}>{currentRole==='planner'?'Review AI Recommendations':'View AI Agents'}</button></div>
      <p className="text-xs text-[#525E58]">Recommendations are not purchase orders. {currentRole==='planner'?'Use the existing AI Agents approval controls below.':'Only the planner can manage recommendations in this interface.'}</p>
      {!recs.length && <p className={`${panel} p-4 text-sm`}>No matching recommendations.</p>}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">{recs.map(r=><div key={r.action_id} className={`${panel} p-4 space-y-2 text-sm`}><div className="flex justify-between gap-2"><strong>{r.product_name} ({r.sku_id}) · {r.store_id}</strong><span className="text-xs font-semibold text-[#14532D]">{r.approval_status}</span></div><p className="text-xs font-mono break-all">{r.action_id}</p><p>{r.quantity} units · {formatRupees(r.estimated_purchase_cost)} · ETA {r.arrival_date}</p><p>{r.execution_status}</p>{r.requires_inspection && <p className="text-amber-700 font-semibold text-xs">Physical inspection required</p>}{r.order_id && <p className="text-xs break-all">Linked PO: {r.order_id}</p>}</div>)}</div>
    </>}
  </div>;
};
