import { AlertTriangle, CheckCircle2, OctagonAlert } from 'lucide-react';
import { VisualStatus } from '../types/twin';

interface StatusIndicatorProps {
  status: VisualStatus;
  labelOverride?: string;
}

const CONFIG: Record<
  VisualStatus,
  { label: string; textClass: string; bgClass: string; Icon: typeof CheckCircle2 }
> = {
  healthy: {
    label: 'Healthy',
    textClass: 'text-emerald-700',
    bgClass: 'bg-emerald-50 border-emerald-200',
    Icon: CheckCircle2,
  },
  warning: {
    label: 'Watch',
    textClass: 'text-amber-700',
    bgClass: 'bg-amber-50 border-amber-200',
    Icon: AlertTriangle,
  },
  critical: {
    label: 'Urgent',
    textClass: 'text-red-700',
    bgClass: 'bg-red-50 border-red-200',
    Icon: OctagonAlert,
  },
};

export function StatusIndicator({ status, labelOverride }: StatusIndicatorProps) {
  const { label, textClass, bgClass, Icon } = CONFIG[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-semibold rounded border whitespace-nowrap shrink-0 ${textClass} ${bgClass}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{labelOverride ?? label}</span>
    </span>
  );
}
