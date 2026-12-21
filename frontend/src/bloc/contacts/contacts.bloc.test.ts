import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { subDays } from 'date-fns';
import { useContacts } from '@/bloc/contacts/contacts.bloc';
import { ContactsSDK } from '@/services/contactsSDK';
import type { Contact } from '@/types';

vi.mock('@/services/contactsSDK', () => ({ ContactsSDK: { getContacts: vi.fn() } }));
vi.mock('@/hooks/useRealtime', () => ({ useRealtime: vi.fn() }));

const person = (fullName: string, daysAgo: number | null): Contact => ({
  id: fullName, userId: 'u1', fullName, relationType: 'FRIEND', intimacyLevel: 5,
  defaultChannel: 'SMS', defaultAutoPolicy: 'ALWAYS_REVIEW', healthScore: 50, ghostingRiskScore: 0,
  lastInteractionDate: daysAgo === null ? undefined : subDays(new Date(), daysAgo).toISOString(),
  createdAt: '', updatedAt: '',
});

beforeEach(() => vi.clearAllMocks());

it('sorts contacts by urgency in the bloc, not by the stored health score (B9)', async () => {
  // As returned by the SDK: alphabetical.
  vi.mocked(ContactsSDK.getContacts).mockResolvedValue({
    success: true,
    data: [person('Ann', null), person('Ben', 1), person('Cat', 60), person('Dan', 31)],
    error: null,
  });
  const { result } = renderHook(() => useContacts());
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  expect(result.current.contacts.map(c => c.fullName)).toEqual(['Cat', 'Dan', 'Ben', 'Ann']);
});

it('reports a load failure', async () => {
  vi.mocked(ContactsSDK.getContacts).mockResolvedValue({ success: false, data: null, error: new Error('down') });
  const { result } = renderHook(() => useContacts());
  await waitFor(() => expect(result.current.error).toBe('down'));
  expect(result.current.contacts).toEqual([]);
});
