import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { subDays } from 'date-fns';
import { useContacts } from '@/bloc/contacts/contacts.bloc';
import { ContactsSDK } from '@/services/contactsSDK';
import type { Contact } from '@/types';

vi.mock('@/services/contactsSDK', () => ({ ContactsSDK: { getContacts: vi.fn(), deleteContact: vi.fn() } }));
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

it('refetches in the background without returning to the loading state', async () => {
  vi.mocked(ContactsSDK.getContacts).mockResolvedValue({ success: true, data: [person('Ann', 1)], error: null });
  const { result } = renderHook(() => useContacts());
  await waitFor(() => expect(result.current.isLoading).toBe(false));

  let finish!: () => void;
  vi.mocked(ContactsSDK.getContacts).mockReturnValue(new Promise(resolve => {
    finish = () => resolve({ success: true, data: [person('Ann', 0), person('Ben', 2)], error: null });
  }));
  act(() => { void result.current.refetch(); });
  expect(result.current.isLoading).toBe(false);
  expect(result.current.contacts).toHaveLength(1);
  await act(async () => { finish(); });
  expect(result.current.contacts).toHaveLength(2);
});

it('keeps the list and reports the error when a background refetch fails', async () => {
  vi.mocked(ContactsSDK.getContacts).mockResolvedValue({ success: true, data: [person('Ann', 1), person('Ben', 2)], error: null });
  const { result } = renderHook(() => useContacts());
  await waitFor(() => expect(result.current.contacts).toHaveLength(2));

  vi.mocked(ContactsSDK.getContacts).mockResolvedValue({ success: false, data: null, error: new Error('offline') });
  await act(async () => { await result.current.refetch(); });

  expect(result.current.contacts.map(c => c.fullName)).toEqual(['Ben', 'Ann']);
  expect(result.current.error).toBe('offline');
  expect(result.current.isLoading).toBe(false);

  // The next successful refetch clears the error.
  vi.mocked(ContactsSDK.getContacts).mockResolvedValue({ success: true, data: [person('Ann', 1)], error: null });
  await act(async () => { await result.current.refetch(); });
  expect(result.current.error).toBeNull();
  expect(result.current.contacts).toHaveLength(1);
});

// Pages replace themselves with a loading message, which would close an open form.
it('keeps the error, not a loading state, while a failed first load is retried', async () => {
  vi.mocked(ContactsSDK.getContacts).mockResolvedValueOnce({ success: false, data: null, error: new Error('offline') });
  const { result } = renderHook(() => useContacts());
  await waitFor(() => expect(result.current).toMatchObject({ error: 'offline', isLoading: false }));

  vi.mocked(ContactsSDK.getContacts).mockReturnValueOnce(new Promise(() => {}));
  act(() => { void result.current.refetch(); });
  expect(result.current).toMatchObject({ error: 'offline', isLoading: false });
});

it('drops a deleted contact from the list even when the refresh after it fails', async () => {
  vi.mocked(ContactsSDK.getContacts).mockResolvedValueOnce({ success: true, data: [person('Ann', 1), person('Ben', 2)], error: null });
  vi.mocked(ContactsSDK.getContacts).mockResolvedValue({ success: false, data: null, error: new Error('offline') });
  vi.mocked(ContactsSDK.deleteContact).mockResolvedValue({ success: true, data: undefined, error: null });
  const { result } = renderHook(() => useContacts());
  await waitFor(() => expect(result.current.contacts).toHaveLength(2));

  await act(async () => { await result.current.deleteContact('Ben'); });
  expect(result.current.contacts.map(c => c.fullName)).toEqual(['Ann']);
});

it('keeps the contact and rejects when the delete fails', async () => {
  vi.mocked(ContactsSDK.getContacts).mockResolvedValue({ success: true, data: [person('Ann', 1)], error: null });
  vi.mocked(ContactsSDK.deleteContact).mockResolvedValue({ success: false, data: null, error: new Error('denied') });
  const { result } = renderHook(() => useContacts());
  await waitFor(() => expect(result.current.contacts).toHaveLength(1));
  await act(async () => { await expect(result.current.deleteContact('Ann')).rejects.toThrow('denied'); });
  expect(result.current.contacts).toHaveLength(1);
});
