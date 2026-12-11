
import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  RefreshCw,
  History,
  LoaderCircle,
} from 'lucide-react';

import { engineApi } from '../../data/backendApi';

interface ApprovalSummary {
  status: string;
  total_actions: number;
  pending: number;
  approved: number;
  rejected: number;
  modified: number;
  executed: number;
  requires_inspection: number;
}

interface AuditEvent {
  event_id: string;
  timestamp: string;
  action_id: string;
  event: string;
  planner: string;
  details: Record<string, unknown>;
}

interface AuditResponse {
  status: string;
  history: AuditEvent[];
}

interface ApprovalOverviewProps {
  refreshKey?: number;
}

export const ApprovalOverview: React.FC<
  ApprovalOverviewProps
> = ({ refreshKey = 0 }) => {

  const [summary, setSummary] =
    useState<ApprovalSummary | null>(null);

  const [events, setEvents] =
    useState<AuditEvent[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('All');
  const [showAll, setShowAll] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;

    const loadOverview = async () => {

      setLoading(true);
      setError('');

      try {

        const [summaryResponse, auditResponse] =
          await Promise.all([
            engineApi.approvalSummary(),
            engineApi.audit(),
          ]);

        const summaryData =
          summaryResponse as ApprovalSummary;

        const auditData =
          auditResponse as AuditResponse;

        if (
          summaryData.status !== 'success' ||
          typeof summaryData.total_actions !== 'number' ||
          !Array.isArray(auditData.history)
        ) {
          throw new Error(
            'Invalid approval overview response.'
          );
        }

        if (!active) return;

        setSummary(summaryData);

        setEvents(
          [...auditData.history].sort(
            (a, b) =>
              new Date(b.timestamp).getTime() -
              new Date(a.timestamp).getTime()
          )
        );

      } catch (err) {

        if (!active) return;

        setSummary(null);
        setEvents([]);

        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load approval overview.'
        );

      } finally {

        if (active) setLoading(false);

      }
    };

    void loadOverview();

    return () => {
      active = false;
    };

  }, [refreshKey, reload]);

  const eventColor = (event: string) => {

    switch (event) {

      case 'Approved':
      case 'Executed':
      case 'Execution Authorized':
        return 'bg-green-50 text-green-800';

      case 'Rejected':
        return 'bg-red-50 text-red-700';

      case 'Modified':
      case 'Approval Blocked':
      case 'Execution Blocked':
        return 'bg-amber-50 text-amber-800';

      default:
        return 'bg-[#F3F5F4] text-[#525E58]';
    }
  };

  const eventTypes = [
    'All',
    ...Array.from(
      new Set(events.map(item => item.event))
    ),
  ];

  const filteredEvents = events.filter(
    item => filter === 'All' || item.event === filter
  );

  const visibleEvents = showAll
    ? filteredEvents
    : filteredEvents.slice(0, 5);

  const metrics = summary
    ? [
        {
          label: 'Total Recommendations',
          value: summary.total_actions,
          color: 'text-[#111815]',
        },
        {
          label: 'Pending',
          value: summary.pending,
          color: 'text-amber-700',
        },
        {
          label: 'Approved',
          value: summary.approved,
          color: 'text-[#14532D]',
        },
        {
          label: 'Rejected',
          value: summary.rejected,
          color: 'text-red-700',
        },
        {
          label: 'Modified',
          value: summary.modified,
          color: 'text-blue-700',
        },
        {
          label: 'Executed',
          value: summary.executed,
          color: 'text-[#14532D]',
        },
        {
          label: 'Inspection Required',
          value: summary.requires_inspection,
          color: 'text-amber-700',
        },
      ]
    : [];

  return (

    <section className="space-y-5 rounded-xl border border-[#E4E8E5] bg-white p-5">

      <div className="flex flex-wrap items-center justify-between gap-3">

        <div className="flex items-center gap-3">

          <div className="rounded-xl bg-green-50 p-3">

            <ShieldCheck className="h-6 w-6 text-[#14532D]" />

          </div>

          <div>

            <h3 className="text-lg font-semibold text-[#111815]">
              Human Approval Overview
            </h3>

            <p className="text-xs text-[#525E58]">
              Recommendation governance and planner decisions
            </p>

          </div>

        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => setReload(value => value + 1)}
          className="inline-flex items-center gap-2 rounded-lg border border-[#D4DCD7] px-3 py-2 text-xs font-semibold text-[#14532D] disabled:opacity-50"
        >

          <RefreshCw
            className={`h-4 w-4 ${
              loading ? 'animate-spin' : ''
            }`}
          />

          Refresh

        </button>

      </div>

      {loading && (

        <div className="flex items-center gap-2 py-5 text-sm text-[#525E58]">

          <LoaderCircle className="h-5 w-5 animate-spin" />

          Loading approval records...

        </div>

      )}

      {error && (

        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </div>

      )}

      {!loading && !error && summary && (

        <>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">

            {metrics.map(metric => (

              <div
                key={metric.label}
                className="rounded-xl border border-[#E4E8E5] bg-[#FAFAFA] p-4"
              >

                <p className="text-xs text-[#525E58]">
                  {metric.label}
                </p>

                <p className={`mt-2 text-2xl font-bold ${metric.color}`}>
                  {metric.value}
                </p>

              </div>

            ))}

          </div>

          <p className="text-xs text-[#525E58]">
            Executed actions are included in the approved
            count. Modified and inspection-required counts
            may overlap with approval statuses.
            All actions belong to the simulation.
          </p>

          <div className="space-y-3 border-t border-[#E4E8E5] pt-5">

            <div className="flex flex-wrap items-center justify-between gap-3">

              <div className="flex items-center gap-2">

                <History className="h-5 w-5 text-[#14532D]" />

                <h4 className="font-semibold text-[#111815]">
                  Audit Trail
                </h4>

                <span className="text-xs text-[#525E58]">
                  {events.length} events
                </span>

              </div>

              <select
                value={filter}
                onChange={event => {
                  setFilter(event.target.value);
                  setShowAll(false);
                }}
                className="rounded-lg border border-[#D4DCD7] bg-white px-3 py-2 text-xs"
              >

                {eventTypes.map(type => (

                  <option key={type} value={type}>
                    {type}
                  </option>

                ))}

              </select>

            </div>

            {visibleEvents.length === 0 && (

              <p className="rounded-lg bg-[#FAFAFA] p-4 text-sm text-[#525E58]">
                No matching audit events.
              </p>

            )}

            {visibleEvents.map(item => {

              const details = item.details ?? {};

              const after = details.after as
                Record<string, unknown> | undefined;

              const reason =
                details.reason ??
                details.modification_reason ??
                after?.modification_reason;

              const product =
                details.product_name ??
                after?.product_name;

              const revision =
                details.revision ??
                after?.revision;

              return (

                <div
                  key={item.event_id}
                  className="space-y-2 rounded-xl border border-[#E4E8E5] p-4"
                >

                  <div className="flex flex-wrap items-center justify-between gap-2">

                    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${eventColor(item.event)}`}>
                      {item.event}
                    </span>

                    <span className="text-xs text-[#525E58]">

                      {new Date(item.timestamp).toLocaleString('en-IN')}

                    </span>

                  </div>

                  {product != null && (

                    <p className="text-sm font-semibold text-[#111815]">
                      {String(product)}
                    </p>

                  )}

                  <p className="break-all text-xs text-[#525E58]">
                    Action: {item.action_id}
                  </p>

                  <p className="break-all text-xs text-[#525E58]">
                    Planner: {item.planner || 'System'}
                  </p>

                  {revision != null && (

                    <p className="text-xs text-[#525E58]">
                      Revision: {String(revision)}
                    </p>

                  )}

                  {reason != null && (

                    <p className="rounded-lg bg-[#F3F5F4] p-3 text-xs text-[#525E58]">
                      {String(reason)}
                    </p>

                  )}

                  <details>

                    <summary className="cursor-pointer text-xs font-semibold text-[#14532D]">
                      View audit evidence
                    </summary>

                    <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-[#FAFAFA] p-3 text-xs">
                      {JSON.stringify(details, null, 2)}
                    </pre>

                  </details>

                </div>

              );

            })}

            {filteredEvents.length > 5 && (

              <button
                type="button"
                onClick={() => setShowAll(value => !value)}
                className="w-full rounded-lg border border-[#D4DCD7] py-2 text-xs font-semibold text-[#14532D]"
              >

                {showAll
                  ? 'Show recent 5 events'
                  : `View all ${filteredEvents.length} events`}

              </button>

            )}

          </div>

        </>

      )}

    </section>

  );
};
