
import React, { useEffect, useState } from 'react';
import { engineApi, type EngineHealth } from '../../data/backendApi';

interface Props {
  role: 'planner' | 'supermarket';
}

interface InventoryResponse {
  status: string;
  date: string;
  total_inventory: number;
  total_positions: number;
  inventory: {
    quantity: number;
    near_expiry_quantity: number;
  }[];
}

interface ForecastResponse {
  status: string;
  forecasts: {
    predicted_demand: number;
    model_mae: number;
    model_wape: number;
  }[];
}

interface RiskResponse {
  status: string;
  risks: {
    expected_stockout: number;
    expected_waste: number;
  }[];
}

interface ApprovalResponse {
  status: string;
  pending: number;
  total_actions: number;
  requires_inspection: number;
}

interface DashboardData {
  date: string;
  inventory: number;
  positions: number;
  nearExpiry: number;
  demand: number;
  waste: number;
  stockouts: number;
  pending: number | null;
  totalActions: number | null;
  inspection: number | null;
  mae: number;
  wape: number;
  planAvailable: boolean;
  approvalError: string;
}

export const EngineKpiCards: React.FC<Props> = ({ role }) => {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [lastSynced, setLastSynced] = useState('');

  useEffect(() => {
    let active = true;
    let requestInProgress = false;

    async function loadData(showLoading = false) {
      if (!active || requestInProgress) return;

      requestInProgress = true;

      if (showLoading) {
        setLoading(true);
      }

      try {
        // Load the main prediction and inventory metrics.
        const [inventory, forecasts, risks, health] =
          await Promise.all([
            engineApi.inventory(),
            engineApi.forecasts(),
            engineApi.risks(),
            engineApi.health(),
          ]) as [
            InventoryResponse,
            ForecastResponse,
            RiskResponse,
            EngineHealth
          ];

        if (
          inventory.status !== 'success' ||
          forecasts.status !== 'success' ||
          risks.status !== 'success' ||
          health.status !== 'ok'
        ) {
          throw new Error('Engine data is unavailable.');
        }

        if (
          !Array.isArray(inventory.inventory) ||
          !Array.isArray(forecasts.forecasts) ||
          !Array.isArray(risks.risks) ||
          forecasts.forecasts.length === 0
        ) {
          throw new Error('Invalid engine response.');
        }

        // Approval metrics are independent of the main KPIs.
        let approval: ApprovalResponse | null = null;
        let approvalError = '';

        if (health.approval_manager_initialized) {
          try {
            const response =
              await engineApi.approvalSummary() as ApprovalResponse;

            if (
              response.status !== 'success' ||
              !Number.isFinite(response.pending) ||
              !Number.isFinite(response.total_actions) ||
              !Number.isFinite(response.requires_inspection)
            ) {
              throw new Error('Invalid approval summary.');
            }

            approval = response;

          } catch (err) {
            approvalError =
              err instanceof Error
                ? err.message
                : 'Approval summary unavailable.';
          }
        }

        // Confirm that the simulation date did not change
        // while the KPI requests were being processed.
        const latestInventory =
          await engineApi.inventory() as InventoryResponse;

        if (
          latestInventory.status !== 'success' ||
          !latestInventory.date
        ) {
          throw new Error('Unable to verify simulation date.');
        }

        if (latestInventory.date !== inventory.date) {
          if (active) {
            setData(null);
            setError(
              'Simulation date changed. Synchronizing new-day metrics...'
            );
          }

          return;
        }

        const firstForecast = forecasts.forecasts[0];

        const nextData: DashboardData = {
          date: inventory.date,

          inventory: inventory.total_inventory,

          positions: inventory.total_positions,

          nearExpiry: inventory.inventory.reduce(
            (sum, item) => sum + item.near_expiry_quantity,
            0
          ),

          demand: forecasts.forecasts.reduce(
            (sum, item) => sum + item.predicted_demand,
            0
          ),

          waste: risks.risks.reduce(
            (sum, item) => sum + item.expected_waste,
            0
          ),

          stockouts: risks.risks.reduce(
            (sum, item) => sum + item.expected_stockout,
            0
          ),

          pending: approval?.pending ?? null,

          totalActions: approval?.total_actions ?? null,

          inspection: approval?.requires_inspection ?? null,

          mae: firstForecast.model_mae,

          wape: firstForecast.model_wape,

          planAvailable: approval !== null,

          approvalError,
        };

        const numericMetrics = [
          nextData.inventory,
          nextData.positions,
          nextData.nearExpiry,
          nextData.demand,
          nextData.waste,
          nextData.stockouts,
          nextData.mae,
          nextData.wape,
        ];

        if (
          numericMetrics.some(
            (value) =>
              typeof value !== 'number' ||
              !Number.isFinite(value)
          )
        ) {
          throw new Error('Invalid dashboard metric.');
        }

        if (active) {
          setData(nextData);
          setError('');

          setLastSynced(
            new Date().toLocaleTimeString('en-IN')
          );
        }

      } catch (err) {
        if (active) {
          setData(null);

          setError(
            err instanceof Error
              ? err.message
              : 'Unable to connect to the engine.'
          );
        }

      } finally {
        requestInProgress = false;

        if (active) {
          setLoading(false);
        }
      }
    }

    // Initial loading and manual refresh.
    void loadData(true);

    // Automatically synchronize every five seconds.
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadData();
      }
    }, 30000);

    // Refresh when the user returns to the browser.
    const handleFocus = () => {
      void loadData();
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void loadData();
      }
    };

    window.addEventListener('focus', handleFocus);

    document.addEventListener(
      'visibilitychange',
      handleVisibility
    );

    return () => {
      active = false;

      window.clearInterval(intervalId);

      window.removeEventListener(
        'focus',
        handleFocus
      );

      document.removeEventListener(
        'visibilitychange',
        handleVisibility
      );
    };
  }, [refresh]);

  const format = (value: number) =>
    value.toLocaleString('en-IN');

  const kpis = data
    ? role === 'planner'
      ? [
          {
            label: 'Predicted Daily Demand',
            value: format(data.demand),
            detail: 'Forecast units across all stores',
          },
          {
            label: 'Expected Stockouts',
            value: format(data.stockouts),
            detail: 'Estimated shortage units',
          },
          {
            label: 'Pending Recommendations',

            value:
              data.pending !== null
                ? format(data.pending)
                : '—',

            detail: data.planAvailable
              ? `${data.totalActions} total recommendations`
              : 'No approval summary available',
          },
          {
            label: 'Forecast Error (WAPE)',
            value: `${data.wape.toFixed(2)}%`,
            detail: `Model MAE: ${data.mae.toFixed(2)} units`,
          },
        ]
      : [
          {
            label: 'Total Inventory',
            value: format(data.inventory),
            detail: `${data.positions} inventory positions`,
          },
          {
            label: 'Near-Expiry Stock',
            value: format(data.nearExpiry),
            detail: 'Units approaching expiry',
          },
          {
            label: 'Expected Waste',
            value: format(data.waste),
            detail: 'Estimated waste units',
          },
          {
            label: 'Expected Stockouts',
            value: format(data.stockouts),
            detail: 'Estimated shortage units',
          },
        ]
    : [];

  return (
    <div className="space-y-3">

      <div className="flex flex-wrap items-center justify-between gap-3">

        <div>
          <p className="text-xs font-mono text-[#14532D]">
            Intelligence Engine
          </p>

          <p className="text-xs text-[#525E58] mt-1">
            Simulation data

            {data ? ` | ${data.date}` : ''}

            {lastSynced && !error
              ? ` | Last synced: ${lastSynced}`
              : ''}

            {' | Auto-sync: 5s'}
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() =>
            setRefresh((value) => value + 1)
          }
          className="px-3 py-2 rounded-lg border border-[#14532D] text-[#14532D] text-xs font-semibold hover:bg-[#F3F5F4] disabled:opacity-50"
        >
          {loading ? 'Refreshing...' : 'Refresh KPIs'}
        </button>

      </div>

      {loading && (
        <div className="p-5 rounded-xl border border-[#E4E8E5] bg-white text-sm text-[#525E58]">
          Loading intelligence engine metrics...
        </div>
      )}

      {!loading && error && (
        <div className="p-5 rounded-xl border border-red-200 bg-white text-sm text-red-700">

          {error}

          <p className="mt-2 text-xs">
            Check the Intelligence Engine on port 8001.
            The dashboard will automatically retry.
          </p>

        </div>
      )}

      {!loading && !error && data && (
        <>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border border-[#E4E8E5] rounded-xl bg-white divide-y sm:divide-y-0 sm:divide-x divide-[#E4E8E5]">

            {kpis.map((item) => (
              <div key={item.label} className="p-5">

                <p className="text-xs font-medium text-[#525E58]">
                  {item.label}
                </p>

                <p className="font-mono text-2xl font-semibold text-[#111815] tabular-nums mt-2">
                  {item.value}
                </p>

                <p className="text-xs text-[#525E58] mt-1">
                  {item.detail}
                </p>

              </div>
            ))}

          </div>

          {!data.planAvailable && (
            <div
              role="status"
              className="rounded-xl border border-[#E4E8E5] bg-white px-4 py-3"
            >

              <p className="text-xs font-semibold text-[#14532D]">
                Plan not generated yet
              </p>

              <p className="text-xs text-[#525E58] mt-1">
                {role === 'planner'
                  ? 'Run AI Analysis to generate a new optimization plan.'
                  : 'Recommendation details will be available when the planner generates an optimization plan.'}
              </p>

              {data.approvalError && (
                <p className="text-xs text-[#525E58] mt-1">
                  Engine message: {data.approvalError}
                </p>
              )}

            </div>
          )}

          <p className="text-xs text-[#525E58]">

            {data.inspection !== null
              ? `${data.inspection} recommendations require physical inspection. `
              : ''}

            Predictions are estimates from the simulated
            grocery network.

          </p>

        </>
      )}

    </div>
  );
};
