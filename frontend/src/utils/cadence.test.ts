import { describe, it, expect } from 'vitest';
import { subDays, subHours } from 'date-fns';
import {
  cadenceDays,
  getCadence,
  formatDueLabel,
  sortByUrgency,
  selectReachOut,
  DUE_SOON_DAYS,
} from '@/utils/cadence';
import { calculateHealthScore, getFrequencyDescription } from '@/utils/relationship-math';
import type { Contact } from '@/types';

const NOW = new Date('2026-06-15T12:00:00Z');

let seq = 0;
function person(daysAgo: number | null, over: Partial<Contact> = {}): Contact {
  seq += 1;
  return {
    id: `c${seq}`, userId: 'u1', fullName: `Person ${seq}`, relationType: 'FRIEND', intimacyLevel: 5,
    defaultChannel: 'WHATSAPP', defaultAutoPolicy: 'ALWAYS_REVIEW', healthScore: 50, ghostingRiskScore: 0,
    lastInteractionDate: daysAgo === null ? undefined : subDays(NOW, daysAgo).toISOString(),
    createdAt: '', updatedAt: '', ...over,
  };
}

describe('cadenceDays', () => {
  it('uses the existing ideal-frequency formula, rounded down to whole days', () => {
    expect(cadenceDays(1)).toBe(54);
    expect(cadenceDays(5)).toBe(32);
    expect(cadenceDays(10)).toBe(5);
    expect(cadenceDays(0)).toBe(32);
  });
});

describe('getCadence status boundaries (intimacy 5, every 32 days)', () => {
  it.each([
    [0, 'on_track', 32],
    [28, 'on_track', 4],
    [29, 'due_soon', DUE_SOON_DAYS],
    [32, 'due_soon', 0],
    [33, 'overdue', -1],
    [62, 'overdue', -30],
  ] as const)('%i days since contact -> %s', (daysAgo, status, daysUntilDue) => {
    const cadence = getCadence(person(daysAgo), NOW);
    expect(cadence.status).toBe(status);
    expect(cadence.daysUntilDue).toBe(daysUntilDue);
  });

  it('marks a contact with no log as never contacted', () => {
    expect(getCadence(person(null), NOW)).toEqual({
      status: 'never_contacted', daysUntilDue: null, dueDate: null, cadenceDays: 32,
    });
  });

  it('gives the due date from the last contact', () => {
    const cadence = getCadence(person(10), NOW);
    expect(cadence.dueDate?.toISOString()).toBe(subDays(NOW, 10 - 32).toISOString());
  });

  it('counts whole days like the health score does', () => {
    // 32 days and 23 hours is still day 32.
    const c = person(null, { lastInteractionDate: subHours(subDays(NOW, 32), 23).toISOString() });
    expect(getCadence(c, NOW).status).toBe('due_soon');
  });

  it('is overdue exactly when the health score has started to drop', () => {
    for (let intimacy = 1; intimacy <= 10; intimacy++) {
      for (let days = 0; days <= 70; days++) {
        const c = person(days, { intimacyLevel: intimacy });
        const overdue = getCadence(c, NOW).status === 'overdue';
        expect(overdue).toBe(calculateHealthScore(c, NOW) < 100);
      }
    }
  });
});

describe('formatDueLabel', () => {
  it('words each status', () => {
    expect(formatDueLabel(getCadence(person(33), NOW))).toBe('Overdue by 1 day');
    expect(formatDueLabel(getCadence(person(40), NOW))).toBe('Overdue by 8 days');
    expect(formatDueLabel(getCadence(person(32), NOW))).toBe('Due today');
    expect(formatDueLabel(getCadence(person(31), NOW))).toBe('Due in 1 day');
    expect(formatDueLabel(getCadence(person(2), NOW))).toBe('Due in 30 days');
    expect(formatDueLabel(getCadence(person(null), NOW))).toBe('No contact logged yet');
  });
});

describe('getFrequencyDescription', () => {
  it('matches the cadence the formula uses', () => {
    expect(getFrequencyDescription(5)).toBe('About every 32 days');
    expect(getFrequencyDescription(1)).toBe('About every 54 days');
    expect(getFrequencyDescription(10)).toBe('About every 5 days');
    for (let i = 1; i <= 10; i++) {
      expect(getFrequencyDescription(i)).toBe(`About every ${cadenceDays(i)} days`);
    }
  });
});

describe('sortByUrgency', () => {
  it('puts the most overdue first, then due soon, on track, and never contacted last', () => {
    const never = person(null, { fullName: 'Nia' });
    const onTrack = person(5, { fullName: 'Omar' });
    const soon = person(30, { fullName: 'Pat' });
    const late = person(40, { fullName: 'Quinn' });
    const later = person(60, { fullName: 'Ray' });
    const sorted = sortByUrgency([never, onTrack, soon, late, later], NOW);
    expect(sorted.map(c => c.fullName)).toEqual(['Ray', 'Quinn', 'Pat', 'Omar', 'Nia']);
  });

  it('breaks ties by name and does not mutate the input', () => {
    const b = person(40, { fullName: 'Bea' });
    const a = person(40, { fullName: 'Al' });
    const n2 = person(null, { fullName: 'Zed' });
    const n1 = person(null, { fullName: 'Max' });
    const input = [b, n2, a, n1];
    expect(sortByUrgency(input, NOW).map(c => c.fullName)).toEqual(['Al', 'Bea', 'Max', 'Zed']);
    expect(input.map(c => c.fullName)).toEqual(['Bea', 'Zed', 'Al', 'Max']);
  });
});

describe('selectReachOut', () => {
  it('keeps only overdue and due-soon contacts, most urgent first', () => {
    const contacts = [person(null), person(1), person(30, { fullName: 'Soon' }), person(50, { fullName: 'Late' })];
    const { items, total } = selectReachOut(contacts, NOW);
    expect(total).toBe(2);
    expect(items.map(c => c.fullName)).toEqual(['Late', 'Soon']);
  });

  it('caps the list at 5 by default and reports the full total', () => {
    const contacts = Array.from({ length: 8 }, (_, i) => person(40 + i));
    const { items, total } = selectReachOut(contacts, NOW);
    expect(items).toHaveLength(5);
    expect(total).toBe(8);
    expect(items[0].id).toBe(contacts[7].id);
  });

  it('honours a custom cap and never includes contacts with no log', () => {
    const contacts = [person(null), person(null), person(45), person(46)];
    expect(selectReachOut(contacts, NOW, 1).items).toHaveLength(1);
    expect(selectReachOut([person(null)], NOW)).toEqual({ items: [], total: 0 });
  });
});
