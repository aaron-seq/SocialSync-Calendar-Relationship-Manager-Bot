/**
 * Unit Tests: Contacts Helpers
 * 
 * Tests business logic functions in isolation from React components.
 * Following the principle: test happy path first, then edge cases.
 */

import { describe, it, expect } from 'vitest';
import {
  countCriticalContacts,
  calculateAverageHealth,
} from '@/bloc/contacts/contacts.bloc';
import type { Contact } from '@/types';

// =============================================================================
// TEST FIXTURES
// =============================================================================

const mockContact: Contact = {
  id: '1',
  userId: 'user-1',
  fullName: 'John Doe',
  nickname: 'Johnny',
  relationType: 'FRIEND',
  intimacyLevel: 7,
  healthScore: 75,
  defaultChannel: 'WHATSAPP',
  defaultAutoPolicy: 'AUTO_SEND_LOW_RISK',
  ghostingRiskScore: 0.2,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const mockContacts: Contact[] = [
  { ...mockContact, id: '1', fullName: 'Alice', healthScore: 85 },
  { ...mockContact, id: '2', fullName: 'Bob', healthScore: 30 },
  { ...mockContact, id: '3', fullName: 'Charlie', healthScore: 55 },
  { ...mockContact, id: '4', fullName: 'Diana', healthScore: 35 },
];

// =============================================================================
// TESTS: countCriticalContacts
// =============================================================================

describe('countCriticalContacts', () => {
  it('should count contacts with healthScore < 40', () => {
    const result = countCriticalContacts(mockContacts);
    
    // Bob (30) and Diana (35) are critical
    expect(result).toBe(2);
  });

  it('should return 0 for empty array', () => {
    const result = countCriticalContacts([]);
    
    expect(result).toBe(0);
  });

  it('should return 0 when all contacts are healthy', () => {
    const healthyContacts = mockContacts.map(c => ({ ...c, healthScore: 80 }));
    const result = countCriticalContacts(healthyContacts);
    
    expect(result).toBe(0);
  });
});

// =============================================================================
// TESTS: calculateAverageHealth
// =============================================================================

describe('calculateAverageHealth', () => {
  it('should calculate average health score', () => {
    const result = calculateAverageHealth(mockContacts);
    
    // (85 + 30 + 55 + 35) / 4 = 51.25, rounded to 51
    expect(result).toBe(51);
  });

  it('should return 0 for empty array', () => {
    const result = calculateAverageHealth([]);
    
    expect(result).toBe(0);
  });

  it('should handle single contact', () => {
    const result = calculateAverageHealth([mockContact]);
    
    expect(result).toBe(75);
  });
});
