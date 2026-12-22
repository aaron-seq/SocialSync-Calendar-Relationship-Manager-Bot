import { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { AccountSDK } from '@/services/accountSDK';
import { clearLocalAccount, getUserId } from '@/services/supabase.service';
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
  const [isDeleting, setIsDeleting] = useState(false);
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

  /**
   * Delete everything the user owns, then this browser's copy, then reload as
   * a first run. Rejects with a message that says what was and wasn't deleted;
   * calling it again is safe.
   */
  const deleteData = useCallback(async () => {
    setIsDeleting(true);
    try {
      const result = await AccountSDK.deleteAll();
      if (!result.success) throw result.error;
      try {
        await clearLocalAccount();
      } catch (err) {
        logger.error('Could not clear local data after deleting', { error: (err as Error).message });
        throw new Error(
          'Your data was deleted from the server, but this browser could not be cleared completely. ' +
          "Try again, or clear this site's data in your browser settings."
        );
      }
      logger.info('All user data deleted');
      // A full load drops everything still in memory. Stay busy until then.
      window.location.replace('/');
    } catch (err) {
      setIsDeleting(false);
      throw err;
    }
  }, []);

  return { userId, llmConfigured, isExporting, exportData, isDeleting, deleteData };
}
