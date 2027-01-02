import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useMessages } from './messages.bloc';
import { MessagesSDK } from '@/services/messagesSDK';
import type { DraftWithContext } from '@/types';

vi.mock('@/services/messagesSDK', () => ({ MessagesSDK: {
  getPendingDrafts: vi.fn(), approveDraft: vi.fn(), updateDraft: vi.fn(), rejectDraft: vi.fn(),
  markSent: vi.fn(), undoMarkSent: vi.fn(), generateDraft: vi.fn(),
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
  vi.mocked(MessagesSDK.updateDraft).mockResolvedValue({ success: true, data: { updatedAt }, error: null });
  vi.mocked(MessagesSDK.approveDraft).mockResolvedValue({ success: true, data: undefined, error: null });
  const { result } = renderHook(() => useMessages());
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  await act(async () => { await result.current.updateDraft(draft.id, ' Second edit '); });
  expect(result.current.drafts[0]).toMatchObject({
    generatedContent: 'Second edit', editedContent: 'Second edit', status: 'WAITING_FOR_REVIEW',
  });
  // The edited draft can be approved: the bloc holds the version its own edit made.
  await act(async () => { await result.current.approveDraft(result.current.drafts[0]); });
  expect(MessagesSDK.approveDraft).toHaveBeenCalledWith(draft.id, updatedAt);
  expect(result.current.drafts[0].status).toBe('APPROVED_WAITING');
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

it('keeps isGenerating true during background refetch and deduplicates a generated draft', async () => {
  const newDraft: DraftWithContext = { ...draft, id: 'draft-2', status: 'WAITING_FOR_REVIEW' };
  let finishGenerate!: (v: { success: true; data: DraftWithContext; error: null }) => void;
  vi.mocked(MessagesSDK.getPendingDrafts)
    .mockResolvedValueOnce({ success: true, data: [draft], error: null })
    .mockResolvedValueOnce({ success: true, data: [newDraft, draft], error: null });
  vi.mocked(MessagesSDK.generateDraft).mockImplementationOnce(
    () => new Promise(resolve => { finishGenerate = resolve; })
  );

  const { result } = renderHook(() => useMessages());
  await waitFor(() => expect(result.current.isLoading).toBe(false));

  act(() => { void result.current.generateDraft('contact-1'); });
  expect(result.current.isGenerating).toBe(true);

  await act(async () => { await result.current.refetch(); });
  expect(result.current.isGenerating).toBe(true);

  await act(async () => { finishGenerate({ success: true, data: newDraft, error: null }); });
  expect(result.current.isGenerating).toBe(false);
  expect(result.current.drafts.filter(d => d.id === 'draft-2')).toHaveLength(1);
});
