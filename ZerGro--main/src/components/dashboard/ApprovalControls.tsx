import React, { useRef, useState } from 'react';

import {
  CheckCircle,
  Pencil,
  XCircle,
  Play,
  Lock,
  LoaderCircle,
} from 'lucide-react';

import { engineApi } from '../../data/backendApi';
import type { EngineAction } from '../../data/agentsApi';

interface ApprovalControlsProps {
  action: EngineAction;
  planner: string;
  canManage: boolean;
  onUpdated: () => Promise<void>;
}

type Operation =
  | 'approve'
  | 'modify'
  | 'reject'
  | 'execute';

export const ApprovalControls: React.FC<
  ApprovalControlsProps
> = ({
  action,
  planner,
  canManage,
  onUpdated,
}) => {

  const [busy, setBusy] = useState(false);
  const [operation, setOperation] =
    useState<Operation | null>(null);

  const [newValue, setNewValue] = useState('');
  const [reason, setReason] = useState('');

  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const [needsRefresh, setNeedsRefresh] =
    useState(false);

  const requestLock = useRef(false);

  const pending =
    action.approval_status === 'Pending';

  const approved =
    action.approval_status === 'Approved';

  const executed =
    action.execution_status === 'Executed';

  const rejected =
    action.approval_status === 'Rejected';

  const notExecuted =
    action.execution_status === 'Not Executed';

  const inspection =
    action.requires_inspection === true;

  const isMarkdown =
    action.action_type.toLowerCase() === 'markdown';

  const currentValue = isMarkdown
    ? action.discount
    : action.quantity;

  const disabled =
    busy ||
    needsRefresh ||
    !canManage ||
    !planner.trim();

  const canApprove =
    pending &&
    notExecuted &&
    !inspection;

  const canModify =
    (pending || approved) &&
    notExecuted &&
    !inspection;

  const canReject =
    (pending || approved) &&
    notExecuted;

  const canExecute =
    approved &&
    notExecuted &&
    !inspection;

  const buttonClass =
    'inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40';

  const openOperation = (value: Operation) => {
    setError('');
    setMessage('');
    setReason('');
    setNewValue(String(currentValue ?? ''));
    setOperation(value);
  };

  const cancel = () => {
    if (busy) return;

    setOperation(null);
    setError('');
  };

  const refreshStatus = async () => {
    if (requestLock.current) return;

    requestLock.current = true;
    setBusy(true);
    setError('');

    try {
      await onUpdated();
      setNeedsRefresh(false);
      setOperation(null);
      setMessage('Recommendation status refreshed.');
    } catch {
      setError(
        'Unable to refresh status. Please try again.'
      );
    } finally {
      requestLock.current = false;
      setBusy(false);
    }
  };

  const submit = async () => {

    if (!operation || disabled || requestLock.current) {
      return;
    }

    if (
      (operation === 'approve' && !canApprove) ||
      (operation === 'modify' && !canModify) ||
      (operation === 'reject' && !canReject) ||
      (operation === 'execute' && !canExecute)
    ) {
      setError(
        'This operation is not available for the current status.'
      );
      return;
    }

    setError('');
    setMessage('');

    const value = Number(newValue);

    if (operation === 'modify') {

      if (
        !Number.isSafeInteger(value) ||
        value <= 0
      ) {
        setError(
          'Enter a positive whole number.'
        );
        return;
      }

      if (isMarkdown && value > 100) {
        setError(
          'Discount cannot exceed 100%.'
        );
        return;
      }

      if (value === currentValue) {
        setError(
          'Enter a different value.'
        );
        return;
      }
    }

    if (
      (operation === 'reject' || operation === 'modify') &&
      !reason.trim()
    ) {
      setError(
        'Please enter a reason for this decision.'
      );
      return;
    }

    requestLock.current = true;
    setBusy(true);

    try {

      switch (operation) {

        case 'approve':
          await engineApi.approveAction(
            action.action_id,
            planner.trim()
          );
          break;

        case 'modify':
          await engineApi.modifyAction(
            action.action_id,
            planner.trim(),
            value,
            reason.trim()
         );
         break;
        case 'reject':
          await engineApi.rejectAction(
            action.action_id,
            planner.trim(),
            reason.trim()
          );
          break;

        case 'execute':
          await engineApi.executeAction(
            action.action_id,
            planner.trim()
          );
          break;
      }

      setOperation(null);

      setMessage(
        'Request accepted by the engine.'
      );

    } catch (err) {

      setError(
        err instanceof Error
          ? err.message
          : 'Unable to complete the operation.'
      );

    } finally {

      // Always retrieve authoritative backend state.
      // A failed request may also change review status.

      try {

        await onUpdated();
        setNeedsRefresh(false);

      } catch {

        setNeedsRefresh(true);
        setMessage('');

        setError(previous =>
          `${previous ? previous + ' ' : ''}Unable to verify the latest action status. Refresh before trying another operation.`
        );

      }

      if (operation === 'execute') {
        window.dispatchEvent(new Event('zergro:inventory-changed'));
      }
      requestLock.current = false;
      setBusy(false);
    }
  };

  return (

    <div className="mt-4 space-y-3 border-t border-[#E4E8E5] pt-4">

      <div className="flex flex-wrap items-center justify-between gap-2">

        <h4 className="text-sm font-semibold text-[#111815]">
          Human Approval Workflow
        </h4>

        <span className="rounded-full bg-[#F3F5F4] px-3 py-1 text-xs text-[#525E58]">
          Revision {String(action.revision ?? 1)}
        </span>

      </div>

      <div className="grid grid-cols-2 gap-2 text-xs">

        <div className="rounded-lg bg-[#F3F5F4] p-3">

          <p className="text-[#525E58]">
            Approval status
          </p>

          <p className="mt-1 font-semibold text-[#111815]">
            {action.approval_status}
          </p>

        </div>

        <div className="rounded-lg bg-[#F3F5F4] p-3">

          <p className="text-[#525E58]">
            Execution status
          </p>

          <p className="mt-1 font-semibold text-[#111815]">
            {action.execution_status}
          </p>

        </div>

      </div>

      {inspection && (

        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">

          <Lock className="h-4 w-4 shrink-0" />

          <p>
            Physical inspection is required.
            Approval and execution are blocked
            in this interface.
          </p>

        </div>

      )}

      {!canManage && (

        <p className="rounded-lg bg-[#F3F5F4] p-3 text-xs text-[#525E58]">
          Only the Demand Planner can manage
          recommendations in this interface.
        </p>

      )}

      {executed && (

        <p className="rounded-lg bg-green-50 p-3 text-xs font-medium text-green-800">
          This action has been executed in the simulation.
        </p>

      )}

      {rejected && (

        <p className="rounded-lg bg-red-50 p-3 text-xs text-red-700">
          This recommendation has been rejected.
        </p>

      )}

      {canManage && !executed && !rejected && (

        <div className="flex flex-wrap gap-2">

          <button
            type="button"
            disabled={disabled || !canApprove}
            onClick={() => openOperation('approve')}
            className={`${buttonClass} bg-[#14532D] text-white hover:bg-[#166534]`}
          >
            <CheckCircle className="h-4 w-4" />
            Approve
          </button>

          <button
            type="button"
            disabled={disabled || !canModify}
            onClick={() => openOperation('modify')}
            className={`${buttonClass} border border-[#D4DCD7] bg-white text-[#14532D]`}
          >
            <Pencil className="h-4 w-4" />
            Modify
          </button>

          <button
            type="button"
            disabled={disabled || !canReject}
            onClick={() => openOperation('reject')}
            className={`${buttonClass} border border-red-200 bg-white text-red-700`}
          >
            <XCircle className="h-4 w-4" />
            Reject
          </button>

          <button
            type="button"
            disabled={disabled || !canExecute}
            onClick={() => openOperation('execute')}
            className={`${buttonClass} bg-[#14532D] text-white`}
          >
            {canExecute
              ? <Play className="h-4 w-4" />
              : <Lock className="h-4 w-4" />
            }

            Execute
          </button>

        </div>

      )}

      {operation && !needsRefresh && (

        <div className="space-y-3 rounded-xl border border-[#D4DCD7] bg-[#FAFAFA] p-4">

          <h5 className="text-sm font-semibold capitalize text-[#111815]">
            Confirm {operation}
          </h5>

          <p className="text-xs text-[#525E58]">
            {action.action_type} — {action.product_name}
          </p>

          {operation === 'approve' && (

            <p className="text-xs text-[#525E58]">
              Approving this recommendation does not
              execute it. Execution requires a separate
              confirmation.
            </p>

          )}

          {operation === 'modify' && (

            <>

              <label className="block text-xs font-medium">

                {isMarkdown
                  ? 'New discount percentage'
                  : 'New quantity in units'
                }

                <input
                  type="number"
                  min={1}
                  max={isMarkdown ? 100 : undefined}
                  step={1}
                  value={newValue}
                  disabled={busy}
                  onChange={event =>
                    setNewValue(event.target.value)
                  }
                  className="mt-2 w-full rounded-lg border border-[#D4DCD7] bg-white px-3 py-2 text-sm"
                />

              </label>

              <p className="text-xs text-amber-700">
                Modified recommendations require
                backend validation and fresh approval.
              </p>

            </>

          )}

          {(operation === 'reject' || operation === 'modify') && (

            <label className="block text-xs font-medium">

              {operation === 'modify' ? 'Modification reason' : 'Rejection reason'}

              <textarea
                value={reason}
                disabled={busy}
                maxLength={1000}
                onChange={event =>
                  setReason(event.target.value)
                }
                placeholder="Enter the reason for your decision..."
                className="mt-2 min-h-20 w-full rounded-lg border border-[#D4DCD7] bg-white p-3 text-sm"
              />

            </label>

          )}

          {operation === 'execute' && (

            <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
              This will apply the approved action to the
              simulation, subject to backend validation.
              It does not execute a real-world transaction.
            </p>

          )}

          <div className="flex flex-wrap gap-2">

            <button
              type="button"
              disabled={disabled}
              onClick={submit}
              className={`${buttonClass} ${
                operation === 'reject'
                  ? 'bg-red-700 text-white'
                  : 'bg-[#14532D] text-white'
              }`}
            >

              {busy && (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              )}

              {busy
                ? 'Processing...'
                : `Confirm ${operation}`
              }

            </button>

            <button
              type="button"
              disabled={busy}
              onClick={cancel}
              className={`${buttonClass} border border-[#D4DCD7] bg-white`}
            >
              Cancel
            </button>

          </div>

        </div>

      )}

      {error && (

        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700"
        >
          {error}
        </div>

      )}

      {message && (

        <div
          role="status"
          className="rounded-lg border border-green-200 bg-green-50 p-3 text-xs text-green-800"
        >
          {message}
        </div>

      )}

      {needsRefresh && (

        <button
          type="button"
          disabled={busy}
          onClick={refreshStatus}
          className={`${buttonClass} bg-[#14532D] text-white`}
        >
          Refresh action status
        </button>

      )}

    </div>

  );
};
