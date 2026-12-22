/**
 * Contact list filters (relation type, tag, due status). Pure, no I/O.
 * Re-exported by the contacts bloc; components import the types from here.
 */
import { getCadence } from '@/utils/cadence';
import type { CadenceStatus } from '@/utils/cadence';
import type { Contact, RelationType } from '@/types';

/** 'reach_out' means overdue or due soon, the dashboard's list. */
export type DueFilter = 'all' | 'reach_out' | CadenceStatus;

export interface ContactFilters {
  relationType: RelationType | 'ALL';
  tag: string | null;
  due: DueFilter;
}

export const DEFAULT_CONTACT_FILTERS: ContactFilters = { relationType: 'ALL', tag: null, due: 'all' };

const DUE_FILTERS: readonly DueFilter[] = ['all', 'reach_out', 'overdue', 'due_soon', 'on_track', 'never_contacted'];

export function parseDueFilter(value: string | null | undefined): DueFilter {
  return DUE_FILTERS.includes(value as DueFilter) ? (value as DueFilter) : 'all';
}

export function filterContacts(contacts: Contact[], filters: ContactFilters, now: Date = new Date()): Contact[] {
  return contacts.filter(contact => {
    if (filters.relationType !== 'ALL' && contact.relationType !== filters.relationType) return false;
    if (filters.tag && !contact.tags?.includes(filters.tag)) return false;
    if (filters.due !== 'all') {
      const { status } = getCadence(contact, now);
      if (filters.due === 'reach_out') return status === 'overdue' || status === 'due_soon';
      return status === filters.due;
    }
    return true;
  });
}

export function countActiveFilters(filters: ContactFilters): number {
  return (filters.relationType !== 'ALL' ? 1 : 0) + (filters.tag ? 1 : 0) + (filters.due !== 'all' ? 1 : 0);
}
