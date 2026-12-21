/**
 * Keep-in-touch cadence, derived from the existing health-score formula.
 *
 * A contact is due every cadenceDays(intimacy) days after the last logged
 * touchpoint. No new columns: the due date is computed, so health scores are
 * unchanged. Days are counted the same way as calculateHealthScore
 * (whole days via differenceInDays), so "overdue" starts exactly when the
 * score starts to fall below 100.
 *
 * Pure functions, no I/O.
 */
import { addDays, differenceInDays, parseISO } from 'date-fns';
import { cadenceDays } from '@/utils/relationship-math';
import type { Contact } from '@/types';

export { cadenceDays };

export type CadenceStatus = 'overdue' | 'due_soon' | 'on_track' | 'never_contacted';

export interface Cadence {
  status: CadenceStatus;
  /** Negative when overdue; null when never contacted. */
  daysUntilDue: number | null;
  dueDate: Date | null;
  cadenceDays: number;
}

/** "Due soon" covers today and the next 3 days. */
export const DUE_SOON_DAYS = 3;
export const REACH_OUT_MAX = 5;

export function getCadence(
  contact: Pick<Contact, 'intimacyLevel' | 'lastInteractionDate'>,
  now: Date = new Date()
): Cadence {
  const days = cadenceDays(contact.intimacyLevel);
  if (!contact.lastInteractionDate) {
    return { status: 'never_contacted', daysUntilDue: null, dueDate: null, cadenceDays: days };
  }

  const last = parseISO(contact.lastInteractionDate);
  const daysUntilDue = days - differenceInDays(now, last);
  const status: CadenceStatus =
    daysUntilDue < 0 ? 'overdue' : daysUntilDue <= DUE_SOON_DAYS ? 'due_soon' : 'on_track';

  return { status, daysUntilDue, dueDate: addDays(last, days), cadenceDays: days };
}

const plural = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

export function formatDueLabel(cadence: Cadence): string {
  if (cadence.status === 'never_contacted' || cadence.daysUntilDue === null) return 'No contact logged yet';
  if (cadence.daysUntilDue < 0) return `Overdue by ${plural(-cadence.daysUntilDue)}`;
  if (cadence.daysUntilDue === 0) return 'Due today';
  return `Due in ${plural(cadence.daysUntilDue)}`;
}

/** Most overdue first, then soonest due; never-contacted last; ties by name. */
export function sortByUrgency<T extends Contact>(contacts: T[], now: Date = new Date()): T[] {
  const keyed = contacts.map(contact => ({ contact, due: getCadence(contact, now).daysUntilDue }));
  keyed.sort((a, b) => {
    if (a.due === null && b.due !== null) return 1;
    if (b.due === null && a.due !== null) return -1;
    if (a.due !== null && b.due !== null && a.due !== b.due) return a.due - b.due;
    return a.contact.fullName.localeCompare(b.contact.fullName);
  });
  return keyed.map(k => k.contact);
}

/**
 * Who to reach out to today: overdue and due-soon contacts only, most urgent
 * first, capped at `max`. Contacts with no log are left out on purpose.
 */
export function selectReachOut<T extends Contact>(
  contacts: T[],
  now: Date = new Date(),
  max: number = REACH_OUT_MAX
): { items: T[]; total: number } {
  const due = contacts.filter(c => {
    const { status } = getCadence(c, now);
    return status === 'overdue' || status === 'due_soon';
  });
  const sorted = sortByUrgency(due, now);
  return { items: sorted.slice(0, max), total: sorted.length };
}
