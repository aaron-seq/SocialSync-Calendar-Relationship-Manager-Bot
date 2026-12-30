/**
 * Interactions BLoC — the touchpoint log for one contact plus quick logging.
 *
 * The contacts list refreshes through the caller's onChange (pass the contacts
 * bloc's refetch) and the existing contacts realtime channel; no new channel.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { isEqual, parseISO } from 'date-fns';
import { InteractionNotSyncedError, InteractionsSDK } from '@/services/interactionsSDK';
import { logger } from '@/lib/logger';
export { InteractionNotSyncedError };
import type { Channel, Contact, InteractionLog, InteractionPlatform, InteractionType } from '@/types';

// =============================================================================
// BUSINESS LOGIC FUNCTIONS
// =============================================================================

const TIMELINE_LIMIT = 10;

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

  const requestIdRef = useRef(0);

  const fetchLogs = useCallback(async (id: string) => {
    const requestId = ++requestIdRef.current;
    // The last error, with its Retry button, stays until the new result is in.
    setState(prev => ({ ...prev, isLoading: true }));
    const result = await InteractionsSDK.list(id, TIMELINE_LIMIT);
    // Ignore a response for a contact that is no longer selected or superseded by a newer fetch.
    if (contactIdRef.current !== id || requestId !== requestIdRef.current) return;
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
      requestIdRef.current += 1;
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
      if (previousLastInteractionDate !== undefined) {
        previousDates.current.set(log.id, { contactId: log.contactId, previous: previousLastInteractionDate });
      }
      await afterWrite(contact.id);
      return log;
    } finally {
      finishLogging(contact.id);
    }
  }, [afterWrite, startLogging, finishLogging]);

  // Each quick log's last-contact date from before it, so Undo can put it back.
  const previousDates = useRef(new Map<string, { contactId: string; previous: string | null }>());

  // Removals by log id, finished ones included: a second click on the same log
  // joins the first instead of failing with "not found". Failed ones are
  // forgotten, so they can be retried.
  const removals = useRef(new Map<string, Promise<void>>());
  // One at a time: each removal reads the date the one before it left behind.
  const lastRemoval = useRef<Promise<void>>(Promise.resolve());

  const removeLog = useCallback((logId: string, isUndo: boolean): Promise<void> => {
    const started = removals.current.get(logId);
    if (started) return started;

    const removal = lastRemoval.current.then(async () => {
      const own = previousDates.current.get(logId);
      const result = isUndo && own
        ? await InteractionsSDK.remove(logId, { restoreTo: own.previous })
        : await InteractionsSDK.remove(logId);
      if (!result.success) throw result.error;

      // Logs made on top of this one would restore its date, which is now gone:
      // they inherit the date from before it, or recompute when that is unknown.
      const { contactId: removedContactId, interactionDate } = result.data;
      previousDates.current.delete(logId);
      for (const [id, entry] of previousDates.current) {
        if (entry.contactId !== removedContactId || entry.previous === null) continue;
        if (!isEqual(parseISO(entry.previous), parseISO(interactionDate))) continue;
        if (own) previousDates.current.set(id, { ...entry, previous: own.previous });
        else previousDates.current.delete(id);
      }
      await afterWrite();
    });
    removals.current.set(logId, removal);
    lastRemoval.current = removal.catch(() => { removals.current.delete(logId); });
    return removal;
  }, [afterWrite]);

  const remove = useCallback((logId: string) => removeLog(logId, false), [removeLog]);
  const undo = useCallback((logId: string) => removeLog(logId, true), [removeLog]);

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
