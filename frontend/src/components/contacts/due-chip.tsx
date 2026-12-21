/**
 * Small chip showing when a contact is next due ("Overdue by 3 days").
 */
import { cn } from '@/lib/utils';
import { formatDueLabel } from '@/utils/cadence';
import type { Cadence, CadenceStatus } from '@/utils/cadence';

const STATUS_STYLES: Record<CadenceStatus, string> = {
  overdue: 'bg-toxic-rose/15 text-toxic-rose',
  due_soon: 'bg-solar-amber/15 text-solar-amber',
  on_track: 'bg-cyber-emerald/15 text-cyber-emerald',
  never_contacted: 'bg-white/5 text-moon-dust',
};

export function DueChip({ cadence, className }: { cadence: Cadence; className?: string }) {
  return (
    <span
      data-status={cadence.status}
      className={cn('px-2 py-0.5 rounded-md text-xs font-medium whitespace-nowrap', STATUS_STYLES[cadence.status], className)}
    >
      {formatDueLabel(cadence)}
    </span>
  );
}
