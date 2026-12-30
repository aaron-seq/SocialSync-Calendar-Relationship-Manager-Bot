import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { subDays } from 'date-fns';
import { useContacts } from '@/bloc/contacts/contacts.bloc';
import { ContactsSDK } from '@/services/contactsSDK';
import type { Contact } from '@/types';

vi.mock('@/services/contactsSDK', () => ({ ContactsSDK: { getContacts: vi.fn(), updateContact: vi.fn(), deleteContact: vi.fn() } }));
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

it('discards out-of-order contact fetches so older responses never overwrite newer ones', async () => {
  let resolveFirst!: (v: Awaited<ReturnType<typeof ContactsSDK.getContacts>>) => void;
  let resolveSecond!: (v: Awaited<ReturnType<typeof ContactsSDK.getContacts>>) => void;
  vi.mocked(ContactsSDK.getContacts)
    .mockReturnValueOnce(new Promise(resolve => { resolveFirst = resolve; }))
    .mockReturnValueOnce(new Promise(resolve => { resolveSecond = resolve; }));

  const { result } = renderHook(() => useContacts());
  act(() => { void result.current.refetch(); });

  await act(async () => {
    resolveSecond({ success: true, data: [person('Newer', 1)], error: null });
  });
  expect(result.current.contacts.map(c => c.fullName)).toEqual(['Newer']);
  expect(result.current.error).toBeNull();

  await act(async () => {
    resolveFirst({ success: false, data: null, error: new Error('stale failure') });
  });
  expect(result.current.contacts.map(c => c.fullName)).toEqual(['Newer']);
  expect(result.current.error).toBeNull();
});

it('passes the loaded updatedAt to updateContact and keeps the returned version for the next edit', async () => {
  const initial = { ...person('Ann', 1), updatedAt: '2026-12-01T09:00:00.000001+00:00' };
  const saved = { ...initial, nickname: 'Annie', updatedAt: '2026-12-01T09:01:00.000002+00:00' };
  vi.mocked(ContactsSDK.getContacts).mockResolvedValueOnce({ success: true, data: [initial], error: null });
  vi.mocked(ContactsSDK.getContacts).mockReturnValue(new Promise(() => {}));
  vi.mocked(ContactsSDK.updateContact)
    .mockResolvedValueOnce({ success: true, data: saved, error: null })
    .mockResolvedValueOnce({ success: true, data: { ...saved, nickname: 'A' }, error: null });

  const { result } = renderHook(() => useContacts());
  await waitFor(() => expect(result.current.contacts).toHaveLength(1));

  await act(async () => { await result.current.updateContact('Ann', { nickname: 'Annie' }); });
  expect(ContactsSDK.updateContact).toHaveBeenNthCalledWith(1, 'Ann', { nickname: 'Annie' }, initial.updatedAt);

  await act(async () => { await result.current.updateContact('Ann', { nickname: 'A' }); });
  expect(ContactsSDK.updateContact).toHaveBeenNthCalledWith(2, 'Ann', { nickname: 'A' }, saved.updatedAt);
});

it('refreshes contacts when updateContact fails with a conflict', async () => {
  const initial = { ...person('Ann', 1), updatedAt: '2026-12-01T09:00:00.000001+00:00' };
  vi.mocked(ContactsSDK.getContacts).mockResolvedValue({ success: true, data: [initial], error: null });
  vi.mocked(ContactsSDK.updateContact).mockResolvedValue({
    success: false, data: null, error: new Error('This contact changed elsewhere. Refresh the list.'),
  });

  const { result } = renderHook(() => useContacts());
  await waitFor(() => expect(result.current.contacts).toHaveLength(1));
  await act(async () => {
    await expect(result.current.updateContact('Ann', { nickname: 'Annie' })).rejects.toThrow(/changed elsewhere/);
  });
  expect(ContactsSDK.getContacts).toHaveBeenCalledTimes(2);
});
