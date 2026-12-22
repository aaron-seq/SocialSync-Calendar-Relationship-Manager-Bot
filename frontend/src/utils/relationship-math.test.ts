/**
 * Pinned behaviour of the hand-tuned health-score and ghosting-risk curves.
 *
 * These numbers were captured from the formula as it stood before the
 * touchpoint log and cadence work. Later changes must keep every row
 * identical; if a row changes, the displayed score of every contact changes.
 */
import { describe, it, expect } from 'vitest';
import { subDays } from 'date-fns';
import { calculateHealthScore, calculateGhostingRisk } from '@/utils/relationship-math';
import type { Contact } from '@/types';

const NOW = new Date('2026-06-15T12:00:00Z');

function contactAt(intimacyLevel: number, daysAgo: number | null): Contact {
  return {
    id: 'c1',
    userId: 'u1',
    fullName: 'Test Person',
    relationType: 'FRIEND',
    intimacyLevel,
    defaultChannel: 'WHATSAPP',
    defaultAutoPolicy: 'ALWAYS_REVIEW',
    healthScore: 50,
    ghostingRiskScore: 0,
    lastInteractionDate: daysAgo === null ? undefined : subDays(NOW, daysAgo).toISOString(),
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };
}

// [intimacy, days probed: 0, floor(ideal), floor(ideal)+1, floor(ideal)+30, never]
//   expected health scores, expected ghosting risks
const PINNED: [number, (number | null)[], number[], number[]][] = [
  [1, [0, 54, 55, 84, null], [100, 100, 99, 26, 50], [0, 0, 0.01, 0.74, 0.5]],
  [2, [0, 49, 50, 79, null], [100, 100, 97, 10, 50], [0, 0, 0.03, 0.9, 0.5]],
  [3, [0, 43, 44, 73, null], [100, 100, 98, 0, 50], [0, 0, 0.02, 1, 0.5]],
  [4, [0, 38, 39, 68, null], [100, 100, 96, 0, 50], [0, 0, 0.04, 1, 0.5]],
  [5, [0, 32, 33, 62, null], [100, 100, 98, 0, 50], [0, 0, 0.02, 1, 0.5]],
  [6, [0, 27, 28, 57, null], [100, 100, 95, 0, 50], [0, 0, 0.05, 1, 0.5]],
  [7, [0, 21, 22, 51, null], [100, 100, 97, 0, 50], [0, 0, 0.03, 1, 0.5]],
  [8, [0, 16, 17, 46, null], [100, 100, 94, 0, 50], [0, 0, 0.06, 1, 0.5]],
  [9, [0, 10, 11, 40, null], [100, 100, 97, 0, 50], [0, 0, 0.03, 1, 0.5]],
  [10, [0, 5, 6, 35, null], [100, 100, 93, 0, 50], [0, 0, 0.07, 1, 0.5]],
];

describe('calculateHealthScore (pinned)', () => {
  it.each(PINNED)('intimacy %i', (intimacy, days, health) => {
    const actual = days.map(d => calculateHealthScore(contactAt(intimacy, d), NOW));
    expect(actual).toEqual(health);
  });

  it('treats a missing intimacy level as 5', () => {
    expect(calculateHealthScore(contactAt(0, 33), NOW)).toBe(98);
  });
});

describe('calculateGhostingRisk (pinned)', () => {
  it.each(PINNED)('intimacy %i', (intimacy, days, _health, risk) => {
    const actual = days.map(d => calculateGhostingRisk(contactAt(intimacy, d), NOW));
    expect(actual).toEqual(risk);
  });
});

it('raises the ghosting risk of close contacts (intimacy above 7) once health drops below 40', () => {
  // Health 34 gives 0.66 without the 1.5 boost. Health 40 and intimacy 7 are just outside it.
  expect(calculateGhostingRisk(contactAt(8, 27), NOW)).toBe(0.99);
  expect(calculateGhostingRisk(contactAt(8, 26), NOW)).toBe(0.6);
  expect(calculateGhostingRisk(contactAt(7, 34), NOW)).toBe(0.69);
});
