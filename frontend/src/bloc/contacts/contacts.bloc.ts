import { useState, useEffect, useCallback, useRef } from 'react';
import { ContactsSDK } from '@/services/contactsSDK';
import { logger } from '@/lib/logger';
import { telemetry } from '@/utils/telemetry';
import { useRealtime } from '@/hooks/useRealtime';
import { useReloadTogether } from '@/hooks/useReloadTogether';
import { sortByUrgency } from '@/utils/cadence';
import type { Contact } from '@/types';

export {
  filterContacts,
  countActiveFilters,
  parseDueFilter,
  DEFAULT_CONTACT_FILTERS,
} from '@/utils/contact-filters';
export type { ContactFilters, DueFilter } from '@/utils/contact-filters';

// =============================================================================
// STATE TYPES
// =============================================================================

interface ContactsState {
  contacts: Contact[];
  isLoading: boolean;
  error: string | null;
}

// =============================================================================
// BUSINESS LOGIC FUNCTIONS
// =============================================================================

/** Lower case without accents, so "jose" finds "José". */
function fold(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** Search over name, nickname, email and tags, ignoring case and accents. "#tag" finds tags. */
export function filterContactsByQuery(contacts: Contact[], query: string): Contact[] {
  const q = fold(query.trim());
  if (!q) return contacts;
  const tagQuery = q.replace(/^#/, '');
  return contacts.filter(contact =>
    [contact.fullName, contact.nickname, contact.email].some(text => text && fold(text).includes(q)) ||
    contact.tags?.some(tag => fold(tag).includes(tagQuery))
  );
}

export function countCriticalContacts(contacts: Contact[]): number {
  return contacts.filter(c => c.healthScore < 40).length;
}

export function calculateAverageHealth(contacts: Contact[]): number {
  if (contacts.length === 0) return 0;
  const total = contacts.reduce((sum, c) => sum + c.healthScore, 0);
  return Math.round(total / contacts.length);
}

export function sortContacts(
  contacts: Contact[],
  field: 'name' | 'health' | 'intimacy',
  direction: 'asc' | 'desc' = 'asc'
): Contact[] {
  const sorted = [...contacts].sort((a, b) => {
    let comparison = 0;
    switch (field) {
      case 'name':
        comparison = a.fullName.localeCompare(b.fullName);
        break;
      case 'health':
        comparison = a.healthScore - b.healthScore;
        break;
      case 'intimacy':
        comparison = a.intimacyLevel - b.intimacyLevel;
        break;
    }
    return direction === 'asc' ? comparison : -comparison;
  });
  return sorted;
}

// =============================================================================
// REACT HOOKS
// =============================================================================

export function useContacts() {
  const [state, setState] = useState<ContactsState>({
    contacts: [],
    isLoading: true,
    error: null,
  });

  // Only the first load shows the loading state, which replaces the page. Later
  // ones (a retry, after a write, a realtime event) keep what is on screen: the
  // list, or the error and any open form.
  const hasLoadedRef = useRef(false);
  const requestIdRef = useRef(0);
  const contactsRef = useRef<Contact[]>([]);

  useEffect(() => {
    contactsRef.current = state.contacts;
  }, [state.contacts]);

  const fetchContacts = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setState(prev => ({ ...prev, isLoading: !hasLoadedRef.current }));
    
    // Use SDK
    const result = await ContactsSDK.getContacts();
    if (requestId !== requestIdRef.current) return;
    hasLoadedRef.current = true;

    if (result.success) {
      const sorted = sortByUrgency(result.data);
      contactsRef.current = sorted;
      setState({
        // Most overdue first, from the recomputed last-contact data (B9).
        contacts: sorted,
        isLoading: false,
        error: null,
      });
      telemetry.track('contacts.loaded', { count: result.data.length });
    } else {
      // Keep whatever is on screen: a failed background refetch must not
      // empty the list (it would read as "No contacts yet").
      setState(prev => ({
        contacts: prev.contacts,
        isLoading: false,
        error: result.error.message,
      }));
      logger.error('Failed to load contacts', { error: result.error });
    }
  }, []);

  useReloadTogether('contacts', state.error !== null, fetchContacts);

  // Subscribe to real-time changes
  useRealtime({
    table: 'contacts',
    onInsert: () => {
      logger.info('Realtime: Contact added');
      fetchContacts();
    },
    onUpdate: () => {
      logger.info('Realtime: Contact updated');
      fetchContacts();
    },
    onDelete: () => {
      logger.info('Realtime: Contact deleted');
      fetchContacts();
    },
  });

  useEffect(() => {
    fetchContacts();
  }, [fetchContacts]);

  const addContact = useCallback(async (data: Partial<Contact>) => {
    const result = await ContactsSDK.createContact(data);
    if (result.success) {
      fetchContacts(); 
      return result.data;
    } else {
      throw result.error;
    }
  }, [fetchContacts]);

  const updateContact = useCallback(async (id: string, updates: Partial<Contact>, expectedUpdatedAt?: string) => {
    const version = expectedUpdatedAt ?? contactsRef.current.find(c => c.id === id)?.updatedAt;
    const result = await ContactsSDK.updateContact(id, updates, version || undefined);
    if (!result.success) {
      fetchContacts();
      throw result.error;
    }
    contactsRef.current = contactsRef.current.map(c => c.id === id ? result.data : c);
    setState(prev => ({
      ...prev,
      contacts: prev.contacts.map(c => c.id === id ? result.data : c),
    }));
    fetchContacts();
    return result.data;
  }, [fetchContacts]);

  const deleteContact = useCallback(async (id: string) => {
    const result = await ContactsSDK.deleteContact(id);
    if (!result.success) throw result.error;
    // Drop it now: the refetch takes a moment and can fail, and deleting it a
    // second time would report "not found".
    setState(prev => ({ ...prev, contacts: prev.contacts.filter(c => c.id !== id) }));
    fetchContacts();
    return true;
  }, [fetchContacts]);

  return {
    ...state,
    refetch: fetchContacts,
    addContact,
    updateContact,
    deleteContact
  };
}

export function useSelectedContact() {
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
  
  const select = useCallback((contact: Contact) => {
    telemetry.track('contact.selected', { contactId: contact.id });
    setSelectedContact(contact);
  }, []);
  
  const clear = useCallback(() => {
    setSelectedContact(null);
  }, []);
  
  return {
    selectedContact,
    select,
    clear,
  };
}
