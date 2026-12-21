/**
 * Interactions BLoC — the touchpoint log for one contact plus quick logging.
 *
 * The contacts list refreshes through the caller's onChange (pass the contacts
 * bloc's refetch) and the existing contacts realtime channel; no new channel.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { InteractionsSDK } from '@/services/interactionsSDK';
import { logger } from '@/lib/logger';
import type { Channel, Contact, InteractionLog, InteractionPlatform, InteractionType } from '@/types';

// =============================================================================
// BUSINESS LOGIC FUNCTIONS
// =============================================================================

export const TIMELINE_LIMIT = 10;

const MESSAGING_CHANNELS: readonly Channel[] = ['WHATSAPP', 'INSTAGRAM', 'EMAIL', 'SMS'];

export const INTERACTION_TYPE_OPTIONS: { value: InteractionType; label: string }[] = [
  { value: 'MESSAGE_SENT', label: 'Message sent' },
  { value: 'MESSAGE_RECEIVED', label: 'Message received' },
  { value: 'CALL', label: 'Call' },
  { value: 'VIDEO_CALL', label: 'Video call' },
  { value: 'MEETING', label: 'Met up' },
  { value: 'GIFT_SENT', label: 'Gift sent' },
  { value: 'GIFT_RECEIVED', label: 'Gift received' },
  { value: 'NOTE', label: 'Note' },
];

export function interactionTypeLabel(type: InteractionType): string {
  return INTERACTION_TYPE_OPTIONS.find(o => o.value === type)?.label ?? type;
}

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
  const [state, setState] = useState<InteractionsState>({ logs: [], isLoading: false, error: null });
  const [loggingContactId, setLoggingContactId] = useState<string | null>(null);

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
      setState({ logs: result.data, isLoading: false, error: null });
    } else {
      setState({ logs: [], isLoading: false, error: result.error.message });
      logger.error('Failed to load interactions', { error: result.error });
    }
  }, []);

  useEffect(() => {
    if (contactId) {
      fetchLogs(contactId);
    } else {
      setState({ logs: [], isLoading: false, error: null });
    }
  }, [contactId, fetchLogs]);

  const afterWrite = useCallback(async (affectedContactId?: string) => {
    const current = contactIdRef.current;
    if (current && (!affectedContactId || affectedContactId === current)) {
      await fetchLogs(current);
    }
    onChangeRef.current?.();
  }, [fetchLogs]);

  const quickLog = useCallback(async (contact: Contact, opts: QuickLogOptions = {}) => {
    const interactionType = opts.interactionType ?? defaultInteractionFor(contact).interactionType;
    setLoggingContactId(contact.id);
    try {
      const result = await InteractionsSDK.log({
        contactId: contact.id,
        interactionType,
        platform: platformForType(interactionType, contact),
        summary: opts.summary,
      });
      if (!result.success) throw result.error;
      await afterWrite(contact.id);
      return result.data;
    } finally {
      setLoggingContactId(null);
    }
  }, [afterWrite]);

  const remove = useCallback(async (logId: string) => {
    const result = await InteractionsSDK.remove(logId);
    if (!result.success) throw result.error;
    await afterWrite();
  }, [afterWrite]);

  return {
    ...state,
    loggingContactId,
    refetch: useCallback(() => (contactIdRef.current ? fetchLogs(contactIdRef.current) : Promise.resolve()), [fetchLogs]),
    quickLog,
    remove,
    /** Undo a just-made log. Same as remove. */
    undo: remove,
  };
}
