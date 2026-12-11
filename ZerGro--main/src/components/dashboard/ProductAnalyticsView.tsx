import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { formatRupees } from '../../data/currency';
import { InventoryBatch, InventoryCategory } from '../../types/zergro';
import { ProductGraphsPanel } from './ProductGraphsPanel';

interface ProductAnalyticsViewProps {
  inventory: InventoryBatch[];
}

const CATEGORIES: ('All' | InventoryCategory)[] = [
  'All',
  'Produce',
  'Dairy',
  'Bakery',
  'Cold Beverage',
  'Dry Goods',
];

export const ProductAnalyticsView: React.FC<ProductAnalyticsViewProps> = ({ inventory }) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | InventoryCategory>('All');
  const [selectedId, setSelectedId] = useState<string>(inventory[0]?.id ?? '');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inventory.filter((item) => {
      const matchesCat = categoryFilter === 'All' || item.category === categoryFilter;
      const matchesQ =
        !q || item.name.toLowerCase().includes(q) || item.sku.toLowerCase().includes(q);
      return matchesCat && matchesQ;
    });
  }, [inventory, search, categoryFilter]);

  const activeProduct =
    filtered.find((item) => item.id === selectedId) ?? filtered[0] ?? inventory[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#111815]">
          Product Cost, Wastage &amp; Comparison Graphs
        </h1>
        <p className="text-xs text-[#525E58] mt-1">
          Select any grocery product to inspect its 6-month previous cost curve, wastage reduction,
          and market cost comparison
        </p>
      </div>

      {/* Product Selector Bar */}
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
              placeholder="Filter products by SKU or name..."
              aria-label="Filter products"
              className="w-full pl-10 pr-4 py-2.5 min-h-[42px] rounded-lg border border-[#D4DCD7] bg-[#FAFAFA] text-sm text-[#111815] focus:outline-none focus:border-[#14532D] focus:bg-white"
            />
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

        {/* Clickable Product List Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2">
          {filtered.map((item) => {
            const isSelected = activeProduct?.id === item.id;
            const latestWaste = item.wastageHistory[item.wastageHistory.length - 1]?.wastedKg ?? 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedId(item.id)}
                className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-[#14532D] bg-[#F3F5F4]'
                    : 'border-[#E4E8E5] bg-white hover:border-[#C2CBC5]'
                }`}
              >
                <p className="text-xs font-mono text-[#525E58] truncate">{item.sku}</p>
                <p className="text-sm font-semibold text-[#111815] truncate mt-0.5">{item.name}</p>
                <p className="text-xs font-mono tabular-nums text-[#525E58] mt-1">
                  {formatRupees(item.unitCost)} · {latestWaste} kg waste/mo
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Product Full 3-Graph View */}
      {activeProduct ? (
        <div className="rounded-2xl border border-[#E4E8E5] bg-white p-5 sm:p-6">
          <ProductGraphsPanel product={activeProduct} />
        </div>
      ) : (
        <div className="rounded-xl border border-[#E4E8E5] bg-white p-8 text-center text-sm text-[#525E58]">
          No products match your search query.
        </div>
      )}
    </div>
  );
};
