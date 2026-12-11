import React, { useRef, useState } from 'react';
import { Bot, LoaderCircle, Sparkles } from 'lucide-react';

import { InventoryBatch } from '../../types/zergro';

import {
  EngineAction,
  EngineAnalysis,
  EngineRecord,
  runEngineAnalysis,
} from '../../data/agentsApi';

import { engineApi } from '../../data/backendApi';
import { ApprovalControls } from './ApprovalControls';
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

  const handleAnalysis = async () => {
    explanationEpoch.current += 1;
    setLoading(true);
    setError(null);
    setResult(null);
    setExplanations({});
    setExplanationErrors({});

    try {
      const analysis = await runEngineAnalysis();
      setResult(analysis);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to run Intelligence Engine.'
      );
    } finally {
      setLoading(false);
    }
  };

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
    <section className="mt-8 rounded-xl border border-[#D4DCD7] bg-[#F3F5F4]">

      <details className="group">

        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-4 sm:p-5 [&::-webkit-details-marker]:hidden">

          <div className="flex items-center gap-3">
            <Bot className="w-5 h-5 text-[#14532D]" />

            <div>
              <h2 className="font-semibold text-[#111815]">
                AI decision support
              </h2>

              <p className="text-xs text-[#525E58] mt-0.5">
                Intelligence Engine recommendations for {sectionLabel}.
              </p>
            </div>
          </div>

          <span className="text-xs font-semibold text-[#14532D] group-open:hidden">
            Open
          </span>

          <span className="hidden text-xs font-semibold text-[#14532D] group-open:inline">
            Close
          </span>

        </summary>

        <div className="space-y-6 border-t border-[#D4DCD7] bg-white p-4 sm:p-5">

          <div>
            <div className="flex items-center gap-2">
              <Bot className="w-6 h-6 text-[#14532D]" />

              <h3 className="font-display text-xl font-bold text-[#111815]">
                ZERGRO AI decision support
              </h3>
            </div>

            <p className="mt-1 text-sm text-[#525E58]">
              Six specialist agents analyze demand, freshness,
              inventory risk, replenishment, markdown and transfers.
              The Boss Agent optimizes their recommendations.
            </p>
          </div>

          <div className="rounded-xl border border-[#E4E8E5] bg-[#F3F5F4] p-4">

            <p className="text-sm font-semibold text-[#14532D]">
              Simulation mode
            </p>

            <p className="mt-1 text-xs leading-relaxed text-[#525E58]">
              Analysis uses the Intelligence Engine's historical
              dataset and simulated store inventory, not the
              existing dashboard's manually entered stock or
              weather selector. No inventory actions are executed
              by running this analysis.
            </p>
          </div>

          <button
            type="button"
            onClick={handleAnalysis}
            disabled={loading || explaining !== null}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#14532D] hover:bg-[#15803D] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer disabled:cursor-not-allowed"
          >
            {loading ? (
              <LoaderCircle className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}

            {loading
              ? 'Running Intelligence Engine...'
              : 'Run AI analysis'}
          </button>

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

                <p className="mt-2 text-xs">
                  {result.cached
                    ? 'Existing registered plan retrieved.'
                    : 'New optimization plan generated.'}
                </p>

                <p className="mt-2 text-sm font-semibold">
                  Human approval required before execution.
                </p>

              </div>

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

              <ApprovalOverview refreshKey={approvalRefreshKey} />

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
                  records={filterRecords(result.markdown)}
                  fields={[
                    { key: 'recommended_discount', label: 'Discount (%)' },
                    { key: 'new_selling_price', label: 'New price (₹)' },
                    { key: 'expected_waste_reduction', label: 'Waste reduction' },
                    { key: 'expected_profit_change', label: 'Profit change (₹)' },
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

                    <button
                      type="button"
                      disabled={explaining !== null || loading}
                      onClick={() =>
                        handleExplain(action.action_id)
                      }
                      className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[#14532D] px-3 py-2 text-xs font-semibold text-[#14532D] disabled:opacity-50"
                    >
                      {explaining === action.action_id
                        ? 'Generating explanation...'
                        : 'Explain with AI'}
                    </button>

                    <ApprovalControls
                      action={action}
                      planner={planner}
                      canManage={canManage && explaining === null && !loading}
                      onUpdated={refreshActions}
                    />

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

              <p className="text-xs text-[#525E58]">
                All predictions and expected impacts are simulation
                estimates. Freshness assessment is not food-safety
                certification. Verify product condition before action.
              </p>

            </section>
          )}

        </div>

      </details>

    </section>
  );
};
