import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Search, RefreshCw, Lock, Package } from 'lucide-react';

import { formatRupees } from '../../data/currency';
import { loadSimulationInventory } from '../../data/inventoryAdapter';

type InventoryData = Awaited<
  ReturnType<typeof loadSimulationInventory>
>;

export const SimulationInventoryView: React.FC = () => {
  const [data, setData] = useState<InventoryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [store, setStore] = useState('All');
  const [status, setStatus] = useState('All');

  const requestVersion = useRef(0);
  const [lastUpdated, setLastUpdated] = useState('');

  const refresh = useCallback(async () => {
    const version = ++requestVersion.current;
    setLoading(true);
    setError('');
    try {
      const result = await loadSimulationInventory();
      if (version !== requestVersion.current) return;
      setData(result);
      setLastUpdated(new Date().toLocaleTimeString('en-IN'));
    } catch (err) {
      if (version !== requestVersion.current) return;
      setData(null);
      setError(err instanceof Error ? err.message : 'Unable to load inventory.');
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const update = () => { void refresh(); };
    window.addEventListener('zergro:inventory-changed', update);
    window.addEventListener('focus', update);
    void refresh();
    return () => {
      ++requestVersion.current;
      window.removeEventListener('zergro:inventory-changed', update);
      window.removeEventListener('focus', update);
    };
  }, [refresh]);

  const batches = data?.batches ?? [];

  const categories = [
    ...new Set(batches.map(batch => batch.category)),
  ].sort();

  const stores = [
    ...new Set(
      data?.positions.map(position => position.store_id) ?? []
    ),
  ].sort();

  const filtered = batches.filter(batch => {
    const query = search.trim().toLowerCase();

    const matchesSearch = [
      batch.name,
      batch.sku,
      batch.batchId,
      batch.storeId,
      batch.storeName,
    ].some(value =>
      value.toLowerCase().includes(query)
    );

    return (
      matchesSearch &&
      (category === 'All' || batch.category === category) &&
      (store === 'All' || batch.storeId === store) &&
      (status === 'All' || batch.status === status)
    );
  });

  const nearExpiry = batches
    .filter(batch => batch.expiryDays > 0 && batch.expiryDays <= 2)
    .reduce((total, batch) => total + batch.quantity, 0);

  const totalValue = batches.reduce(
    (total, batch) =>
      total + batch.quantity * batch.unitCost,
    0
  );

  const statusColor = (value: string) => {
    if (value === 'Expired' || value === 'Critical') {
      return 'bg-red-100 text-red-700';
    }

    if (value === 'Expiring Soon') {
      return 'bg-amber-100 text-amber-800';
    }

    return 'bg-green-100 text-green-800';
  };

  const selectClass =
    'w-full rounded-lg border border-[#D4DCD7] bg-white px-3 py-2.5 text-sm';

  return (
    <section className="space-y-5">

      {/* Page heading */}
      <div className="flex flex-wrap items-center justify-between gap-4">

        <div>
          <div className="flex items-center gap-2">
            <Package className="h-6 w-6 text-[#14532D]" />

            <h1 className="font-display text-2xl font-bold text-[#111815]">
              Branch Inventory & Shelf Clearance
            </h1>
          </div>

          <p className="mt-1 text-sm text-[#525E58]">
            Intelligence Engine · Simulation inventory
          </p>
        </div>

        <button
          type="button"
          onClick={refresh}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg bg-[#14532D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#15803D] disabled:opacity-50"
        >
          <RefreshCw
            className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}
          />

          {loading ? 'Loading...' : 'Refresh inventory'}
        </button>

      </div>

      {/* Read-only notice */}
      <div className="flex items-start gap-3 rounded-xl border border-[#D4DCD7] bg-[#F3F5F4] p-4">

        <Lock className="mt-0.5 h-5 w-5 text-[#14532D]" />

        <div>
          <p className="text-sm font-semibold text-[#14532D]">
            Read-only simulation inventory
          </p>

          <p className="mt-1 text-xs text-[#525E58]">
            Stock quantities and expiry information are retrieved
            from the Intelligence Engine. Inventory actions require
            the human approval workflow.
          </p>
        </div>

      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {loading && !data && (
        <div className="rounded-xl border border-[#D4DCD7] bg-white p-8 text-center text-sm text-[#525E58]">
          Loading simulation inventory...
        </div>
      )}

      {data && (
        <>

          <p className="text-xs text-[#525E58]">
            Simulation date: {data.date}
            {lastUpdated && ` | Last synced: ${lastUpdated}`}
            {loading ? ' · Refreshing snapshot...' : ''}
          </p>

          {/* Inventory summary */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">

            {[
              {
                label: 'Total stock',
                value: `${data.totalInventory.toLocaleString('en-IN')} units`,
              },
              {
                label: 'Inventory positions',
                value: data.totalPositions,
              },
              {
                label: 'Near-expiry stock',
                value: `${nearExpiry} units`,
              },
              {
                label: 'Inventory cost value',
                value: formatRupees(totalValue),
              },
            ].map(metric => (
              <article
                key={metric.label}
                className="rounded-xl border border-[#E4E8E5] bg-white p-4"
              >
                <p className="text-xs text-[#525E58]">
                  {metric.label}
                </p>

                <p className="mt-2 text-xl font-bold text-[#111815]">
                  {metric.value}
                </p>
              </article>
            ))}

          </div>

          {/* Search and filters */}
          <div className="rounded-xl border border-[#E4E8E5] bg-white p-4">

            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">

              <div className="relative">

                <Search className="absolute left-3 top-3 h-4 w-4 text-[#525E58]" />

                <input
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                  placeholder="Search product, SKU, store..."
                  aria-label="Search inventory"
                  className="w-full rounded-lg border border-[#D4DCD7] py-2.5 pl-9 pr-3 text-sm"
                />

              </div>

              <select
                value={category}
                onChange={event => setCategory(event.target.value)}
                className={selectClass}
                aria-label="Filter category"
              >
                <option value="All">All categories</option>

                {categories.map(item => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>

              <select
                value={store}
                onChange={event => setStore(event.target.value)}
                className={selectClass}
                aria-label="Filter store"
              >
                <option value="All">All stores</option>

                {stores.map(item => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>

              <select
                value={status}
                onChange={event => setStatus(event.target.value)}
                className={selectClass}
                aria-label="Filter expiry status"
              >
                <option value="All">All statuses</option>
                <option value="Normal Shelf Life">Normal Shelf Life</option>
                <option value="Expiring Soon">Expiring Soon</option>
                <option value="Critical">Critical</option>
                <option value="Expired">Expired</option>
              </select>

            </div>

            <p className="mt-3 text-xs text-[#525E58]">
              Showing {filtered.length} of {batches.length} batches
              {' · '}
              {filtered.reduce(
                (total, batch) => total + batch.quantity,
                0
              )} units
            </p>

          </div>

          {/* Inventory table */}
          <div className="overflow-hidden rounded-xl border border-[#E4E8E5] bg-white">

            <div className="overflow-x-auto">

              <table className="w-full text-left text-sm">

                <thead className="bg-[#F3F5F4] text-xs text-[#525E58]">

                  <tr>
                    {[
                      'Product',
                      'Batch ID',
                      'Category',
                      'Store',
                      'Quantity',
                      'Unit Cost (₹)',
                      'Base Selling Price',
                      'Remaining Shelf Life',
                      'Status',
                    ].map(label => (
                      <th
                        key={label}
                        className="whitespace-nowrap px-4 py-3 font-semibold"
                      >
                        {label}
                      </th>
                    ))}
                  </tr>

                </thead>

                <tbody className="divide-y divide-[#E4E8E5]">

                  {filtered.map(batch => (
                    <tr
                      key={batch.id}
                      className="hover:bg-[#F3F5F4]"
                    >

                      <td className="whitespace-nowrap px-4 py-4">
                        <p className="font-semibold text-[#111815]">
                          {batch.name}
                        </p>

                        <p className="text-xs text-[#525E58]">
                          {batch.sku}
                        </p>
                      </td>

                      <td className="px-4 py-4 text-xs">
                        {batch.batchId}
                      </td>

                      <td className="px-4 py-4">
                        {batch.category}
                      </td>

                      <td className="whitespace-nowrap px-4 py-4">
                        <p>{batch.storeName}</p>

                        <p className="text-xs text-[#525E58]">
                          {batch.storeId}
                        </p>
                      </td>

                      <td className="whitespace-nowrap px-4 py-4 font-semibold">
                        {batch.quantity} units
                      </td>

                      <td className="px-4 py-4">
                        {formatRupees(batch.unitCost)}
                      </td>

                      <td className="px-4 py-4">
                        {formatRupees(batch.sellingPrice)}
                      </td>

                      <td className="whitespace-nowrap px-4 py-4">
                        {batch.expiryDays} / {batch.originalShelfLife} days
                      </td>

                      <td className="whitespace-nowrap px-4 py-4">

                        <span
                          className={`rounded-full px-3 py-1 text-xs font-medium ${statusColor(batch.status)}`}
                        >
                          {batch.status}
                        </span>

                      </td>

                    </tr>
                  ))}

                  {filtered.length === 0 && (
                    <tr>
                      <td
                        colSpan={9}
                        className="p-8 text-center text-sm text-[#525E58]"
                      >
                        No inventory batches match your filters.
                      </td>
                    </tr>
                  )}

                </tbody>

              </table>

            </div>

          </div>

          <p className="text-xs text-[#525E58]">
            Source: ZerGro Intelligence Engine and simulation master
            datasets. Prices are master-data prices. Shelf-life
            status is not a food-safety certification.
          </p>

        </>
      )}

    </section>
  );
};
