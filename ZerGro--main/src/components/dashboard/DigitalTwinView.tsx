import React, { useEffect, useState } from 'react';
import { engineApi } from '../../data/backendApi';

type Metrics = Record<string, number>;
type Daily = { date: string; waste: number; stockouts: number; revenue: number; sales: number; demand: number; closing_inventory: number };
type Forecast = { date: string; store_id: string; sku_id: string; predicted_demand: number; reference_full_price_demand: number; realized_demand: number; absolute_error: number };
type Decision = { date: string; virtual_status: string; real_approval: boolean; action: { action_id: string; action_type: string; product_name: string; sku_id: string; store_id?: string; source_store?: string; destination_store?: string; quantity?: number; discount?: number; reason: string; expected_profit_change: number; expected_waste_reduction: number; expected_stockout_reduction: number } };
type Data = { summary: { baseline: Metrics; zergro: Metrics }; daily: { baseline: Daily[]; zergro: Daily[] }; comparison: {metric: string; baseline: number; zergro: number}[]; forecasts: Forecast[]; decisions: Decision[] };
const panel = 'rounded-xl border border-[#E4E8E5] bg-white p-5 space-y-4';
const fmt = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
const money = (n: number) => '\u20B9' + fmt(n);
const pct = (a: number, b: number) => a === 0 ? 'N/A' : `${((b-a)/a*100).toFixed(2)}%`;
function unwrap<T>(raw: unknown): T {
  const r = raw as { status?: string; mode?: string; run_id?: string; real_approval?: boolean; data?: T };
  if (!r || r.status !== 'success' || r.mode !== 'simulation' || r.run_id !== 'validated' || r.real_approval !== false || r.data == null) throw new Error('Unexpected saved simulation response.');
  return r.data;
}
export const DigitalTwinView: React.FC = () => {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [metric, setMetric] = useState<'waste'|'stockouts'|'revenue'|'sales'|'closing_inventory'>('stockouts');
  const [filter, setFilter] = useState('All');
  const [day, setDay] = useState('All');
  const [limit, setLimit] = useState(10);
  useEffect(() => {
    let active = true;
    setLoading(true); setError(''); setData(null);
    Promise.all([engineApi.digitalTwinSummary(), engineApi.digitalTwinComparison(), engineApi.digitalTwinDaily(), engineApi.forecastAccuracy(), engineApi.digitalTwinDecisions()]).then(([s,c,d,f,a]) => {
      const next: Data = { summary: unwrap(s), comparison: unwrap(c), daily: unwrap(d), forecasts: unwrap(f), decisions: unwrap(a) };
      const keys = ['simulation_days','initial_inventory','total_waste','total_stockouts','net_contribution','availability_rate','total_demand','total_revenue'];
      if (!next.summary.baseline || !next.summary.zergro || !keys.every(k => Number.isFinite(next.summary.baseline[k]) && Number.isFinite(next.summary.zergro[k])) || !Array.isArray(next.comparison) || !Array.isArray(next.daily.baseline) || !Array.isArray(next.daily.zergro) || !Array.isArray(next.forecasts) || !Array.isArray(next.decisions) || !next.forecasts.length || !next.daily.baseline.length || next.daily.baseline.length !== next.daily.zergro.length || !next.daily.baseline.every(r => next.daily.zergro.some(z => z.date === r.date)) || !next.forecasts.every(r => Number.isFinite(r.predicted_demand) && Number.isFinite(r.reference_full_price_demand)) || !next.decisions.every(r => r.action && r.real_approval === false)) throw new Error('Incomplete simulation data.');
      if (active) setData(next);
    }).catch(e => { if(active) setError(e instanceof Error ? e.message : 'Unable to load simulation'); }).finally(() => { if(active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);
  const b = data?.summary.baseline, z = data?.summary.zergro;
  const rows = data?.daily.baseline.map(r => ({ date: r.date, baseline: r[metric], zergro: data.daily.zergro.find(x => x.date === r.date)![metric] })) ?? [];
  const max = Math.max(1, ...rows.flatMap(r => [r.baseline,r.zergro]));
  const errors = data?.forecasts.map(r => r.predicted_demand-r.reference_full_price_demand) ?? [];
  const abs = errors.reduce((s,e)=>s+Math.abs(e),0);
  const ref = data?.forecasts.reduce((s,r)=>s+r.reference_full_price_demand,0) ?? 0;
  const filtered = data?.decisions.filter(r => (filter==='All'||r.virtual_status===filter)&&(day==='All'||r.date===day)) ?? [];
  return <section className={`${panel} mt-6`}>
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-display text-xl font-bold text-[#111815]">Digital Twin Performance</h2><p className="text-xs text-[#525E58]">Saved simulation · Read-only comparison</p></div><button type="button" disabled={loading} onClick={()=>setReload(n=>n+1)} className="rounded-lg border border-[#14532D] px-3 py-2 text-xs font-semibold text-[#14532D] disabled:opacity-50">Refresh results</button></div>
    {loading && <p role="status">Loading simulation results...</p>}{error && <p role="alert" className="text-red-700 text-sm">{error}</p>}
    {data && b && z && <>
      <p className="rounded-lg bg-[#F3F5F4] p-3 text-xs text-[#525E58]">{b.simulation_days} days; initial inventory {fmt(b.initial_inventory)} units per scenario. These are simulated outcomes, not live store results. Realized demand differs between scenarios. No real approvals or inventory changes are made here.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">{[['Waste change',pct(b.total_waste,z.total_waste)],['Net contribution change',pct(b.net_contribution,z.net_contribution)],['Stockout change',pct(b.total_stockouts,z.total_stockouts)],['ZerGro availability',`${fmt(z.availability_rate)}%`]].map(([label,value])=><div key={label} className="rounded-lg border border-[#E4E8E5] p-4"><p className="text-xs text-[#525E58]">{label}</p><p className="text-2xl font-semibold text-[#14532D]">{value}</p></div>)}</div>
      <div className={panel}><h3 className="font-semibold">Traditional system vs ZerGro</h3><div className="overflow-x-auto"><table className="w-full text-sm text-left"><thead><tr><th>Metric</th><th>Traditional</th><th>ZerGro</th></tr></thead><tbody>{data.comparison.map(r=><tr key={r.metric} className="border-t border-[#E4E8E5]"><td className="py-2">{r.metric.replace(/_/g,' ')}</td><td>{/revenue|margin$|cost|contribution/.test(r.metric)?money(r.baseline):fmt(r.baseline)}{ /rate$|percentage$/.test(r.metric)?'%':''}</td><td>{/revenue|margin$|cost|contribution/.test(r.metric)?money(r.zergro):fmt(r.zergro)}{ /rate$|percentage$/.test(r.metric)?'%':''}</td></tr>)}</tbody></table></div></div>
      <div className={panel}><div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold">Daily performance</h3><select aria-label="Daily metric" value={metric} onChange={e=>setMetric(e.target.value as typeof metric)} className="border rounded-lg p-2 text-xs">{['stockouts','waste','revenue','sales','closing_inventory'].map(m=><option key={m} value={m}>{m.replace(/_/g,' ')}</option>)}</select></div><p className="text-xs text-[#525E58]">Gray: Traditional · Green: ZerGro</p>{rows.map(r=><div key={r.date} className="grid grid-cols-[80px_1fr] gap-2 items-center text-xs"><span>{r.date.slice(5)}</span><div className="space-y-1">{([['baseline','#94A3B8'],['zergro','#14532D']] as const).map(([k,color])=><div key={k} className="flex items-center gap-2"><div className="flex-1 bg-[#F3F5F4] rounded"><div className="h-3 rounded" style={{width:`${r[k]/max*100}%`,background:color}}/></div><span className="w-24 text-right">{metric==='revenue'?money(r[k]):fmt(r[k])}</span></div>)}</div></div>)}</div>
      <div className={panel}><h3 className="font-semibold">Demand forecast accuracy</h3><p className="text-xs text-[#525E58]">{errors.length} simulated forecasts compared with reference full-price demand, not discounted realized demand.</p><div className="grid grid-cols-3 gap-2 text-sm"><div>MAE<br/><strong>{fmt(abs/errors.length)}</strong></div><div>RMSE<br/><strong>{fmt(Math.sqrt(errors.reduce((s,e)=>s+e*e,0)/errors.length))}</strong></div><div>WAPE<br/><strong>{ref>0?`${fmt(abs/ref*100)}%`:'N/A'}</strong></div></div></div>
      <div className={panel}><h3 className="font-semibold">Simulated agent decision history</h3><p className="text-xs text-[#525E58]">{data.decisions.length} decisions · {data.decisions.filter(r=>r.virtual_status==='Simulated').length} simulated · {data.decisions.filter(r=>r.virtual_status==='Held for inspection').length} held for inspection. Expected impacts are estimates, not realized gains.</p><div className="flex flex-wrap gap-2"><select aria-label="Virtual status" className="border rounded p-2 text-xs" value={filter} onChange={e=>{setFilter(e.target.value);setLimit(10);}}>{['All',...new Set(data.decisions.map(r=>r.virtual_status))].map(v=><option key={v}>{v}</option>)}</select><select aria-label="Decision date" className="border rounded p-2 text-xs" value={day} onChange={e=>{setDay(e.target.value);setLimit(10);}}>{['All',...new Set(data.decisions.map(r=>r.date))].map(v=><option key={v}>{v}</option>)}</select></div>{filtered.slice(0,limit).map((r,i)=><article key={`${r.date}-${r.action.action_id}-${i}`} className="border border-[#E4E8E5] rounded-lg p-3 text-sm space-y-1"><div className="flex flex-wrap justify-between gap-2"><strong>{r.action.action_type} — {r.action.product_name}</strong><span>{r.virtual_status}</span></div><p className="text-xs">{r.date} · {r.action.store_id ?? `${r.action.source_store} → ${r.action.destination_store}`} · {r.action.discount!=null?`${r.action.discount}% discount`:`${r.action.quantity??'—'} units`}</p><p className="text-xs">Expected profit change: {money(r.action.expected_profit_change)} · Waste reduction: {fmt(r.action.expected_waste_reduction)} · Stockout reduction: {fmt(r.action.expected_stockout_reduction)}</p><p className="text-xs text-[#525E58]">{r.action.reason}</p></article>)}<p className="text-xs">Showing {Math.min(limit,filtered.length)} of {filtered.length}</p>{limit<filtered.length&&<button type="button" className="border rounded-lg px-3 py-2 text-xs" onClick={()=>setLimit(n=>n+20)}>Show more</button>}</div>
    </>}
  </section>;
};
