import React, { useEffect, useRef, useState } from 'react';

import { InventoryBatch } from '../../types/zergro';

import {
  EngineAction,
  EngineAnalysis,
  EngineRecord,
} from '../../data/agentsApi';
import { runAgents } from '../../data/agentsApi';

import { engineApi } from '../../data/backendApi';
import { ApprovalOverview } from './ApprovalOverview';

interface AgentsViewProps {
  inventory: InventoryBatch[];
  workspaceContext: string;
  sectionLabel: string;
  planner: string;
  canManage: boolean;
}

function format(value: unknown): string {
  if (value === undefined || value === null) {
    return 'Not available';
  }

  if (typeof value === 'number') {
    return value.toLocaleString('en-IN', {
      maximumFractionDigits: 2,
    });
  }

  if (Array.isArray(value)) {
    return value.map(String).join(', ') || 'None';
  }

  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }

  return String(value);
}

function sum(
  records: EngineRecord[],
  field: string
): number {
  return records.reduce((total, row) => {
    const value = row[field];
    return total + (
      typeof value === 'number' ? value : 0
    );
  }, 0);
}

function unitProfitLoss(sellingPrice: unknown, costPrice: unknown): number | undefined {
  if (
    typeof sellingPrice !== 'number' ||
    !Number.isFinite(sellingPrice) ||
    typeof costPrice !== 'number' ||
    !Number.isFinite(costPrice)
  ) {
    return undefined;
  }

  return Math.round((sellingPrice - costPrice) * 100) / 100;
}

function Metric({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-[#E4E8E5] bg-white p-3">
      <p className="text-xs text-[#525E58]">
        {label}
      </p>

      <p className="mt-1 text-xl font-bold text-[#111815]">
        {value}
      </p>
    </div>
  );
}

function AgentCard({
  title,
  records,
  fields,
}: {
  title: string;
  records: EngineRecord[];
  fields: { key: string; label: string }[];
}) {
  return (
    <article className="rounded-xl border border-[#E4E8E5] bg-white p-5">

      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold text-[#111815]">
          {title}
        </h2>

        <span className="text-xs font-semibold text-[#14532D]">
          {records.length} records
        </span>
      </div>

      {records.length === 0 && (
        <p className="mt-3 text-sm text-[#525E58]">
          No records for the selected filter.
        </p>
      )}

      <div className="mt-3 max-h-80 overflow-auto space-y-3">
        {records.map((row, index) => (
          <div
            key={index}
            className="rounded-lg bg-[#F3F5F4] p-3"
          >
            <p className="text-sm font-semibold text-[#111815]">
              {format(row.product_name)}
              {' · '}
              {format(row.sku_id)}
            </p>

            <p className="mt-1 text-xs text-[#525E58]">
              {row.source_store
                ? `${format(row.source_store)} → ${format(row.destination_store)}`
                : format(row.store_id)}
            </p>

            <div className="mt-3 space-y-1">
              {fields.map((field) => (
                <div
                  key={field.key}
                  className="flex justify-between gap-3 text-xs"
                >
                  <span className="text-[#525E58]">
                    {field.label}
                  </span>

                  <span className="text-right font-medium text-[#111815]">
                    {format(row[field.key])}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </article>
  );
}

export const AgentsView: React.FC<AgentsViewProps> = ({
  inventory,
  workspaceContext,
  sectionLabel,
  planner,
  canManage,
}) => {
  const [result, setResult] =
    useState<EngineAnalysis | null>(null);

  const [loading, setLoading] = useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const [store, setStore] = useState('All');

  const [product, setProduct] = useState('All');

  const [explanations, setExplanations] =
    useState<Record<string, EngineRecord>>({});

  const [explanationErrors, setExplanationErrors] =
    useState<Record<string, string>>({});

  const [explaining, setExplaining] =
    useState<string | null>(null);

  const explanationEpoch = useRef(0);
  const [approvalRefreshKey, setApprovalRefreshKey] = useState(0);
  const [llmDecision, setLlmDecision] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      explanationEpoch.current += 1;
      setLoading(true);
      setError(null);
      setExplanations({});
      setExplanationErrors({});

      const forecasts = inventory.map((batch) => ({
        store_id: batch.branch,
        sku_id: batch.sku,
        product_name: batch.name,
        predicted_demand: null,
        historical_average: null,
        model_mae: null,
        model_wape: null,
      }));
      const freshness = inventory.map((batch) => ({
        store_id: batch.branch,
        sku_id: batch.sku,
        product_name: batch.name,
        total_inventory: batch.quantity,
        average_freshness: null,
        near_expiry_quantity: batch.expiryDays <= 2 ? batch.quantity : 0,
        overall_risk: batch.expiryDays <= 2 ? 'Urgent' : batch.quantity <= batch.minThreshold ? 'Low stock' : 'No loaded expiry risk',
        assessment_method: 'Active inventory expiryDays field',
        requires_inspection: batch.expiryDays <= 2,
      }));
      const risks = inventory.map((batch) => ({
        store_id: batch.branch,
        sku_id: batch.sku,
        product_name: batch.name,
        expected_stockout: Math.max(0, batch.minThreshold - batch.quantity),
        expected_waste: batch.expiryDays <= 2 ? batch.quantity : 0,
        excess_inventory: Math.max(0, batch.quantity - batch.minThreshold),
        inventory_coverage_days: batch.expiryDays,
        risk_types: batch.expiryDays <= 2 ? 'Near expiry' : batch.quantity <= batch.minThreshold ? 'Below minimum threshold' : 'None indicated',
      }));
      const replenishment = inventory
        .filter((batch) => batch.quantity < batch.minThreshold)
        .map((batch) => ({
          store_id: batch.branch,
          sku_id: batch.sku,
          product_name: batch.name,
          recommended_quantity: batch.minThreshold - batch.quantity,
          recommended_action: 'Restock to loaded minimum threshold',
          estimated_purchase_cost: (batch.minThreshold - batch.quantity) * batch.unitCost,
        }));
      const markdown = inventory
        .filter((batch) => batch.expiryDays <= 2)
        .map((batch) => ({
          store_id: batch.branch,
          sku_id: batch.sku,
          product_name: batch.name,
          recommended_discount: batch.expiryDays <= 1 ? 50 : 30,
          original_selling_price: batch.unitCost,
          cost_price: batch.unitCost,
          new_selling_price: batch.unitCost * (1 - (batch.expiryDays <= 1 ? 0.5 : 0.3)),
          recommended_action: 'Clear short-dated loaded inventory',
        }));
      const transfers = inventory
        .filter((batch) => batch.quantity > batch.minThreshold)
        .flatMap((source) => inventory
          .filter((destination) =>
            destination.branch !== source.branch &&
            destination.sku === source.sku &&
            destination.quantity < destination.minThreshold
          )
          .map((destination) => ({
            source_store: source.branch,
            destination_store: destination.branch,
            sku_id: source.sku,
            product_name: source.name,
            recommended_quantity: Math.min(
              source.quantity - source.minThreshold,
              destination.minThreshold - destination.quantity,
            ),
            expected_waste_reduction: null,
            expected_stockout_reduction: null,
            expected_profit_change: null,
          })));

      const selectedActions: EngineAction[] = [
        ...replenishment.map((row, index) => ({
          action_id: `live-replenishment-${row.store_id}-${row.sku_id}-${index}`,
          action_type: 'Replenishment',
          product_name: row.product_name,
          sku_id: row.sku_id,
          store_id: row.store_id,
          quantity: row.recommended_quantity,
          expected_profit_change: 0,
          expected_waste_reduction: 0,
          expected_stockout_reduction: row.recommended_quantity,
          approval_status: 'Dataset derived',
          execution_status: 'Not executed',
          requires_inspection: false,
          reason: row.recommended_action,
        })),
        ...markdown.map((row, index) => ({
          action_id: `live-markdown-${row.store_id}-${row.sku_id}-${index}`,
          action_type: 'Markdown',
          product_name: row.product_name,
          sku_id: row.sku_id,
          store_id: row.store_id,
          discount: row.recommended_discount,
          expected_profit_change: 0,
          expected_waste_reduction: 0,
          expected_stockout_reduction: 0,
          approval_status: 'Dataset derived',
          execution_status: 'Not executed',
          requires_inspection: true,
          reason: row.recommended_action,
        })),
        ...transfers.map((row, index) => ({
          action_id: `live-transfer-${row.source_store}-${row.destination_store}-${row.sku_id}-${index}`,
          action_type: 'Transfer',
          product_name: row.product_name,
          sku_id: row.sku_id,
          source_store: row.source_store,
          destination_store: row.destination_store,
          quantity: row.recommended_quantity,
          expected_profit_change: 0,
          expected_waste_reduction: 0,
          expected_stockout_reduction: row.recommended_quantity,
          approval_status: 'Dataset derived',
          execution_status: 'Not executed',
          requires_inspection: false,
          reason: 'Source quantity is above its loaded threshold and destination is below its loaded threshold.',
        })),
      ];

      setResult({
        forecasts,
        freshness,
        risks,
        replenishment,
        markdown,
        transfers,
        plan: {
          date: new Date().toISOString().slice(0, 10),
          evaluation_days: 1,
          optimization_method: 'Live state evaluation using loaded inventory fields',
          evaluated_scenarios: inventory.length,
          selected_action_count: selectedActions.length,
          selected_actions: selectedActions,
          inspection_alert_count: freshness.filter((row) => row.requires_inspection).length,
          inspection_quantity: freshness.reduce((total, row) => total + (row.requires_inspection ? Number(row.near_expiry_quantity) : 0), 0),
          total_expected_impact: {},
          baseline_metrics: {},
          optimized_metrics: {},
          requires_approval: false,
        },
        cached: false,
      });

      const primary = inventory[0];
      const sourceSurplus = inventory.find((batch) => batch.quantity > batch.minThreshold);
      const destinationShortage = inventory.find((batch) =>
        sourceSurplus &&
        batch.sku === sourceSurplus.sku &&
        batch.branch !== sourceSurplus.branch &&
        batch.quantity < batch.minThreshold
      );

      try {
        const llm = await runAgents({
          workspace_context: workspaceContext,
          sales_data: 'Unavailable: no historical sales record is loaded for this active dashboard state.',
          holiday: 'Unavailable: no active holiday/event dataset is loaded.',
          weather: 'Unavailable: no weather value is included in the loaded inventory dataset.',
          price: primary ? `Loaded unit cost: ${primary.unitCost} per ${primary.unit}` : 'Unavailable: no loaded product price.',
          product: primary ? `${primary.name} (${primary.sku})` : 'Unavailable: no loaded product.',
          printed_expiry: 'Unavailable: printed expiry dates are not loaded.',
          fridge_temp_c: 0,
          storage_hours: 0,
          batch_age_hours: 0,
          inventory_data: JSON.stringify(inventory),
          product_days_left: primary?.expiryDays ?? 0,
          demand: 'Unavailable: no historical demand record is loaded for this active dashboard state.',
          sale_price_per_unit: primary?.unitCost ?? 0,
          from_store: sourceSurplus?.branch ?? 'Unavailable',
          to_store: destinationShortage?.branch ?? 'Unavailable',
          distance_km: 0,
          destination_demand: destinationShortage ? `Minimum threshold ${destinationShortage.minThreshold}; current quantity ${destinationShortage.quantity}.` : 'Unavailable: no loaded destination shortage.',
          transfer_qty: sourceSurplus && destinationShortage
            ? Math.min(sourceSurplus.quantity - sourceSurplus.minThreshold, destinationShortage.minThreshold - destinationShortage.quantity)
            : 1,
          transport_cost: 0,
          benefit_per_unit: 0,
        });
        if (active) setLlmDecision(llm.final_decision);
      } catch (llmError) {
        if (active) setLlmDecision(`LLM unavailable: ${llmError instanceof Error ? llmError.message : 'Unable to contact Ollama.'}`);
      } finally {
        if (active) setLoading(false);
      }
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [inventory, workspaceContext]);

  const handleExplain = async (actionId: string) => {
    const epoch = explanationEpoch.current;
    setExplaining(actionId);

    setExplanationErrors((previous) => ({
      ...previous,
      [actionId]: '',
    }));

    try {
      const response = await engineApi.explainAction(
        actionId,
        true
      );

      if (epoch !== explanationEpoch.current) return;
      setExplanations((previous) => ({
        ...previous,
        [actionId]: response as EngineRecord,
      }));
    } catch (err) {
      if (epoch !== explanationEpoch.current) return;
      setExplanationErrors((previous) => ({
        ...previous,
        [actionId]:
          err instanceof Error
            ? err.message
            : 'Explanation unavailable.',
      }));
    } finally {
      setExplaining(null);
    }
  };

  const refreshActions = async () => {
    const response = await engineApi.actions() as {
      status: string;
      actions: EngineAction[];
    };
    if (response.status !== 'success' || !Array.isArray(response.actions)) {
      throw new Error('Unable to retrieve updated recommendations.');
    }
    explanationEpoch.current += 1;
    setResult(previous => previous ? {
      ...previous,
      plan: {
        ...previous.plan,
        selected_actions: response.actions,
        selected_action_count: response.actions.length,
      },
    } : previous);
    setExplanations({});
    setExplanationErrors({});
    setApprovalRefreshKey(value => value + 1);
  };

  const filterRecords = (
    records: EngineRecord[]
  ): EngineRecord[] => {
    return records.filter((row) => {
      const storeMatches =
        store === 'All' ||
        row.store_id === store ||
        row.source_store === store ||
        row.destination_store === store;

      const productMatches =
        product === 'All' ||
        row.sku_id === product;

      return storeMatches && productMatches;
    });
  };

  const stores = result
    ? [...new Set(
        result.forecasts.map(
          (row) => String(row.store_id)
        )
      )].sort()
    : [];

  const products = result
    ? Array.from(
        new Map(
          result.forecasts.map((row) => [
            String(row.sku_id),
            String(row.product_name),
          ])
        )
      )
    : [];

  const selectedActions =
    result?.plan.selected_actions.filter(
      (action) =>
        filterRecords([action]).length > 0
    ) ?? [];

  return (
    <section className="space-y-6">

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
            >
              {error}
            </p>
          )}

          {result && (
            <section aria-live="polite" className="space-y-5">

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">

                <Metric
                  label="Predicted demand (units)"
                  value={format(
                    sum(result.forecasts, 'predicted_demand')
                  )}
                />

                <Metric
                  label="Near-expiry units"
                  value={format(
                    sum(result.freshness, 'near_expiry_quantity')
                  )}
                />

                <Metric
                  label="Expected waste (units)"
                  value={format(
                    sum(result.risks, 'expected_waste')
                  )}
                />

                <Metric
                  label="Expected stockouts (units)"
                  value={format(
                    sum(result.risks, 'expected_stockout')
                  )}
                />

              </div>

              <div className="rounded-xl bg-[#14532D] p-5 text-white">

                <p className="text-xs font-semibold uppercase tracking-wide text-white/75">
                  Boss Agent · Optimization Plan
                </p>

                <p className="mt-2 text-2xl font-bold">
                  {result.plan.selected_action_count} recommendations
                </p>

                <p className="mt-2 text-sm">
                  Simulation date: {result.plan.date}
                </p>

                <p className="text-sm">
                  Evaluation horizon: {result.plan.evaluation_days} days
                </p>

                <p className="text-sm">
                  Evaluated scenarios: {format(result.plan.evaluated_scenarios)}
                </p>

                <p className="mt-2 text-xs text-white/80">
                  {result.plan.optimization_method}
                </p>

                {llmDecision && (
                  <p className="mt-3 rounded-lg bg-white/10 p-3 text-sm leading-relaxed">
                    <span className="font-semibold">Agent decision:</span>{' '}
                    {llmDecision}
                  </p>
                )}

              </div>

              <ApprovalOverview refreshKey={approvalRefreshKey} />

              <div className="rounded-xl border border-[#E4E8E5] p-4">

                <h3 className="font-semibold text-[#111815]">
                  Expected plan impact
                </h3>

                <p className="mt-1 text-xs text-[#525E58]">
                  Original planning snapshot; not realized outcomes.
                </p>

                <div className="mt-3 space-y-2">
                  {Object.entries(
                    result.plan.total_expected_impact ?? {}
                  ).map(([key, value]) => (
                    <div
                      key={key}
                      className="flex justify-between gap-3 text-sm"
                    >
                      <span className="text-[#525E58] capitalize">
                        {key.replace(/_/g, ' ')}
                      </span>

                      <span className="font-semibold">
                        {format(value)}
                      </span>
                    </div>
                  ))}
                </div>

                <p className="mt-3 text-sm text-[#B45309]">
                  Inspection alerts: {result.plan.inspection_alert_count}
                </p>

              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

                <label className="text-xs font-medium text-[#525E58]">
                  Filter by store

                  <select
                    value={store}
                    onChange={(event) =>
                      setStore(event.target.value)
                    }
                    className="mt-1 w-full rounded-lg border border-[#D4DCD7] bg-white p-3 text-sm"
                  >
                    <option value="All">All stores</option>

                    {stores.map((id) => (
                      <option key={id} value={id}>
                        {id}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="text-xs font-medium text-[#525E58]">
                  Filter by product

                  <select
                    value={product}
                    onChange={(event) =>
                      setProduct(event.target.value)
                    }
                    className="mt-1 w-full rounded-lg border border-[#D4DCD7] bg-white p-3 text-sm"
                  >
                    <option value="All">All products</option>

                    {products.map(([id, name]) => (
                      <option key={id} value={id}>
                        {name} ({id})
                      </option>
                    ))}
                  </select>
                </label>

              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

                <AgentCard
                  title="Demand Agent"
                  records={filterRecords(result.forecasts)}
                  fields={[
                    { key: 'predicted_demand', label: 'Predicted demand' },
                    { key: 'historical_average', label: 'Historical average' },
                    { key: 'model_mae', label: 'Model MAE' },
                    { key: 'model_wape', label: 'Model WAPE (%)' },
                    { key: 'temperature', label: 'Temperature (°C)' },
                  ]}
                />

                <AgentCard
                  title="Freshness Agent"
                  records={filterRecords(result.freshness)}
                  fields={[
                    { key: 'total_inventory', label: 'Inventory' },
                    { key: 'average_freshness', label: 'Freshness (%)' },
                    { key: 'near_expiry_quantity', label: 'Near expiry' },
                    { key: 'overall_risk', label: 'Risk level' },
                    { key: 'assessment_method', label: 'Assessment method' },
                    { key: 'requires_inspection', label: 'Inspection required' },
                  ]}
                />

                <AgentCard
                  title="Inventory Risk Agent"
                  records={filterRecords(result.risks)}
                  fields={[
                    { key: 'expected_stockout', label: 'Expected stockout' },
                    { key: 'expected_waste', label: 'Expected waste' },
                    { key: 'excess_inventory', label: 'Excess inventory' },
                    { key: 'inventory_coverage_days', label: 'Coverage (days)' },
                    { key: 'risk_types', label: 'Risk types' },
                  ]}
                />

                <AgentCard
                  title="Replenishment Agent"
                  records={filterRecords(result.replenishment)}
                  fields={[
                    { key: 'recommended_quantity', label: 'Recommended quantity' },
                    { key: 'arrival_date', label: 'Arrival date' },
                    { key: 'lead_time_days', label: 'Lead time (days)' },
                    { key: 'estimated_purchase_cost', label: 'Purchase cost (₹)' },
                    { key: 'recommended_action', label: 'Recommendation' },
                  ]}
                />

                <AgentCard
                  title="Markdown Agent"
                  records={filterRecords(result.markdown).map((row) => ({
                    ...row,
                    normal_unit_profit_loss: unitProfitLoss(
                      row.original_selling_price,
                      row.cost_price,
                    ),
                    discounted_unit_profit_loss: unitProfitLoss(
                      row.new_selling_price,
                      row.cost_price,
                    ),
                  }))}
                  fields={[
                    { key: 'original_selling_price', label: 'Normal selling price (₹/unit)' },
                    { key: 'cost_price', label: 'Cost price (₹/unit)' },
                    { key: 'recommended_discount', label: 'Discount (%)' },
                    { key: 'new_selling_price', label: 'Discounted selling price (₹/unit)' },
                    { key: 'normal_unit_profit_loss', label: 'Unit profit/loss at normal price (₹)' },
                    { key: 'discounted_unit_profit_loss', label: 'Unit profit/loss at discount price (₹)' },
                    { key: 'baseline_net_contribution', label: 'Expected net profit/loss at normal price (₹)' },
                    { key: 'expected_net_contribution', label: 'Expected net profit/loss at discount price (₹)' },
                    { key: 'expected_profit_change', label: 'Expected profit/loss change vs normal price (₹)' },
                    { key: 'expected_waste_reduction', label: 'Waste reduction' },
                    { key: 'recommended_action', label: 'Recommendation' },
                  ]}
                />

                <AgentCard
                  title="Transfer Agent"
                  records={filterRecords(result.transfers)}
                  fields={[
                    { key: 'source_store', label: 'Source store' },
                    { key: 'destination_store', label: 'Destination store' },
                    { key: 'recommended_quantity', label: 'Transfer quantity' },
                    { key: 'expected_waste_reduction', label: 'Waste reduction' },
                    { key: 'expected_stockout_reduction', label: 'Stockout reduction' },
                    { key: 'expected_profit_change', label: 'Profit change (₹)' },
                  ]}
                />

              </div>

              <section className="space-y-3">

                <h3 className="font-semibold text-[#111815]">
                  Selected recommendations ({selectedActions.length})
                </h3>

                {selectedActions.length === 0 && (
                  <p className="text-sm text-[#525E58]">
                    No selected recommendations for this filter.
                  </p>
                )}

                {selectedActions.map((action) => (
                  <article
                    key={action.action_id}
                    className="rounded-xl border border-[#E4E8E5] bg-white p-5"
                  >

                    <div className="flex flex-wrap justify-between gap-2">

                      <h4 className="font-semibold text-[#111815]">
                        {action.action_type} — {action.product_name}
                      </h4>

                      <span className="rounded-md bg-[#F3F5F4] px-2 py-1 text-xs font-semibold text-[#14532D]">
                        {action.approval_status}
                      </span>

                    </div>

                    <p className="mt-2 text-sm text-[#525E58]">
                      {action.source_store
                        ? `${action.source_store} → ${action.destination_store}`
                        : action.store_id}
                    </p>

                    {action.quantity !== undefined && (
                      <p className="mt-1 text-sm">
                        Quantity: {action.quantity} units
                      </p>
                    )}

                    {action.discount !== undefined && (
                      <p className="mt-1 text-sm">
                        Discount: {action.discount}%
                      </p>
                    )}

                    {action.arrival_date && (
                      <p className="mt-1 text-sm">
                        Arrival: {action.arrival_date}
                      </p>
                    )}

                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2">

                      <Metric
                        label="Expected profit change (₹)"
                        value={format(action.expected_profit_change)}
                      />

                      <Metric
                        label="Waste reduction (units)"
                        value={format(action.expected_waste_reduction)}
                      />

                      <Metric
                        label="Stockout reduction (units)"
                        value={format(action.expected_stockout_reduction)}
                      />

                    </div>

                    <p className="mt-3 text-sm text-[#525E58]">
                      {action.reason}
                    </p>

                    <p className="mt-2 text-xs text-[#525E58]">
                      Execution status: {action.execution_status}
                    </p>

                    {action.requires_inspection && (
                      <p className="mt-2 text-sm font-semibold text-[#B45309]">
                        Product inspection required.
                      </p>
                    )}

                    {explanationErrors[action.action_id] && (
                      <p className="mt-2 text-xs text-red-700">
                        {explanationErrors[action.action_id]}
                      </p>
                    )}

                    {explanations[action.action_id] && (
                      <div className="mt-3 rounded-lg bg-[#F3F5F4] p-3">

                        <p className="text-sm font-semibold">
                          AI explanation
                        </p>

                        <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-words text-xs text-[#525E58]">
                          {JSON.stringify(
                            explanations[action.action_id],
                            null,
                            2
                          )}
                        </pre>

                      </div>
                    )}

                  </article>
                ))}

              </section>

            </section>
          )}

    </section>
  );
};
