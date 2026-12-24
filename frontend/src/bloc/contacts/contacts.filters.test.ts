import { describe, expect, it } from 'vitest';
import { subDays } from 'date-fns';
import {
  filterContactsByQuery,
  filterContacts,
  countActiveFilters,
  DEFAULT_CONTACT_FILTERS,
  parseDueFilter,
} from '@/bloc/contacts/contacts.bloc';
import type { Contact } from '@/types';

const NOW = new Date('2026-06-15T12:00:00Z');
const make = (over: Partial<Contact>): Contact => ({
  id: over.fullName ?? 'x', userId: 'u1', fullName: 'X', relationType: 'FRIEND', intimacyLevel: 5,
  defaultChannel: 'SMS', defaultAutoPolicy: 'ALWAYS_REVIEW', healthScore: 50, ghostingRiskScore: 0,
  createdAt: '', updatedAt: '', ...over,
});

const alice = make({ fullName: 'Alice Park', nickname: 'Al', email: 'alice@Example.com', tags: ['climbing', 'work'],
  relationType: 'WORK', lastInteractionDate: subDays(NOW, 40).toISOString() });
const bob = make({ fullName: 'Bob Stone', tags: ['family'], relationType: 'FAMILY',
  lastInteractionDate: subDays(NOW, 30).toISOString() });
const cara = make({ fullName: 'Cara Diaz', relationType: 'FRIEND', lastInteractionDate: subDays(NOW, 2).toISOString() });
const dev = make({ fullName: 'Dev Rao', relationType: 'FRIEND' });
const jose = make({ fullName: 'José Núñez', tags: ['café'] });
const all = [alice, bob, cara, dev];

describe('filterContactsByQuery (search)', () => {
  it.each([
    ['name', 'park', [alice]],
    ['nickname', 'AL', [alice]],
    ['email, case-insensitive', 'ALICE@example', [alice]],
    ['tag', 'Famil', [bob]],
    ['surrounding spaces', '  stone ', [bob]],
  ])('matches %s', (_label, query, expected) => {
    expect(filterContactsByQuery(all, query)).toEqual(expected);
  });

  it.each([
    ['a name typed without accents', 'jose nunez', jose],
    ['a name typed with accents', 'JOSÉ', jose],
    ['a tag typed without accents', 'cafe', jose],
    ['a tag typed as #tag', '#famil', bob],
    ['an accented #tag', '#Café', jose],
  ])('matches %s', (_label, query, expected) => {
    expect(filterContactsByQuery([...all, jose], query)).toEqual([expected]);
  });

  it('returns everyone for an empty query and nobody for a miss', () => {
    expect(filterContactsByQuery(all, '')).toBe(all);
    expect(filterContactsByQuery(all, '   ')).toBe(all);
    expect(filterContactsByQuery(all, 'zzz')).toEqual([]);
  });
});

describe('filterContacts', () => {
  it('passes everyone with the default filters', () => {
    expect(filterContacts(all, DEFAULT_CONTACT_FILTERS, NOW)).toEqual(all);
  });

  it('filters by relation type', () => {
    expect(filterContacts(all, { ...DEFAULT_CONTACT_FILTERS, relationType: 'FRIEND' }, NOW)).toEqual([cara, dev]);
  });

  it('filters by tag', () => {
    expect(filterContacts(all, { ...DEFAULT_CONTACT_FILTERS, tag: 'work' }, NOW)).toEqual([alice]);
  });

  it.each([
    ['overdue', [alice]],
    ['due_soon', [bob]],
    ['on_track', [cara]],
    ['never_contacted', [dev]],
    ['reach_out', [alice, bob]],
  ] as const)('filters by due status %s', (due, expected) => {
    expect(filterContacts(all, { ...DEFAULT_CONTACT_FILTERS, due }, NOW)).toEqual(expected);
  });

  it('combines filters', () => {
    expect(filterContacts(all, { relationType: 'WORK', tag: 'family', due: 'all' }, NOW)).toEqual([]);
  });

  it('counts active filters', () => {
    expect(countActiveFilters(DEFAULT_CONTACT_FILTERS)).toBe(0);
    expect(countActiveFilters({ relationType: 'WORK', tag: 'x', due: 'overdue' })).toBe(3);
  });

  it('reads a due filter from a URL value', () => {
    expect(parseDueFilter('reach_out')).toBe('reach_out');
    expect(parseDueFilter('overdue')).toBe('overdue');
    expect(parseDueFilter('nonsense')).toBe('all');
    expect(parseDueFilter(null)).toBe('all');
  });
});
