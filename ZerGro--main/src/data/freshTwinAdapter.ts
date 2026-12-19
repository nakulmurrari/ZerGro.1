import {
  DATASET_RECORDS,
  PRODUCT_CATALOG,
} from '../../freshtwin-3d-retail-twin/src/data/storeDataset';
import type { StoreSkuRecord } from '../../freshtwin-3d-retail-twin/src/types/twin';

interface EngineInventoryPosition {
  store_id: string;
  sku_id: string;
  quantity: number;
  near_expiry_quantity: number;
  batches: {
    quantity: number;
    remaining_life: number;
  }[];
}

function getFreshnessRisk(
  quantity: number,
  nearExpiry: number,
  freshnessPct: number | null,
): StoreSkuRecord['freshnessRisk'] {
  if (quantity <= 0 || freshnessPct === null) return 'No Stock';
  if (freshnessPct <= 20 || nearExpiry >= quantity * 0.75) return 'Critical';
  if (freshnessPct <= 40) return 'High';
  if (freshnessPct <= 65 || nearExpiry > 0) return 'Moderate';
  return 'Low';
}

export function mergeTwinInventory(
  positions: readonly EngineInventoryPosition[],
): StoreSkuRecord[] {
  const positionsByKey = new Map(
    positions.map((position) => [
      `${position.store_id}:${position.sku_id}`,
      position,
    ]),
  );

  return DATASET_RECORDS.map((record) => {
    const key = `${record.storeId}:${record.productId}`;
    const position = positionsByKey.get(key);
    if (!position) {
      throw new Error(`The simulation inventory is missing ${key}.`);
    }

    const catalog = PRODUCT_CATALOG[record.productId];
    const batchQuantity = position.batches.reduce(
      (total, batch) => total + batch.quantity,
      0,
    );
    if (batchQuantity !== position.quantity) {
      throw new Error(`Inventory quantities do not reconcile for ${key}.`);
    }

    const freshnessPct =
      position.quantity === 0
        ? null
        : Number(
            (
              position.batches.reduce((total, batch) => {
                const batchFreshness = Math.max(
                  0,
                  Math.min(100, (batch.remaining_life / catalog.baseShelfLifeDays) * 100),
                );
                return total + batch.quantity * batchFreshness;
              }, 0) / position.quantity
            ).toFixed(1),
          );
    const nearExpiry = Math.min(
      position.quantity,
      Math.max(0, position.near_expiry_quantity),
    );
    const freshnessRisk = getFreshnessRisk(
      position.quantity,
      nearExpiry,
      freshnessPct,
    );
    const expectedStockout = Math.max(
      0,
      record.predictedDemand - position.quantity,
    );
    const expectedWaste = Math.min(
      nearExpiry,
      Math.max(0, position.quantity - record.predictedDemand),
    );
    const excessInventory = Math.max(
      0,
      position.quantity - record.predictedDemand * 2,
    );
    const risks = [
      expectedWaste > 0 ? 'Urgent Waste Risk' : '',
      expectedStockout > 0 ? 'Stockout Risk' : '',
      excessInventory > 0 ? 'Excess Inventory' : '',
    ].filter(Boolean);

    return {
      ...record,
      inventory: position.quantity,
      nearExpiry,
      freshnessPct,
      freshnessRisk,
      assessmentMethod: 'hybrid',
      expectedStockout,
      expectedWaste,
      excessInventory,
      coverageDays: Number(
        (position.quantity / Math.max(1, record.predictedDemand)).toFixed(2),
      ),
      riskTypes: risks.length > 0 ? risks.join(', ') : 'Healthy Inventory',
    };
  });
}
