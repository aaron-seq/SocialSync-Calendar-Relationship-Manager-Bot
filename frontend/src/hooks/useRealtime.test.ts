import { renderHook } from '@testing-library/react';
import { RealtimeChannel, RealtimeClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '@/lib/logger';
import { useRealtime } from './useRealtime';

// The real client, over a socket that never opens.
let client: RealtimeClient;

vi.mock('@/services/supabase.service', () => ({
  isSupabaseConfigured: () => true,
  getSupabaseClient: () => client,
}));

beforeEach(() => {
  client = new RealtimeClient('ws://realtime.test', {
    params: { apikey: 'test' },
    transport: class { close() {} } as any,
  });
});

afterEach(() => vi.restoreAllMocks());

describe('useRealtime', () => {
  it('subscribes once per mount, whatever inline callbacks are passed', () => {
    const channel = vi.spyOn(client, 'channel');
    const removeChannel = vi.spyOn(client, 'removeChannel');
    const { rerender, unmount } = renderHook(() => useRealtime({ table: 'events', onInsert: () => {} }));
    rerender();
    rerender();
    rerender();
    expect(channel).toHaveBeenCalledTimes(1);
    expect(removeChannel).not.toHaveBeenCalled();
    unmount();
    expect(removeChannel).toHaveBeenCalledTimes(1);
  });

  it('calls the newest callback for each event type', () => {
    const on = vi.spyOn(RealtimeChannel.prototype, 'on');
    const first = vi.fn();
    const newest = { onInsert: vi.fn(), onUpdate: vi.fn(), onDelete: vi.fn() };
    const { rerender } = renderHook((callbacks) => useRealtime({ table: 'events', ...callbacks }), {
      initialProps: { onInsert: first, onUpdate: first, onDelete: first },
    });
    const emit = on.mock.calls[0][2] as (payload: any) => void;
    rerender(newest);

    emit({ eventType: 'INSERT', new: { id: 'a' } });
    emit({ eventType: 'UPDATE', new: { id: 'b' } });
    emit({ eventType: 'DELETE', old: { id: 'c' } });

    expect(first).not.toHaveBeenCalled();
    expect(newest.onInsert).toHaveBeenCalledExactlyOnceWith({ id: 'a' });
    expect(newest.onUpdate).toHaveBeenCalledExactlyOnceWith({ id: 'b' });
    expect(newest.onDelete).toHaveBeenCalledExactlyOnceWith({ id: 'c' });
  });

  it('leaves the other hook on the same table subscribed when one unmounts', () => {
    const first = renderHook(() => useRealtime({ table: 'events' }));
    renderHook(() => useRealtime({ table: 'events' }));
    expect(client.getChannels()).toHaveLength(2);
    const second = client.getChannels()[1];

    first.unmount();

    expect(client.getChannels()).toEqual([second]);
    expect(second.state).toBe('joining'); // The test socket never opens, so it cannot reach 'joined'.
  });

  it('warns with only the table and status when the subscription fails', () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    const subscribe = vi.spyOn(RealtimeChannel.prototype, 'subscribe');
    renderHook(() => useRealtime({ table: 'events' }));
    const report = subscribe.mock.calls[0][0] as (status: string, error?: Error) => void;

    report('SUBSCRIBED');
    report('CLOSED');
    expect(warn).not.toHaveBeenCalled();

    report('CHANNEL_ERROR', new Error('private detail'));
    report('TIMED_OUT');
    expect(warn.mock.calls).toEqual([
      ['Realtime subscription failed', { table: 'events', status: 'CHANNEL_ERROR' }],
      ['Realtime subscription failed', { table: 'events', status: 'TIMED_OUT' }],
    ]);
  });

  it('skips subscribing when enabled is false and toggles cleanly', () => {
    const channel = vi.spyOn(client, 'channel');
    const removeChannel = vi.spyOn(client, 'removeChannel');
    const { rerender } = renderHook(({ enabled }) => useRealtime({ table: 'contacts', enabled, filter: 'user_id=eq.u1' }), {
      initialProps: { enabled: false },
    });
    expect(channel).not.toHaveBeenCalled();

    rerender({ enabled: true });
    expect(channel).toHaveBeenCalledTimes(1);

    rerender({ enabled: false });
    expect(removeChannel).toHaveBeenCalledTimes(1);
  });

  it('forwards the filter option to postgres_changes', () => {
    const on = vi.spyOn(RealtimeChannel.prototype, 'on');
    renderHook(() => useRealtime({ table: 'contacts', filter: 'user_id=eq.u1' }));
    expect(on).toHaveBeenCalledWith(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'contacts', filter: 'user_id=eq.u1' },
      expect.any(Function),
    );
  });
});
