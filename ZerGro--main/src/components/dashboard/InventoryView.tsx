import React, { useMemo, useState } from 'react';
import { BarChart2, Minus, Plus, Search, Trash2, X } from 'lucide-react';
import { formatRupees } from '../../data/currency';
import { getDefaultSpoilageAdjustment } from '../../data/seedData';
import {
  InventoryBatch,
  InventoryCategory,
  InventoryStatus,
} from '../../types/zergro';
import { ProductGraphsModal } from './ProductGraphsPanel';

interface InventoryViewProps {
  inventory: InventoryBatch[];
  onAddBatch: (
    batch: Omit<
      InventoryBatch,
      'id' | 'status' | 'markdownPercent' | 'previousCostHistory' | 'wastageHistory' | 'costComparison'
    >
  ) => void;
  onAdjustQuantity: (batchId: string, delta: number) => void;
  onApplyMarkdown: (batchId: string, percent: number) => void;
  onDeleteBatch: (batchId: string) => void;
  externalAddModalOpen: boolean;
  onCloseExternalAddModal: () => void;
}

const CATEGORIES: ('All' | InventoryCategory)[] = [
  'All',
  'Produce',
  'Dairy',
  'Bakery',
  'Cold Beverage',
  'Dry Goods',
];

const STATUSES: ('All' | InventoryStatus)[] = [
  'All',
  'Optimal',
  'Low Stock',
  'Expiring Soon',
];

export const InventoryView: React.FC<InventoryViewProps> = ({
  inventory,
  onAddBatch,
  onAdjustQuantity,
  onApplyMarkdown,
  onDeleteBatch,
  externalAddModalOpen,
  onCloseExternalAddModal,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | InventoryCategory>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | InventoryStatus>('All');
  const [localModalOpen, setLocalModalOpen] = useState(false);
  const [selectedGraphProduct, setSelectedGraphProduct] = useState<InventoryBatch | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<InventoryBatch | null>(null);

  // New batch form fields
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<InventoryCategory>('Produce');
  const [quantity, setQuantity] = useState('50');
  const [unit, setUnit] = useState('cases');
  const [minThreshold, setMinThreshold] = useState('20');
  const [unitCost, setUnitCost] = useState('24.50');
  const [expiryDays, setExpiryDays] = useState('6');
  const [branch, setBranch] = useState('S1');
  const [supplier, setSupplier] = useState('Nilgiri Organic Growers');
  const [formError, setFormError] = useState('');

  const isModalOpen = localModalOpen || externalAddModalOpen;
  const closeModal = () => {
    setLocalModalOpen(false);
    onCloseExternalAddModal();
    setFormError('');
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inventory.filter((item) => {
      const matchesQuery =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.branch.toLowerCase().includes(q) ||
        item.supplier.toLowerCase().includes(q);
      const matchesCat = categoryFilter === 'All' || item.category === categoryFilter;
      const matchesStatus = statusFilter === 'All' || item.status === statusFilter;
      return matchesQuery && matchesCat && matchesStatus;
    });
  }, [inventory, search, categoryFilter, statusFilter]);

  const handleCreateBatch = (e: React.FormEvent) => {
    e.preventDefault();
    const qtyNum = Number(quantity);
    const minNum = Number(minThreshold);
    const costNum = Number(unitCost);
    const expNum = Number(expiryDays);

    if (!sku.trim() || !name.trim()) {
      setFormError('SKU code and product name are required.');
      return;
    }
    if (Number.isNaN(qtyNum) || qtyNum < 0 || Number.isNaN(costNum) || costNum <= 0) {
      setFormError('Quantity and unit cost must be valid positive numbers.');
      return;
    }

    onAddBatch({
      sku: sku.trim().toUpperCase(),
      name: name.trim(),
      category,
      quantity: Math.round(qtyNum),
      unit: unit.trim() || 'cases',
      minThreshold: Math.max(1, Math.round(minNum || 10)),
      unitCost: Number(costNum.toFixed(2)),
      expiryDays: Math.max(1, Math.round(expNum || 5)),
      spoilage_adjustment: getDefaultSpoilageAdjustment(category),
      branch: branch.trim() || 'S1',
      supplier: supplier.trim() || 'Nilgiri Organic Growers',
    });

    setSku('');
    setName('');
    closeModal();
  };

  const statusTextClass = (status: InventoryStatus) => {
    if (status === 'Expiring Soon') return 'text-[#D97706] font-semibold';
    if (status === 'Low Stock') return 'text-[#DC2626] font-semibold';
    return 'text-[#16A34A] font-medium';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#111815]">
            Branch Inventory &amp; Shelf Clearance
          </h1>
          <p className="text-xs text-[#525E58] mt-1">
            {filtered.length} of {inventory.length} product lots · Click Graphs on any product for
            previous cost, wastage, and cost comparison charts
          </p>
        </div>

        <button
          type="button"
          onClick={() => setLocalModalOpen(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg bg-[#14532D] hover:bg-[#15803D] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Add Batch</span>
        </button>
      </div>

      {/* Search & Filter Bar */}
      <div className="rounded-xl border border-[#E4E8E5] bg-white p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-[#525E58] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by SKU, product, branch, or source..."
              aria-label="Search inventory batches"
              className="w-full pl-10 pr-4 py-2.5 min-h-[42px] rounded-lg border border-[#D4DCD7] bg-[#FAFAFA] text-sm text-[#111815] focus:outline-none focus:border-[#14532D] focus:bg-white"
            />
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F3F5F4] border border-[#E4E8E5] overflow-x-auto">
            {STATUSES.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === st
                    ? 'bg-white text-[#111815] shadow-xs'
                    : 'text-[#525E58] hover:text-[#111815]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                categoryFilter === cat
                  ? 'border-[#14532D] bg-[#14532D] text-white'
                  : 'border-[#E4E8E5] bg-white text-[#525E58] hover:text-[#111815]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[#E4E8E5] bg-white p-10 text-center space-y-3">
          <p className="font-display text-lg font-semibold text-[#111815]">
            No batches match the active filters
          </p>
          <p className="text-sm text-[#525E58]">
            Reset your search filters or log a new inventory batch into ZERGRO.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCategoryFilter('All');
                setStatusFilter('All');
              }}
              className="px-4 py-2 rounded-lg border border-[#E4E8E5] text-xs font-semibold text-[#111815] hover:bg-[#F3F5F4] cursor-pointer"
            >
              Clear Filters
            </button>
            <button
              type="button"
              onClick={() => setLocalModalOpen(true)}
              className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold hover:bg-[#15803D] cursor-pointer"
            >
              Add First Batch
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Desktop / Laptop High-Density Data Table */}
          <div className="hidden lg:block rounded-xl border border-[#E4E8E5] bg-white overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E4E8E5] bg-[#FAFAFA] text-xs font-semibold text-[#525E58]">
                  <th className="py-3 px-4">SKU / Product</th>
                  <th className="py-3 px-4">Branch · Source</th>
                  <th className="py-3 px-4 text-right">Stock</th>
                  <th className="py-3 px-4 text-right">Unit Cost (₹)</th>
                  <th className="py-3 px-4 text-right">Shelf Life</th>
                  <th className="py-3 px-4">State</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E8E5] text-sm">
                {filtered.map((batch) => (
                  <tr key={batch.id} className="hover:bg-[#FAFAFA] transition-colors">
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => setSelectedGraphProduct(batch)}
                        className="text-left group cursor-pointer"
                      >
                        <p className="font-semibold text-[#111815] group-hover:text-[#14532D] group-hover:underline">
                          {batch.name}
                        </p>
                        <p className="text-xs text-[#525E58] font-mono">
                          {batch.sku} · {batch.category}
                        </p>
                      </button>
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-sm text-[#111815]">{batch.branch}</p>
                      <p className="text-xs text-[#525E58]">{batch.supplier}</p>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                        <button
                          type="button"
                          onClick={() => onAdjustQuantity(batch.id, -5)}
                          aria-label={`Decrease stock for ${batch.name}`}
                          className="w-7 h-7 rounded border border-[#E4E8E5] inline-flex items-center justify-center hover:bg-[#F3F5F4] cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="min-w-[68px] text-right font-semibold text-[#111815]">
                          {batch.quantity} {batch.unit}
                        </span>
                        <button
                          type="button"
                          onClick={() => onAdjustQuantity(batch.id, 5)}
                          aria-label={`Increase stock for ${batch.name}`}
                          className="w-7 h-7 rounded border border-[#E4E8E5] inline-flex items-center justify-center hover:bg-[#F3F5F4] cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111815]">
                      {formatRupees(batch.unitCost)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111815]">
                      <span className={batch.expiryDays === 0 ? 'text-[#DC2626] font-semibold' : ''}>
                        {batch.expiryDays === 0 ? '0d (Spoiled)' : `${batch.expiryDays}d`}
                      </span>
                      <span className="block text-[11px] text-[#525E58]">
                        {batch.category === 'Produce' || batch.category === 'Dairy' || batch.category === 'Bakery'
                          ? 'Perishable'
                          : 'Non-perishable'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <span className={statusTextClass(batch.status)}>{batch.status}</span>
                      {batch.markdownPercent > 0 && (
                        <span className="block font-mono text-[#14532D]">
                          −{batch.markdownPercent}% clearance
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedGraphProduct(batch)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#F3F5F4] hover:bg-[#14532D] hover:text-white text-xs font-semibold text-[#14532D] transition-colors cursor-pointer"
                        >
                          <BarChart2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Graphs</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onApplyMarkdown(batch.id, batch.markdownPercent > 0 ? 0 : 25)
                          }
                          className="px-2.5 py-1.5 rounded-md border border-[#E4E8E5] hover:border-[#14532D] text-xs font-medium text-[#111815] transition-colors cursor-pointer"
                        >
                          {batch.markdownPercent > 0 ? 'Reset Price' : '25% Clearance'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteCandidate(batch)}
                          aria-label={`Delete ${batch.name}`}
                          className="p-1.5 rounded-md text-[#525E58] hover:text-[#DC2626] hover:bg-red-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile & Tablet Touch-Friendly Cards */}
          <div className="lg:hidden space-y-3">
            {filtered.map((batch) => (
              <div
                key={batch.id}
                className="rounded-xl border border-[#E4E8E5] bg-white p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-[#111815]">{batch.name}</p>
                    <p className="text-xs font-mono text-[#525E58] mt-0.5">
                      {batch.sku} · {batch.category} · {batch.branch}
                    </p>
                  </div>
                  <span className={`text-xs whitespace-nowrap ${statusTextClass(batch.status)}`}>
                    {batch.status}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E4E8E5] text-xs font-mono tabular-nums">
                  <div>
                    <span className="block text-[#525E58]">Stock</span>
                    <strong className="text-[#111815]">
                      {batch.quantity} {batch.unit}
                    </strong>
                  </div>
                  <div>
                    <span className="block text-[#525E58]">Unit Cost (₹)</span>
                    <strong className="text-[#111815]">{formatRupees(batch.unitCost)}</strong>
                  </div>
                  <div>
                    <span className="block text-[#525E58]">Shelf Life</span>
                    <strong className={batch.expiryDays === 0 ? 'text-[#DC2626]' : 'text-[#111815]'}>
                      {batch.expiryDays === 0 ? '0d (Spoiled)' : `${batch.expiryDays}d`}
                    </strong>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onAdjustQuantity(batch.id, -5)}
                      className="px-3 py-2 min-h-[40px] rounded-lg border border-[#E4E8E5] text-xs font-semibold text-[#111815] cursor-pointer"
                    >
                      −5
                    </button>
                    <button
                      type="button"
                      onClick={() => onAdjustQuantity(batch.id, 5)}
                      className="px-3 py-2 min-h-[40px] rounded-lg border border-[#E4E8E5] text-xs font-semibold text-[#111815] cursor-pointer"
                    >
                      +5
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedGraphProduct(batch)}
                      className="inline-flex items-center gap-1 px-3 py-2 min-h-[40px] rounded-lg border border-[#14532D] text-[#14532D] text-xs font-semibold cursor-pointer"
                    >
                      <BarChart2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Graphs</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onApplyMarkdown(batch.id, batch.markdownPercent > 0 ? 0 : 25)}
                    className="px-3.5 py-2 min-h-[40px] rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
                  >
                    {batch.markdownPercent > 0
                      ? `Clearance (−${batch.markdownPercent}%)`
                      : '25% Clearance'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Per-Product Informational Graphs Modal */}
      <ProductGraphsModal
        product={selectedGraphProduct}
        onClose={() => setSelectedGraphProduct(null)}
      />

      {deleteCandidate && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-batch-title"
          className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setDeleteCandidate(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#E4E8E5] p-6">
            <h2 id="delete-batch-title" className="font-display text-lg font-bold text-[#111815]">
              Remove inventory batch?
            </h2>
            <p className="mt-2 text-sm text-[#525E58]">
              Remove <strong className="text-[#111815]">{deleteCandidate.name}</strong> ({deleteCandidate.sku})
              from the active ledger?
            </p>
            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteCandidate(null)}
                className="px-4 py-2.5 rounded-lg border border-[#E4E8E5] text-sm font-medium hover:bg-[#F3F5F4] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteBatch(deleteCandidate.id);
                  setDeleteCandidate(null);
                }}
                className="px-4 py-2.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-semibold cursor-pointer"
              >
                Remove Batch
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Batch Modal */}
      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-batch-title"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white border border-[#E4E8E5] p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-[#E4E8E5]">
              <h2 id="add-batch-title" className="font-display text-lg font-bold text-[#111815]">
                Log New Inventory Batch
              </h2>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close modal"
                className="w-9 h-9 rounded-lg inline-flex items-center justify-center text-[#525E58] hover:bg-[#F3F5F4] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateBatch} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#525E58] mb-1">SKU Code</label>
                  <input
                    type="text"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="ZG-PRD-704"
                    className="w-full px-3 py-2.5 min-h-[42px] rounded-lg border border-[#D4DCD7] text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#525E58] mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as InventoryCategory)}
                    className="w-full px-3 py-2.5 min-h-[42px] rounded-lg border border-[#D4DCD7] text-sm"
                  >
                    {CATEGORIES.filter((c) => c !== 'All').map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#525E58] mb-1">Product Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Organic Honeycrisp Apples (18kg)"
                  className="w-full px-3 py-2.5 min-h-[42px] rounded-lg border border-[#D4DCD7] text-sm"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#525E58] mb-1">Qty</label>
                  <input
                    type="number"
                    min="0"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full px-3 py-2.5 min-h-[42px] rounded-lg border border-[#D4DCD7] text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#525E58] mb-1">Unit</label>
                  <input
                    type="text"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full px-3 py-2.5 min-h-[42px] rounded-lg border border-[#D4DCD7] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#525E58] mb-1">Cost (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.1"
                    value={unitCost}
                    onChange={(e) => setUnitCost(e.target.value)}
                    className="w-full px-3 py-2.5 min-h-[42px] rounded-lg border border-[#D4DCD7] text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#525E58] mb-1">Expiry (d)</label>
                  <input
                    type="number"
                    min="1"
                    value={expiryDays}
                    onChange={(e) => setExpiryDays(e.target.value)}
                    className="w-full px-3 py-2.5 min-h-[42px] rounded-lg border border-[#D4DCD7] text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#525E58] mb-1">
                    Branch / Hub
                  </label>
                  <input
                    type="text"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    className="w-full px-3 py-2.5 min-h-[42px] rounded-lg border border-[#D4DCD7] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#525E58] mb-1">
                    Grower / Source
                  </label>
                  <input
                    type="text"
                    value={supplier}
                    onChange={(e) => setSupplier(e.target.value)}
                    className="w-full px-3 py-2.5 min-h-[42px] rounded-lg border border-[#D4DCD7] text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#525E58] mb-1">
                  Low-Stock Alert Threshold
                </label>
                <input
                  type="number"
                  min="1"
                  value={minThreshold}
                  onChange={(e) => setMinThreshold(e.target.value)}
                  className="w-full px-3 py-2.5 min-h-[42px] rounded-lg border border-[#D4DCD7] text-sm font-mono"
                />
              </div>

              {formError && <p className="text-xs font-medium text-[#DC2626]">{formError}</p>}

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2.5 rounded-lg border border-[#E4E8E5] text-sm font-medium text-[#111815] hover:bg-[#F3F5F4] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-lg bg-[#14532D] hover:bg-[#15803D] text-white text-sm font-semibold cursor-pointer"
                >
                  Save Batch
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
