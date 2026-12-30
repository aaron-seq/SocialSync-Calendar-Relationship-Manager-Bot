import { useState, useEffect, useCallback, useRef } from 'react';
import { MessagesSDK } from '@/services/messagesSDK';
import { logger } from '@/lib/logger';
import { telemetry } from '@/utils/telemetry';
import { useRealtime } from '@/hooks/useRealtime';
import { useReloadTogether } from '@/hooks/useReloadTogether';
import type { DraftWithContext, MessageStatus } from '@/types';

// =============================================================================
// UTILITIES
// =============================================================================

export function filterByStatus(drafts: DraftWithContext[], status: MessageStatus | 'all'): DraftWithContext[] {
  if (status === 'all') return drafts;
  return drafts.filter(d => d.status === status);
}

export function countByStatus(drafts: DraftWithContext[]): Record<string, number> {
  return drafts.reduce((acc, draft) => {
    acc[draft.status] = (acc[draft.status] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);
}

// =============================================================================
// REACT HOOKS
// =============================================================================

interface MessagesState {
  drafts: DraftWithContext[];
  isLoading: boolean;
  isGenerating: boolean;
  error: string | null;
}

export function useMessages() {
  const [state, setState] = useState<MessagesState>({
    drafts: [],
    isLoading: true,
    isGenerating: false,
    error: null,
  });

  // As in the contacts bloc: after the first load a refetch keeps the page on screen
  // (with its Undo toast), even when the queue is empty.
  const hasLoadedRef = useRef(false);
  const requestIdRef = useRef(0);
  const draftsRef = useRef<DraftWithContext[]>([]);

  useEffect(() => {
    draftsRef.current = state.drafts;
  }, [state.drafts]);

  const fetchDrafts = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    // The last error stays until the new result is in.
    setState(prev => ({ ...prev, isLoading: !hasLoadedRef.current }));
    
    const result = await MessagesSDK.getPendingDrafts();
    if (requestId !== requestIdRef.current) return;
    hasLoadedRef.current = true;

    if (result.success) {
      draftsRef.current = result.data;
      setState({
        drafts: result.data,
        isLoading: false,
        isGenerating: false,
        error: null,
      });
      telemetry.track('drafts.loaded', { count: result.data.length });
    } else {
      // Keep what is on screen: an empty queue would read as nothing to review.
      setState(prev => ({
        drafts: prev.drafts,
        isLoading: false,
        isGenerating: false,
        error: result.error.message,
      }));
      logger.error('Failed to load drafts', { error: result.error });
    }
  }, []);

  useReloadTogether('drafts', state.error !== null, fetchDrafts);

  // Subscribe to real-time changes
  useRealtime({
    table: 'message_queue',
    onInsert: () => { 
      logger.info('New draft generated');
      fetchDrafts(); 
    },
    onUpdate: () => {
      logger.info('Draft updated/approved');
      fetchDrafts();
    },
    onDelete: () => fetchDrafts(),
  });

  useEffect(() => {
    fetchDrafts();
  }, [fetchDrafts]);

  /** Takes the draft as shown, so text changed elsewhere since is not approved. */
  const approveDraft = useCallback(async ({ id, updatedAt }: Pick<DraftWithContext, 'id' | 'updatedAt'>) => {
    const result = await MessagesSDK.approveDraft(id, updatedAt);
    if (result.success) {
      // Invalidate any earlier fetchDrafts so it cannot revert the fresh status/updatedAt.
      requestIdRef.current += 1;
      draftsRef.current = draftsRef.current.map(d =>
        d.id === id ? { ...d, status: 'APPROVED_WAITING', updatedAt: result.data.updatedAt } : d
      );
      setState(prev => ({
        ...prev,
        drafts: prev.drafts.map(d => 
          d.id === id ? { ...d, status: 'APPROVED_WAITING', updatedAt: result.data.updatedAt } : d
        )
      }));
      return true;
    } else {
       // Revert or show error
       fetchDrafts();
       throw result.error;
    }
  }, [fetchDrafts]);

  const updateDraft = useCallback(async (id: string, content: string, expectedUpdatedAt?: string) => {
    const trimmedContent = content.trim();
    const version = expectedUpdatedAt ?? draftsRef.current.find(d => d.id === id)?.updatedAt;
    const result = await MessagesSDK.updateDraft(id, trimmedContent, version || undefined);
    if (result.success) {
      requestIdRef.current += 1;
      draftsRef.current = draftsRef.current.map(d =>
        d.id === id ? {
          ...d, generatedContent: trimmedContent, editedContent: trimmedContent,
          userEdited: true, status: 'WAITING_FOR_REVIEW', updatedAt: result.data.updatedAt,
        } : d
      );
      setState(prev => ({
        ...prev,
        drafts: prev.drafts.map(d => 
          d.id === id ? {
            ...d, generatedContent: trimmedContent, editedContent: trimmedContent,
            userEdited: true, status: 'WAITING_FOR_REVIEW', updatedAt: result.data.updatedAt,
          } : d
        )
      }));
      return true;
    } else {
      fetchDrafts();
      throw result.error;
    }
  }, [fetchDrafts]);

  const rejectDraft = useCallback(async (id: string, expectedUpdatedAt?: string) => {
    const version = expectedUpdatedAt ?? draftsRef.current.find(d => d.id === id)?.updatedAt;
    const result = await MessagesSDK.rejectDraft(id, version || undefined);
    if (result.success) {
      requestIdRef.current += 1;
      draftsRef.current = draftsRef.current.filter(d => d.id !== id);
      setState(prev => ({
        ...prev,
        drafts: prev.drafts.filter(d => d.id !== id)
      }));
      return true;
    } else {
      fetchDrafts();
      throw result.error;
    }
  }, [fetchDrafts]);

  // The contact changes too; contact lists refetch through their own realtime channel.
  const markSent = useCallback(async (id: string) => {
    const result = await MessagesSDK.markSent(id);
    if (result.success) {
      requestIdRef.current += 1;
      draftsRef.current = draftsRef.current.filter(d => d.id !== id);
      setState(prev => ({
        ...prev,
        drafts: prev.drafts.filter(d => d.id !== id)
      }));
      return true;
    } else {
      fetchDrafts();
      throw result.error;
    }
  }, [fetchDrafts]);

  const undoMarkSent = useCallback(async (id: string) => {
    const result = await MessagesSDK.undoMarkSent(id);
    // Either way the queue is reloaded: on success the draft is back in it.
    fetchDrafts();
    if (!result.success) throw result.error;
    return true;
  }, [fetchDrafts]);

  const generateDraft = useCallback(async (contactId: string) => {
    setState(prev => ({ ...prev, isGenerating: true }));
    try {
      // Ad-hoc check-in: no event, so no event override or significance applies
      const result = await MessagesSDK.generateDraft(contactId, undefined);
      
      if (!result.success) {
        throw result.error;
      }
      
      const newDraft = result.data;
      
      setState(prev => ({ 
        ...prev, 
        isGenerating: false,
        drafts: [newDraft, ...prev.drafts]
      }));
      
      return newDraft;
    } catch (err) {
      setState(prev => ({ ...prev, isGenerating: false }));
      logger.error('Failed to generate draft', { error: err });
      throw err;
    }
  }, []);

  return {
    ...state,
    refetch: fetchDrafts,
    approveDraft,
    updateDraft,
    rejectDraft,
    markSent,
    undoMarkSent,
    generateDraft
  };
}

export const useDrafts = useMessages;
