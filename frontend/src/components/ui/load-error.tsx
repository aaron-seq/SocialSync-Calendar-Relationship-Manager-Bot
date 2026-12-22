/**
 * Alert for a list that failed to load, with a Retry button. Shown instead of
 * the list's empty state, or above the older data still on screen.
 */
import { useTransition } from 'react';

interface LoadErrorProps {
  /** What failed to load, as it reads in "Could not load ...". */
  what: string;
  error: string;
  /** Older data is still on screen, so this was a refresh. */
  stale?: boolean;
  onRetry: () => Promise<void>;
}

export function LoadError({ what, error, stale = false, onRetry }: LoadErrorProps) {
  // Running the retry as a transition also holds back a bloc's "error cleared"
  // update until the result is in, so the empty state doesn't flash meanwhile.
  const [isRetrying, startRetry] = useTransition();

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
        onClick={() => startRetry(onRetry)}
      >
        {isRetrying ? 'Retrying...' : 'Retry'}
      </button>
    </div>
  );
}
