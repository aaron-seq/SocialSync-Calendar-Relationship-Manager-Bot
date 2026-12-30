import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useMessages } from './messages.bloc';
import { MessagesSDK } from '@/services/messagesSDK';
import type { DraftWithContext } from '@/types';

vi.mock('@/services/messagesSDK', () => ({ MessagesSDK: {
  getPendingDrafts: vi.fn(), approveDraft: vi.fn(), updateDraft: vi.fn(), rejectDraft: vi.fn(),
  markSent: vi.fn(), undoMarkSent: vi.fn(),
} }));
vi.mock('@/hooks/useRealtime', () => ({ useRealtime: vi.fn() }));

const draft: DraftWithContext = {
  id: 'draft-1', contactId: 'contact-1', contactName: 'Alex', healthScore: 80,
  generatedContent: 'Original', editedContent: 'First edit', userEdited: true,
  status: 'APPROVED_WAITING', createdAt: '', updatedAt: '2026-12-01T09:30:00.123456+00:00',
};

beforeEach(() => vi.resetAllMocks());

it('updates the displayed edited text and returns an approved draft to review', async () => {
  vi.mocked(MessagesSDK.getPendingDrafts).mockResolvedValue({ success: true, data: [draft], error: null });
  const updatedAt = '2026-12-01T09:31:00.654321+00:00';
  const approvedAt = '2026-12-01T09:32:00.987654+00:00';
  vi.mocked(MessagesSDK.updateDraft).mockResolvedValue({ success: true, data: { updatedAt }, error: null });
  vi.mocked(MessagesSDK.approveDraft).mockResolvedValue({ success: true, data: { updatedAt: approvedAt }, error: null });
  vi.mocked(MessagesSDK.rejectDraft).mockResolvedValue({ success: true, data: undefined, error: null });
  const { result } = renderHook(() => useMessages());
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  await act(async () => { await result.current.updateDraft(draft.id, ' Second edit '); });
  expect(MessagesSDK.updateDraft).toHaveBeenCalledWith(draft.id, 'Second edit', draft.updatedAt);
  expect(result.current.drafts[0]).toMatchObject({
    generatedContent: 'Second edit', editedContent: 'Second edit', status: 'WAITING_FOR_REVIEW', updatedAt,
  });
  // The edited draft can be approved: the bloc holds the version its own edit made.
  await act(async () => { await result.current.approveDraft(result.current.drafts[0]); });
  expect(MessagesSDK.approveDraft).toHaveBeenCalledWith(draft.id, updatedAt);
  expect(result.current.drafts[0]).toMatchObject({ status: 'APPROVED_WAITING', updatedAt: approvedAt });
  // Immediate cancel after approve uses the fresh updatedAt returned by approveDraft.
  await act(async () => { await result.current.rejectDraft(draft.id); });
  expect(MessagesSDK.rejectDraft).toHaveBeenCalledWith(draft.id, approvedAt);
  expect(result.current.drafts).toEqual([]);
});

it('discards out-of-order draft fetches so older responses never overwrite newer ones', async () => {
  let resolveFirst!: (v: Awaited<ReturnType<typeof MessagesSDK.getPendingDrafts>>) => void;
  let resolveSecond!: (v: Awaited<ReturnType<typeof MessagesSDK.getPendingDrafts>>) => void;
  vi.mocked(MessagesSDK.getPendingDrafts)
    .mockReturnValueOnce(new Promise(resolve => { resolveFirst = resolve; }))
    .mockReturnValueOnce(new Promise(resolve => { resolveSecond = resolve; }));

  const { result } = renderHook(() => useMessages());
  act(() => { void result.current.refetch(); });

  await act(async () => {
    resolveSecond({ success: true, data: [draft], error: null });
  });
  expect(result.current.drafts).toEqual([draft]);
  expect(result.current.error).toBeNull();

  await act(async () => {
    resolveFirst({ success: false, data: null, error: new Error('stale failure') });
  });
  expect(result.current.drafts).toEqual([draft]);
  expect(result.current.error).toBeNull();
});

it('keeps the queue and the error while a failed background refetch is retried', async () => {
  vi.mocked(MessagesSDK.getPendingDrafts).mockResolvedValueOnce({ success: true, data: [draft], error: null });
  vi.mocked(MessagesSDK.getPendingDrafts).mockResolvedValueOnce({ success: false, data: null, error: new Error('offline') });
  const { result } = renderHook(() => useMessages());
  await waitFor(() => expect(result.current.drafts).toHaveLength(1));
  await act(async () => { await result.current.refetch(); });
  expect(result.current).toMatchObject({ drafts: [{ id: draft.id }], error: 'offline', isLoading: false });

  vi.mocked(MessagesSDK.getPendingDrafts).mockReturnValueOnce(new Promise(() => {}));
  act(() => { void result.current.refetch(); });
  expect(result.current.error).toBe('offline');
});

it('does not go back to loading when an empty queue is refreshed', async () => {
  vi.mocked(MessagesSDK.getPendingDrafts).mockResolvedValueOnce({ success: true, data: [], error: null });
  const { result } = renderHook(() => useMessages());
  expect(result.current.isLoading).toBe(true);
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  vi.mocked(MessagesSDK.getPendingDrafts).mockReturnValueOnce(new Promise(() => {}));
  act(() => { void result.current.refetch(); });
  expect(result.current.isLoading).toBe(false);
});

it('keeps the error, not a loading state, while a failed first load is retried', async () => {
  vi.mocked(MessagesSDK.getPendingDrafts).mockResolvedValueOnce({ success: false, data: null, error: new Error('offline') });
  const { result } = renderHook(() => useMessages());
  await waitFor(() => expect(result.current).toMatchObject({ error: 'offline', isLoading: false }));
  vi.mocked(MessagesSDK.getPendingDrafts).mockReturnValueOnce(new Promise(() => {}));
  act(() => { void result.current.refetch(); });
  expect(result.current).toMatchObject({ error: 'offline', isLoading: false });
});

type Bloc = ReturnType<typeof useMessages>;
it.each<[keyof typeof MessagesSDK & keyof Bloc, (bloc: Bloc) => Promise<unknown>]>([
  ['approveDraft', bloc => bloc.approveDraft(draft)],
  ['updateDraft', bloc => bloc.updateDraft(draft.id, 'New text')],
  ['rejectDraft', bloc => bloc.rejectDraft(draft.id)],
  ['markSent', bloc => bloc.markSent(draft.id)],
  ['undoMarkSent', bloc => bloc.undoMarkSent(draft.id)],
])(
  'reloads the queue when %s fails, so it shows the real state', async (action, run) => {
    // The first load shows the draft; by the time the action runs it is gone.
    vi.mocked(MessagesSDK.getPendingDrafts)
      .mockResolvedValueOnce({ success: true, data: [draft], error: null })
      .mockResolvedValue({ success: true, data: [], error: null });
    vi.mocked(MessagesSDK[action]).mockResolvedValue({ success: false, data: null, error: new Error('No longer available') });
    const { result } = renderHook(() => useMessages());
    await waitFor(() => expect(result.current.drafts).toHaveLength(1));
    await act(async () => {
      await expect(run(result.current)).rejects.toThrow('No longer available');
    });
    await waitFor(() => expect(result.current.drafts).toHaveLength(0));
  });

it('takes a draft marked as sent out of the queue, and puts it back on undo', async () => {
  vi.mocked(MessagesSDK.getPendingDrafts).mockResolvedValue({ success: true, data: [draft], error: null });
  vi.mocked(MessagesSDK.markSent).mockResolvedValue({ success: true, data: undefined, error: null });
  vi.mocked(MessagesSDK.undoMarkSent).mockResolvedValue({ success: true, data: undefined, error: null });
  const { result } = renderHook(() => useMessages());
  await waitFor(() => expect(result.current.drafts).toHaveLength(1));
  await act(async () => { await result.current.markSent(draft.id); });
  expect(MessagesSDK.markSent).toHaveBeenCalledWith(draft.id);
  expect(result.current.drafts).toHaveLength(0);
  await act(async () => { await result.current.undoMarkSent(draft.id); });
  expect(MessagesSDK.undoMarkSent).toHaveBeenCalledWith(draft.id);
  expect(result.current.drafts).toEqual([draft]);
});
