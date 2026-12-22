/**
 * "Recent contact" timeline: the last few logs for one contact, newest first,
 * each with a delete button.
 */
import { useState } from 'react';
import { format, parseISO } from 'date-fns';
import { Trash2 } from 'lucide-react';
import { LoadError } from '@/components/ui/load-error';
import { interactionTypeLabel, platformLabel } from '@/utils/interaction-labels';
import type { InteractionLog } from '@/types';

interface InteractionTimelineProps {
  logs: InteractionLog[];
  isLoading?: boolean;
  error?: string | null;
  onRetry: () => Promise<void>;
  /** The trash buttons stay disabled until this settles. */
  onDelete: (id: string) => void | Promise<void>;
}

export function InteractionTimeline({ logs, isLoading = false, error = null, onRetry, onDelete }: InteractionTimelineProps) {
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDelete = async (id: string) => {
    setIsDeleting(true);
    try {
      await onDelete(id);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-3">
      <h4 className="text-xs font-medium text-moon-dust uppercase tracking-wider">Recent contact</h4>

      {error ? (
        <LoadError what="recent contact" error={error} onRetry={onRetry} />
      ) : isLoading && logs.length === 0 ? (
        <p className="text-sm text-moon-dust/70">Loading…</p>
      ) : logs.length === 0 ? (
        <p className="text-sm text-moon-dust/50 text-center py-2">No contact logged yet</p>
      ) : (
        <ul className="space-y-2">
          {logs.map(log => {
            const label = interactionTypeLabel(log.interactionType);
            const date = format(parseISO(log.interactionDate), 'd MMM yyyy');
            return (
              <li key={log.id} className="flex items-start gap-3 p-3 rounded-xl bg-void-slate/30">
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-starlight">{label}</p>
                  <p className="text-xs text-moon-dust">
                    {date}
                    {log.platform && ` · ${platformLabel(log.platform)}`}
                  </p>
                  {log.summary && <p className="text-xs text-moon-dust/80 mt-1 break-words">{log.summary}</p>}
                </div>
                <button
                  type="button"
                  aria-label={`Delete ${label} on ${date}`}
                  disabled={isDeleting}
                  onClick={() => { void handleDelete(log.id); }}
                  className="p-1.5 rounded-lg text-moon-dust hover:text-toxic-rose hover:bg-toxic-rose/10 transition-colors disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
