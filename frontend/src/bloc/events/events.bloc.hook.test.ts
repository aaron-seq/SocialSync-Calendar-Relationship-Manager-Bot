import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventsSDK } from '@/services/eventsSDK';
import { useEvents } from './events.bloc';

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
