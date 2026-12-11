
import productCsv from '../../perishable-inventory-sim/data/synthetic/product_master.csv?raw';
import storeCsv from '../../perishable-inventory-sim/data/synthetic/store_master.csv?raw';
import { engineApi } from './backendApi';

interface EngineBatch {
  batch_id: string;
  quantity: number;
  remaining_life: number;
}

interface EnginePosition {
  store_id: string;
  sku_id: string;
  quantity: number;
  near_expiry_quantity: number;
  batches: EngineBatch[];
}

interface EngineInventoryResponse {
  status: string;
  mode: string;
  date: string;
  total_positions: number;
  total_inventory: number;
  inventory: EnginePosition[];
}

export interface SimulationBatch {
  id: string;
  batchId: string;
  sku: string;
  name: string;
  category: string;
  storeId: string;
  storeName: string;
  quantity: number;
  unitCost: number;
  sellingPrice: number;
  expiryDays: number;
  originalShelfLife: number;
  status: string;
}

function parseCsv(text: string) {
  const [header, ...lines] = text.trim().split(/\r?\n/);
  const columns = header.replace(/^\uFEFF/, '').split(',');

  return lines.filter(line => line.trim()).map(line => {
    const values = line.split(',');

    return Object.fromEntries(
      columns.map((column, index) => [
        column.trim(),
        values[index]?.trim() ?? '',
      ])
    );
  });
}

const products = new Map(
  parseCsv(productCsv).map(product => [
    product.sku_id,
    product,
  ])
);

const stores = new Map(
  parseCsv(storeCsv).map(store => [
    store.store_id,
    store,
  ])
);

export async function loadSimulationInventory() {
  const response =
    await engineApi.inventory() as EngineInventoryResponse;

  if (
    response.status !== 'success' ||
    !Array.isArray(response.inventory)
  ) {
    throw new Error('Invalid engine inventory response');
  }

  const batches: SimulationBatch[] = [];

  for (const position of response.inventory) {
    const product = products.get(position.sku_id);
    const store = stores.get(position.store_id);

    if (!product || !store) {
      throw new Error(
        `Missing master data for ${position.store_id}/${position.sku_id}`
      );
    }

    for (const batch of position.batches) {
      const expiry = batch.remaining_life;

      batches.push({
        id: `${position.store_id}-${position.sku_id}-${batch.batch_id}`,
        batchId: batch.batch_id,
        sku: position.sku_id,
        name: product.product_name,
        category: product.category,
        storeId: position.store_id,
        storeName: store.store_name,
        quantity: batch.quantity,
        unitCost: Number(product.cost_price),
        sellingPrice: Number(product.selling_price),
        expiryDays: expiry,
        originalShelfLife: Number(product.shelf_life_days),
        status:
          expiry <= 0
            ? 'Expired'
            : expiry === 1
              ? 'Critical'
              : expiry === 2
                ? 'Expiring Soon'
                : 'Normal Shelf Life',
      });
    }
  }

  const totalQuantity = batches.reduce(
    (sum, batch) => sum + batch.quantity,
    0
  );

  if (totalQuantity !== response.total_inventory) {
    throw new Error('Inventory quantity reconciliation failed');
  }

  return {
    date: response.date,
    totalPositions: response.total_positions,
    totalInventory: response.total_inventory,
    positions: response.inventory,
    batches,
  };
}

