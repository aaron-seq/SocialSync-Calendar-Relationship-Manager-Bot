/**
 * Detail-panel logger: one tap logs the default type today; "Add type or
 * note" opens an optional type and note before saving.
 */
import { useState } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { INTERACTION_TYPE_OPTIONS } from '@/utils/interaction-labels';
import type { InteractionType } from '@/types';

interface LogContactPanelProps {
  /** Describes what a one-tap log records, e.g. "Message sent via SMS". */
  defaultLabel: string;
  defaultType?: InteractionType;
  /**
   * Saves a log. Resolves true once it is saved; the details form resets only
   * then, and keeps the draft when it resolves false or rejects.
   */
  onLog: (options?: { interactionType: InteractionType; summary?: string }) => Promise<boolean>;
  isLogging?: boolean;
}

export function LogContactPanel({ defaultLabel, defaultType = 'MESSAGE_SENT', onLog, isLogging = false }: LogContactPanelProps) {
  const [showDetails, setShowDetails] = useState(false);
  const [interactionType, setInteractionType] = useState<InteractionType>(defaultType);
  const [summary, setSummary] = useState('');

  const reset = () => {
    setShowDetails(false);
    setInteractionType(defaultType);
    setSummary('');
  };

  return (
    <div className="space-y-2">
      <button
        type="button"
        className="w-full btn-neon flex items-center justify-center gap-2"
        onClick={() => { void onLog().catch(() => false); }}
        disabled={isLogging}
      >
        {isLogging ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
        {isLogging ? 'Logging…' : 'Log contact'}
      </button>
      <div className="flex items-center justify-between text-xs text-moon-dust">
        <span>{defaultLabel}, today</span>
        {!showDetails && (
          <button type="button" className="text-neon-violet hover:underline" onClick={() => setShowDetails(true)}>
            Add type or note
          </button>
        )}
      </div>

      {showDetails && (
        <div className="space-y-2 p-3 rounded-xl bg-void-slate/30">
          <label htmlFor="log-type" className="block text-xs text-moon-dust">Type</label>
          <select
            id="log-type"
            value={interactionType}
            onChange={(e) => setInteractionType(e.target.value as InteractionType)}
            className="w-full px-3 py-2 rounded-lg bg-void-slate/50 border border-white/10 text-sm text-starlight focus:outline-none focus:border-neon-violet/50"
          >
            {INTERACTION_TYPE_OPTIONS.map(o => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <label htmlFor="log-note" className="block text-xs text-moon-dust">Note (optional)</label>
          <textarea
            id="log-note"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="Kept private, never sent to the AI"
            className="w-full px-3 py-2 rounded-lg bg-void-slate/50 border border-white/10 text-sm text-starlight placeholder:text-moon-dust/50 focus:outline-none focus:border-neon-violet/50 resize-none"
          />
          <div className="flex gap-2">
            <button type="button" className="flex-1 btn-neon text-sm" onClick={reset} disabled={isLogging}>
              Cancel
            </button>
            <button
              type="button"
              className="flex-1 btn-neon-solid text-sm"
              disabled={isLogging}
              onClick={async () => {
                const saved = await onLog({ interactionType, summary: summary.trim() || undefined }).catch(() => false);
                if (saved) reset();
              }}
            >
              Save log
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
