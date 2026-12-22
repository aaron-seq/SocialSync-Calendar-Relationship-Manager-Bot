/**
 * Alert for a list that failed to load, with a Retry button. Shown instead of
 * the list's empty state, or above the older data still on screen.
 */
import { useState } from 'react';

interface LoadErrorProps {
  /** What failed to load, as it reads in "Could not load ...". */
  what: string;
  error: string;
  /** Older data is still on screen, so this was a refresh. */
  stale?: boolean;
  onRetry: () => Promise<void>;
}

export function LoadError({ what, error, stale = false, onRetry }: LoadErrorProps) {
  const [isRetrying, setIsRetrying] = useState(false);

  // Not a transition: React would hold back a page change until the retry ends.
  const retry = async () => {
    setIsRetrying(true);
    try {
      await onRetry();
    } finally {
      setIsRetrying(false);
    }
  };

  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-toxic-rose/10 border border-toxic-rose/30 text-sm text-toxic-rose"
    >
      <span className="min-w-0 break-words">{`Could not ${stale ? 'refresh' : 'load'} ${what}: ${error}`}</span>
      <button
        type="button"
        className="shrink-0 font-medium underline disabled:opacity-50"
        disabled={isRetrying}
        onClick={() => { void retry(); }}
      >
        {isRetrying ? 'Retrying...' : 'Retry'}
      </button>
    </div>
  );
}
