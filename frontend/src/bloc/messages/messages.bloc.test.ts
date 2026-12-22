import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useMessages } from './messages.bloc';
import { MessagesSDK } from '@/services/messagesSDK';
import type { DraftWithContext } from '@/types';

vi.mock('@/services/messagesSDK', () => ({ MessagesSDK: {
  getPendingDrafts: vi.fn(), approveDraft: vi.fn(), updateDraft: vi.fn(), rejectDraft: vi.fn(),
} }));
vi.mock('@/hooks/useRealtime', () => ({ useRealtime: vi.fn() }));

const draft: DraftWithContext = {
  id: 'draft-1', contactId: 'contact-1', contactName: 'Alex', healthScore: 80,
  generatedContent: 'Original', editedContent: 'First edit', userEdited: true,
  status: 'APPROVED_WAITING', createdAt: '', updatedAt: '',
};

beforeEach(() => vi.resetAllMocks());

it('updates the displayed edited text and returns an approved draft to review', async () => {
  vi.mocked(MessagesSDK.getPendingDrafts).mockResolvedValue({ success: true, data: [draft], error: null });
  vi.mocked(MessagesSDK.updateDraft).mockResolvedValue({ success: true, data: undefined, error: null });
  const { result } = renderHook(() => useMessages());
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  await act(async () => { await result.current.updateDraft(draft.id, ' Second edit '); });
  expect(result.current.drafts[0]).toMatchObject({
    generatedContent: 'Second edit', editedContent: 'Second edit', status: 'WAITING_FOR_REVIEW',
  });
});

it.each(['approveDraft', 'updateDraft', 'rejectDraft'] as const)(
  'reloads the queue when %s fails, so it shows the real state', async action => {
    // The first load shows the draft; by the time the action runs it is gone.
    vi.mocked(MessagesSDK.getPendingDrafts)
      .mockResolvedValueOnce({ success: true, data: [draft], error: null })
      .mockResolvedValue({ success: true, data: [], error: null });
    vi.mocked(MessagesSDK[action]).mockResolvedValue({ success: false, data: null, error: new Error('No longer available') });
    const { result } = renderHook(() => useMessages());
    await waitFor(() => expect(result.current.drafts).toHaveLength(1));
    await act(async () => {
      await expect(result.current[action](draft.id, 'New text')).rejects.toThrow('No longer available');
    });
    await waitFor(() => expect(result.current.drafts).toHaveLength(0));
  });
