import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  defaultInteractionFor,
  platformForType,
  useInteractions,
} from '@/bloc/interactions/interactions.bloc';
import { InteractionsSDK } from '@/services/interactionsSDK';
import { interactionTypeLabel } from '@/utils/interaction-labels';
import type { Contact, InteractionLog } from '@/types';

vi.mock('@/services/interactionsSDK', async importOriginal => ({
  ...await importOriginal<typeof import('@/services/interactionsSDK')>(),
  InteractionsSDK: { list: vi.fn(), log: vi.fn(), remove: vi.fn() },
}));

const contact: Contact = {
  id: 'c1', userId: 'u1', fullName: 'Alex Kim', relationType: 'FRIEND', intimacyLevel: 5,
  defaultChannel: 'SMS', defaultAutoPolicy: 'ALWAYS_REVIEW', healthScore: 50, ghostingRiskScore: 0,
  createdAt: '', updatedAt: '',
};

const log = (over: Partial<InteractionLog> = {}): InteractionLog => ({
  id: 'log-1', contactId: 'c1', interactionType: 'MESSAGE_SENT', platform: 'SMS',
  interactionDate: '2026-06-15T12:00:00.000Z', createdAt: '2026-06-15T12:00:00.000Z', ...over,
});

const removed = (id: string, over: { contactId?: string; interactionDate?: string } = {}) => ({
  success: true as const,
  data: { contactId: 'c1', interactionDate: DATES[id] ?? '2026-06-15T12:00:00+00:00', ...over },
  error: null,
});

const DATES: Record<string, string> = {
  a: '2026-12-20T10:00:00+00:00',
  b: '2026-12-20T10:00:05+00:00',
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(InteractionsSDK.list).mockResolvedValue({ success: true, data: [log()], error: null });
  vi.mocked(InteractionsSDK.log).mockResolvedValue({ success: true, data: log({ id: 'log-2' }), error: null });
  vi.mocked(InteractionsSDK.remove).mockImplementation(async id => removed(id));
});

describe('defaults', () => {
  it('maps every messaging channel to MESSAGE_SENT on that channel', () => {
    for (const channel of ['WHATSAPP', 'INSTAGRAM', 'EMAIL', 'SMS'] as const) {
      expect(defaultInteractionFor({ defaultChannel: channel })).toEqual({ interactionType: 'MESSAGE_SENT', platform: channel });
    }
  });

  it('falls back to a message with no platform for an unknown channel', () => {
    expect(defaultInteractionFor({ defaultChannel: undefined as never })).toEqual({ interactionType: 'MESSAGE_SENT' });
  });

  it('picks a platform that fits the chosen type', () => {
    expect(platformForType('MESSAGE_RECEIVED', contact)).toBe('SMS');
    expect(platformForType('CALL', contact)).toBe('PHONE');
    expect(platformForType('VIDEO_CALL', contact)).toBe('VIDEO');
    expect(platformForType('MEETING', contact)).toBe('IN_PERSON');
    expect(platformForType('NOTE', contact)).toBeUndefined();
  });

  it('labels types for people', () => {
    expect(interactionTypeLabel('MEETING')).toBe('Met up');
    expect(interactionTypeLabel('NOTE')).toBe('Note');
  });
});

describe('useInteractions', () => {
  it('loads the timeline for the selected contact', async () => {
    const { result } = renderHook(() => useInteractions('c1'));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(InteractionsSDK.list).toHaveBeenCalledWith('c1', 10);
    expect(result.current.logs).toEqual([log()]);
  });

  it('loads nothing without a contact', () => {
    const { result } = renderHook(() => useInteractions(null));
    expect(InteractionsSDK.list).not.toHaveBeenCalled();
    expect(result.current.logs).toEqual([]);
    expect(result.current.isLoading).toBe(false);
  });

  it('reports a load failure', async () => {
    vi.mocked(InteractionsSDK.list).mockResolvedValue({ success: false, data: null, error: new Error('offline') });
    const { result } = renderHook(() => useInteractions('c1'));
    await waitFor(() => expect(result.current.error).toBe('offline'));
    expect(result.current.logs).toEqual([]);
  });

  it("clears the previous contact's logs as soon as the selection changes", async () => {
    const { result, rerender } = renderHook(({ id }) => useInteractions(id), { initialProps: { id: 'c1' } });
    await waitFor(() => expect(result.current.logs).toEqual([log()]));

    let finish!: () => void;
    vi.mocked(InteractionsSDK.list).mockReturnValue(new Promise(resolve => {
      finish = () => resolve({ success: true, data: [log({ id: 'log-b', contactId: 'c2' })], error: null });
    }));
    rerender({ id: 'c2' });

    // Contact A's logs (with their delete buttons) must not show in B's panel.
    expect(result.current.logs).toEqual([]);
    expect(result.current.isLoading).toBe(true);

    await act(async () => { finish(); });
    expect(result.current.logs).toEqual([log({ id: 'log-b', contactId: 'c2' })]);
    expect(result.current.isLoading).toBe(false);
  });

  it("does not show the previous contact's load error after the selection changes", async () => {
    vi.mocked(InteractionsSDK.list).mockResolvedValueOnce({ success: false, data: null, error: new Error('offline') });
    const { result, rerender } = renderHook(({ id }) => useInteractions(id), { initialProps: { id: 'c1' } });
    await waitFor(() => expect(result.current.error).toBe('offline'));

    vi.mocked(InteractionsSDK.list).mockReturnValue(new Promise(() => {}));
    rerender({ id: 'c2' });
    expect(result.current.error).toBeNull();
  });

  it('quick-logs with the contact default, refreshes the timeline and tells the caller', async () => {
    const onChange = vi.fn();
    const { result } = renderHook(() => useInteractions('c1', { onChange }));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    let logged: InteractionLog | undefined;
    await act(async () => { logged = await result.current.quickLog(contact); });

    expect(logged?.id).toBe('log-2');
    expect(InteractionsSDK.log).toHaveBeenCalledWith({
      contactId: 'c1', interactionType: 'MESSAGE_SENT', platform: 'SMS', summary: undefined,
    });
    expect(InteractionsSDK.list).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenCalledOnce();
  });

  it('logs a chosen type with a note', async () => {
    const { result } = renderHook(() => useInteractions(null));
    await act(async () => { await result.current.quickLog(contact, { interactionType: 'CALL', summary: 'Long chat' }); });
    expect(InteractionsSDK.log).toHaveBeenCalledWith({
      contactId: 'c1', interactionType: 'CALL', platform: 'PHONE', summary: 'Long chat',
    });
    // No timeline open, so nothing to refresh.
    expect(InteractionsSDK.list).not.toHaveBeenCalled();
  });

  it('throws when logging fails and clears the busy flag', async () => {
    vi.mocked(InteractionsSDK.log).mockResolvedValue({ success: false, data: null, error: new Error('nope') });
    const onChange = vi.fn();
    const { result } = renderHook(() => useInteractions(null, { onChange }));
    await act(async () => {
      await expect(result.current.quickLog(contact)).rejects.toThrow('nope');
    });
    expect(result.current.isLogging('c1')).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('tracks in-flight logs per contact', async () => {
    const pending = new Map<string, (r: Awaited<ReturnType<typeof InteractionsSDK.log>>) => void>();
    vi.mocked(InteractionsSDK.log).mockImplementation(input => new Promise(resolve => pending.set(input.contactId, resolve)));
    const other: Contact = { ...contact, id: 'c2', fullName: 'Sam Lee' };
    const { result } = renderHook(() => useInteractions(null));

    let first!: Promise<unknown>;
    let second!: Promise<unknown>;
    act(() => { first = result.current.quickLog(contact); });
    act(() => { second = result.current.quickLog(other); });
    expect(result.current.isLogging('c1')).toBe(true);
    expect(result.current.isLogging('c2')).toBe(true);
    expect(result.current.isLogging('c3')).toBe(false);

    // B finishing does not re-enable A.
    await act(async () => {
      pending.get('c2')!({ success: true, data: log({ id: 'log-b', contactId: 'c2' }), error: null });
      await second;
    });
    expect(result.current.isLogging('c1')).toBe(true);
    expect(result.current.isLogging('c2')).toBe(false);

    await act(async () => {
      pending.get('c1')!({ success: false, data: null, error: new Error('nope') });
      await expect(first).rejects.toThrow('nope');
    });
    expect(result.current.isLogging('c1')).toBe(false);
  });

  it('keeps a contact busy until every log for it has finished', async () => {
    const resolvers: ((r: Awaited<ReturnType<typeof InteractionsSDK.log>>) => void)[] = [];
    vi.mocked(InteractionsSDK.log).mockImplementation(() => new Promise(resolve => resolvers.push(resolve)));
    const { result } = renderHook(() => useInteractions(null));

    let first!: Promise<unknown>;
    let second!: Promise<unknown>;
    act(() => { first = result.current.quickLog(contact); second = result.current.quickLog(contact); });
    expect(result.current.isLogging('c1')).toBe(true);

    await act(async () => {
      resolvers[0]({ success: true, data: log(), error: null });
      await first;
    });
    expect(result.current.isLogging('c1')).toBe(true);

    await act(async () => {
      resolvers[1]({ success: true, data: log({ id: 'log-3' }), error: null });
      await second;
    });
    expect(result.current.isLogging('c1')).toBe(false);
  });

  it('undoes a log, refreshes and tells the caller', async () => {
    const onChange = vi.fn();
    const { result } = renderHook(() => useInteractions('c1', { onChange }));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => { await result.current.undo('log-2'); });
    expect(InteractionsSDK.remove).toHaveBeenCalledWith('log-2');
    expect(InteractionsSDK.list).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenCalledOnce();
  });

  it('deleting a log from the timeline calls remove and refreshes', async () => {
    const { result } = renderHook(() => useInteractions('c1'));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => { await result.current.remove('log-2'); });
    expect(InteractionsSDK.remove).toHaveBeenCalledWith('log-2');
    expect(InteractionsSDK.list).toHaveBeenCalledTimes(2);
  });

  it('throws when removing fails', async () => {
    vi.mocked(InteractionsSDK.remove).mockResolvedValue({ success: false, data: null, error: new Error('gone') });
    const { result } = renderHook(() => useInteractions('c1'));
    await act(async () => {
      await expect(result.current.remove('log-1')).rejects.toThrow('gone');
    });
  });
});

describe('useInteractions: removing the same log twice', () => {
  it('joins a second click to the first instead of failing with "not found"', async () => {
    vi.mocked(InteractionsSDK.remove)
      .mockResolvedValueOnce(removed('log-1'))
      .mockResolvedValue({ success: false, data: null, error: new Error('Interaction not found') });
    const { result } = renderHook(() => useInteractions('c1'));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => { await Promise.all([result.current.remove('log-1'), result.current.undo('log-1')]); });
    // Also when the second click lands after the first has finished.
    await act(async () => { await result.current.undo('log-1'); });
    expect(InteractionsSDK.remove).toHaveBeenCalledOnce();
  });

  it('can be retried after a failure', async () => {
    vi.mocked(InteractionsSDK.remove).mockResolvedValueOnce({ success: false, data: null, error: new Error('offline') });
    const { result } = renderHook(() => useInteractions(null));
    await act(async () => { await expect(result.current.undo('a')).rejects.toThrow('offline'); });
    await act(async () => { await result.current.undo('a'); });
    expect(vi.mocked(InteractionsSDK.remove).mock.calls).toEqual([['a'], ['a']]);
  });
});
