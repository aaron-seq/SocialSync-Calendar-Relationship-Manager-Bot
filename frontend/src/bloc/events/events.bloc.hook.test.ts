import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventsSDK } from '@/services/eventsSDK';
import { useEvents } from './events.bloc';
import type { EventWithContact } from '@/types';

vi.mock('@/services/eventsSDK', () => ({
  EventsSDK: { getEvents: vi.fn(), createEvent: vi.fn(), deleteEvent: vi.fn() },
}));
vi.mock('@/services/supabase.service', () => ({ isSupabaseConfigured: () => true }));
vi.mock('@/hooks/useRealtime', () => ({ useRealtime: vi.fn() }));

async function renderLoaded() {
  const hook = renderHook(() => useEvents());
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
  return hook;
}

describe('useEvents() when a refetch fails', () => {
  const birthday = { id: 'e1_2026', seriesId: 'e1' } as EventWithContact;

  it('keeps the list, and keeps the error until a refetch succeeds', async () => {
    vi.mocked(EventsSDK.getEvents).mockResolvedValue({ success: true, data: [birthday], error: null });
    const { result } = await renderLoaded();

    vi.mocked(EventsSDK.getEvents).mockResolvedValue({ success: false, data: null, error: new Error('offline') });
    await act(async () => { await result.current.refetch(); });
    expect(result.current).toMatchObject({ events: [birthday], error: 'offline', isLoading: false });

    // While a retry is in flight the last known state still stands.
    let finish: () => void = () => {};
    vi.mocked(EventsSDK.getEvents).mockReturnValue(new Promise(resolve => {
      finish = () => resolve({ success: true, data: [], error: null });
    }));
    act(() => { void result.current.refetch(); });
    expect(result.current).toMatchObject({ events: [birthday], error: 'offline', isLoading: false });

    await act(async () => { finish(); });
    expect(result.current).toMatchObject({ events: [], error: null, isLoading: false });
  });

  it('discards out-of-order event fetches so older responses never overwrite newer ones', async () => {
    let resolveFirst!: (v: Awaited<ReturnType<typeof EventsSDK.getEvents>>) => void;
    let resolveSecond!: (v: Awaited<ReturnType<typeof EventsSDK.getEvents>>) => void;
    vi.mocked(EventsSDK.getEvents)
      .mockReturnValueOnce(new Promise(resolve => { resolveFirst = resolve; }))
      .mockReturnValueOnce(new Promise(resolve => { resolveSecond = resolve; }));

    const { result } = renderHook(() => useEvents());
    act(() => { void result.current.refetch(); });

    await act(async () => {
      resolveSecond({ success: true, data: [birthday], error: null });
    });
    expect(result.current.events).toEqual([birthday]);
    expect(result.current.error).toBeNull();

    await act(async () => {
      resolveFirst({ success: false, data: null, error: new Error('stale failure') });
    });
    expect(result.current.events).toEqual([birthday]);
    expect(result.current.error).toBeNull();
  });

  it('reloads a failed events hook when another copy loads (useReloadTogether)', async () => {
    vi.mocked(EventsSDK.getEvents)
      .mockResolvedValueOnce({ success: false, data: null, error: new Error('offline') })
      .mockResolvedValue({ success: true, data: [birthday], error: null });

    const first = renderHook(() => useEvents());
    await waitFor(() => expect(first.result.current.error).toBe('offline'));

    const second = renderHook(() => useEvents());
    await waitFor(() => expect(second.result.current.events).toEqual([birthday]));
    await waitFor(() => expect(first.result.current.error).toBeNull());
    expect(first.result.current.events).toEqual([birthday]);
  });
});

describe('useEvents().deleteEvent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(EventsSDK.getEvents).mockResolvedValue({ success: true, data: [], error: null });
  });

  it('deletes through the SDK by the id it is given and refetches', async () => {
    vi.mocked(EventsSDK.deleteEvent).mockResolvedValue({ success: true, data: undefined, error: null });
    const { result } = await renderLoaded();
    expect(EventsSDK.getEvents).toHaveBeenCalledTimes(1);

    let outcome: unknown;
    await act(async () => { outcome = await result.current.deleteEvent('base-uuid'); });

    expect(EventsSDK.deleteEvent).toHaveBeenCalledWith('base-uuid');
    expect(outcome).toBe(true);
    expect(EventsSDK.getEvents).toHaveBeenCalledTimes(2);
  });

  it('drops every occurrence of the deleted event even when the refresh after it fails', async () => {
    const other = { id: 'e2', seriesId: 'e2' } as EventWithContact;
    vi.mocked(EventsSDK.getEvents).mockResolvedValueOnce({
      success: true, error: null,
      data: [{ id: 'e1_2026', seriesId: 'e1' }, { id: 'e1_2027', seriesId: 'e1' }, other] as EventWithContact[],
    });
    vi.mocked(EventsSDK.getEvents).mockResolvedValue({ success: false, data: null, error: new Error('offline') });
    vi.mocked(EventsSDK.deleteEvent).mockResolvedValue({ success: true, data: undefined, error: null });
    const { result } = await renderLoaded();

    await act(async () => { await result.current.deleteEvent('e1'); });
    expect(result.current.events).toEqual([other]);
  });

  it('rejects with the SDK error when the delete fails, and still refetches', async () => {
    const failure = new Error('Event not found or already deleted. Refresh the calendar.');
    vi.mocked(EventsSDK.deleteEvent).mockResolvedValue({ success: false, data: null, error: failure });
    const { result } = await renderLoaded();

    await act(async () => {
      await expect(result.current.deleteEvent('base-uuid')).rejects.toBe(failure);
    });
    expect(EventsSDK.getEvents).toHaveBeenCalledTimes(2);
  });
});
