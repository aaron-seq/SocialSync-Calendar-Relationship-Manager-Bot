import { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { AccountSDK } from '@/services/accountSDK';
import { getUserId } from '@/services/supabase.service';
import { isLLMConfigured } from '@/services/llm.service';
import { logger } from '@/lib/logger';

// =============================================================================
// UTILITIES
// =============================================================================

/** `socialsync-export-YYYY-MM-DD.json`, using the local calendar date. */
export function exportFileName(date: Date): string {
  return `socialsync-export-${format(date, 'yyyy-MM-dd')}.json`;
}

/** Freeing the blob while it is still being saved cancels the download in some browsers. */
const REVOKE_DELAY_MS = 40_000;

function downloadJson(data: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
  }
}

// =============================================================================
// REACT HOOKS
// =============================================================================

export function useAccount() {
  // undefined while loading, null when there is no session.
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [isExporting, setIsExporting] = useState(false);
  const [llmConfigured] = useState(() => isLLMConfigured());

  useEffect(() => {
    let active = true;
    getUserId()
      .then(id => { if (active) setUserId(id); })
      .catch((err: Error) => {
        logger.warn('Could not read the current user id', { error: err.message });
        if (active) setUserId(null);
      });
    return () => { active = false; };
  }, []);

  /** Download everything the signed-in user owns. Rejects on any read error. */
  const exportData = useCallback(async () => {
    setIsExporting(true);
    try {
      const result = await AccountSDK.exportAll();
      if (!result.success) {
        logger.error('Data export failed', { error: result.error.message });
        throw result.error;
      }
      downloadJson(result.data, exportFileName(new Date()));
      logger.info('Data export downloaded');
    } finally {
      setIsExporting(false);
    }
  }, []);

  return { userId, llmConfigured, isExporting, exportData };
}
