/**
 * Interactions BLoC — the touchpoint log for one contact plus quick logging.
 *
 * The contacts list refreshes through the caller's onChange (pass the contacts
 * bloc's refetch) and the existing contacts realtime channel; no new channel.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { InteractionNotSyncedError, InteractionsSDK } from '@/services/interactionsSDK';
import { logger } from '@/lib/logger';
export { INTERACTION_TYPE_OPTIONS, interactionTypeLabel } from '@/utils/interaction-labels';
export { InteractionNotSyncedError };
import type { Channel, Contact, InteractionLog, InteractionPlatform, InteractionType } from '@/types';

// =============================================================================
// BUSINESS LOGIC FUNCTIONS
// =============================================================================

export const TIMELINE_LIMIT = 10;

const MESSAGING_CHANNELS: readonly Channel[] = ['WHATSAPP', 'INSTAGRAM', 'EMAIL', 'SMS'];

/** The one-tap default: a message on the contact's preferred messaging channel. */
export function defaultInteractionFor(contact: Pick<Contact, 'defaultChannel'>): {
  interactionType: InteractionType;
  platform?: InteractionPlatform;
} {
  if (MESSAGING_CHANNELS.includes(contact.defaultChannel)) {
    return { interactionType: 'MESSAGE_SENT', platform: contact.defaultChannel };
  }
  return { interactionType: 'MESSAGE_SENT' };
}

/** A platform that fits the chosen interaction type. */
export function platformForType(
  type: InteractionType,
  contact: Pick<Contact, 'defaultChannel'>
): InteractionPlatform | undefined {
  switch (type) {
    case 'MESSAGE_SENT':
    case 'MESSAGE_RECEIVED':
      return defaultInteractionFor(contact).platform;
    case 'CALL':
      return 'PHONE';
    case 'VIDEO_CALL':
      return 'VIDEO';
    case 'MEETING':
      return 'IN_PERSON';
    default:
      return undefined;
  }
}

// =============================================================================
// REACT HOOKS
// =============================================================================

interface InteractionsState {
  /** The contact these logs, loading flag and error belong to. */
  contactId: string | null;
  logs: InteractionLog[];
  isLoading: boolean;
  error: string | null;
}

export interface QuickLogOptions {
  interactionType?: InteractionType;
  summary?: string;
}

export function useInteractions(
  contactId: string | null | undefined,
  options: { onChange?: () => void } = {}
) {
  const [state, setState] = useState<InteractionsState>({ contactId: null, logs: [], isLoading: false, error: null });
  // In-flight quick logs per contact id, so each contact's busy state is independent.
  const [inFlight, setInFlight] = useState<Readonly<Record<string, number>>>({});
  const startLogging = useCallback((id: string) => {
    setInFlight(prev => ({ ...prev, [id]: (prev[id] ?? 0) + 1 }));
  }, []);
  const finishLogging = useCallback((id: string) => {
    setInFlight(prev => {
      const { [id]: count = 0, ...rest } = prev;
      return count > 1 ? { ...rest, [id]: count - 1 } : rest;
    });
  }, []);
  const isLogging = useCallback((id: string) => (inFlight[id] ?? 0) > 0, [inFlight]);

  // Keep the latest callback without re-creating the actions on every render.
  const onChangeRef = useRef(options.onChange);
  useEffect(() => {
    onChangeRef.current = options.onChange;
  }, [options.onChange]);

  const contactIdRef = useRef(contactId);
  useEffect(() => {
    contactIdRef.current = contactId;
  }, [contactId]);

  const fetchLogs = useCallback(async (id: string) => {
    setState(prev => ({ ...prev, isLoading: true, error: null }));
    const result = await InteractionsSDK.list(id, TIMELINE_LIMIT);
    // Ignore a response for a contact that is no longer selected.
    if (contactIdRef.current !== id) return;
    if (result.success) {
      setState({ contactId: id, logs: result.data, isLoading: false, error: null });
    } else {
      setState({ contactId: id, logs: [], isLoading: false, error: result.error.message });
      logger.error('Failed to load interactions', { error: result.error });
    }
  }, []);

  useEffect(() => {
    if (contactId) {
      fetchLogs(contactId);
    } else {
      setState({ contactId: null, logs: [], isLoading: false, error: null });
    }
  }, [contactId, fetchLogs]);

  // Until the newly selected contact's logs arrive, show none: the previous
  // contact's logs (with live delete buttons) must not render in its panel.
  const selected = contactId ?? null;
  const view = state.contactId === selected
    ? { logs: state.logs, isLoading: state.isLoading, error: state.error }
    : { logs: [] as InteractionLog[], isLoading: selected !== null, error: null };

  const afterWrite = useCallback(async (affectedContactId?: string) => {
    const current = contactIdRef.current;
    if (current && (!affectedContactId || affectedContactId === current)) {
      await fetchLogs(current);
    }
    onChangeRef.current?.();
  }, [fetchLogs]);

  const quickLog = useCallback(async (contact: Contact, opts: QuickLogOptions = {}) => {
    const interactionType = opts.interactionType ?? defaultInteractionFor(contact).interactionType;
    startLogging(contact.id);
    try {
      const result = await InteractionsSDK.log({
        contactId: contact.id,
        interactionType,
        platform: platformForType(interactionType, contact),
        summary: opts.summary,
      });
      if (!result.success) {
        // The log was kept even though the write failed: show it before reporting.
        if (result.error instanceof InteractionNotSyncedError) await afterWrite(contact.id);
        throw result.error;
      }
      const { previousLastInteractionDate, ...log } = result.data;
      if (previousLastInteractionDate !== undefined) previousDates.current.set(log.id, previousLastInteractionDate);
      await afterWrite(contact.id);
      return log;
    } finally {
      finishLogging(contact.id);
    }
  }, [afterWrite, startLogging, finishLogging]);

  // Each quick log's last-contact date from before it, so Undo can put it back.
  const previousDates = useRef(new Map<string, string | null>());

  const remove = useCallback(async (logId: string) => {
    const result = await InteractionsSDK.remove(logId);
    if (!result.success) throw result.error;
    previousDates.current.delete(logId);
    await afterWrite();
  }, [afterWrite]);

  const undo = useCallback(async (logId: string) => {
    const known = previousDates.current.has(logId);
    const result = known
      ? await InteractionsSDK.remove(logId, { restoreTo: previousDates.current.get(logId) ?? null })
      : await InteractionsSDK.remove(logId);
    if (!result.success) throw result.error;
    previousDates.current.delete(logId);
    await afterWrite();
  }, [afterWrite]);

  return {
    ...view,
    /** True while a quick log for this contact is being saved. */
    isLogging,
    refetch: useCallback(() => (contactIdRef.current ? fetchLogs(contactIdRef.current) : Promise.resolve()), [fetchLogs]),
    quickLog,
    remove,
    /**
     * Undo a just-made log: restores the newer of the remaining touchpoints and
     * the contact's date from before the log.
     */
    undo,
  };
}
