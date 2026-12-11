import React, { useEffect, useRef, useState } from 'react';
import { CalendarRange } from 'lucide-react';
import { engineApi, type AdvanceDayResult } from '../../data/backendApi';

export function SimulationDayControl({ canAdvance, onDateChanged, onBusyChange }: {
  canAdvance: boolean;
  onDateChanged: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<AdvanceDayResult | null>(null);
  const lock = useRef(false);
  const knownDate = useRef('');
  const changed = useRef(onDateChanged);
  changed.current = onDateChanged;
  useEffect(() => {
    let active = true;
    let reading = false;
    async function refresh() {
      if (lock.current || reading) return;
      reading = true;
      try {
        const health = await engineApi.health();
        if (!active || lock.current) return;
        if (knownDate.current && knownDate.current !== health.simulation_date) {
          setResult(null);
          changed.current();
        }
        knownDate.current = health.simulation_date;
        setDate(health.simulation_date);
      } catch (e) {
        if (active && !lock.current) { setDate(''); setError(String(e)); }
      } finally { reading = false; }
    }
    void refresh();
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, []);
  async function advance() {
    if (!canAdvance || !date || lock.current) return;
    if (!window.confirm(`Close ${date} and advance one simulation day? Unexecuted recommendations will be archived, not executed.`)) return;
    lock.current = true;
    setBusy(true); onBusyChange(true); setError('');
    try {
      const next = await engineApi.advanceDay(date);
      knownDate.current = next.date;
      setDate(next.date); setResult(next); onDateChanged();
    } catch (e) {
      setError(`${String(e)}. Check the simulation date before trying again.`);
      setDate(''); setResult(null);
    } finally { lock.current = false; setBusy(false); onBusyChange(false); }
  }
  return <section className="mb-6 rounded-xl border border-[#E4E8E5] bg-white p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3"><CalendarRange className="w-5 h-5 text-[#14532D]" />
        <div><p className="text-xs text-[#525E58]">Current simulation date</p><p className="font-semibold text-[#111815]">{date || 'Checking engine...'}</p></div>
      </div>
      {canAdvance && <button type="button" disabled={busy || !date} onClick={advance} className="rounded-lg bg-[#14532D] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Advancing...' : 'Advance Day'}</button>}
    </div>
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    {result && <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
      {[[`Opening receipts (${result.date})`, result.opening_receipts], [`Sales (${result.previous_date})`, result.completed_day.sales], [`Waste (${result.previous_date})`, result.completed_day.waste], ['Current inventory', result.total_inventory]].map(([label, value]) => <div key={label} className="rounded-lg bg-[#F3F5F4] p-3"><p className="text-xs text-[#525E58]">{label}</p><p className="text-lg font-semibold">{value}</p></div>)}
    </div>}
    <p className="mt-3 text-xs text-[#525E58]">Simulation only. {canAdvance ? 'Review and execute intended actions before closing the day.' : 'Read-only simulation date.'}</p>
  </section>;
}
