import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReviewQueue } from './review-queue';
import { useDrafts } from '@/bloc/messages/messages.bloc';
import { logger } from '@/lib/logger';
import type { DraftWithContext } from '@/types';

vi.mock('@/bloc/messages/messages.bloc', async importOriginal => ({
  ...await importOriginal<typeof import('@/bloc/messages/messages.bloc')>(),
  useDrafts: vi.fn(),
}));

const draft: DraftWithContext = {
  id: 'draft-1', contactId: 'contact-1', contactName: 'Alex', healthScore: 80,
  generatedContent: 'Original message', status: 'WAITING_FOR_REVIEW',
  userEdited: false, createdAt: '', updatedAt: '',
};
const approveDraft = vi.fn();
const rejectDraft = vi.fn();
const updateDraft = vi.fn();
const markSent = vi.fn();
const undoMarkSent = vi.fn();
const refetch = vi.fn();

describe('ReviewQueue', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(useDrafts).mockReturnValue({
      drafts: [draft], isLoading: false, isGenerating: false, error: null,
      approveDraft, rejectDraft, updateDraft, markSent, undoMarkSent, refetch, generateDraft: vi.fn(),
    });
  });

  it('shows a load failure and offers retry instead of an empty queue', () => {
    vi.mocked(useDrafts).mockReturnValue({ ...useDrafts(), drafts: [], error: 'Database unavailable' });
    render(<ReviewQueue />);
    expect(screen.getByRole('alert')).toHaveTextContent('Database unavailable');
    expect(screen.queryByText('No drafts yet')).not.toBeInTheDocument();
    expect(screen.queryByText(/^0/)).not.toBeInTheDocument();
    expect(screen.getByText('– Pending')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it('does not say all caught up while the queue could not be refreshed', () => {
    vi.mocked(useDrafts).mockReturnValue({
      ...useDrafts(), drafts: [{ ...draft, status: 'APPROVED_WAITING' }], error: 'Database unavailable',
    });
    render(<ReviewQueue />);
    fireEvent.click(screen.getByRole('button', { name: 'Needs Review' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Database unavailable');
    expect(screen.queryByText('All caught up!')).not.toBeInTheDocument();
  });

  it('shows approval failure without a success message and unlocks the action', async () => {
    approveDraft.mockRejectedValue(new Error('Draft was already sent'));
    render(<ReviewQueue />);
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('Draft was already sent')).toBeInTheDocument();
    expect(screen.queryByText('Draft approved')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled();
  });

  it('shows cancellation failure', async () => {
    rejectDraft.mockRejectedValue(new Error('Cancellation failed'));
    render(<ReviewQueue />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel draft' }));
    expect(await screen.findByText('Cancellation failed')).toBeInTheDocument();
    expect(screen.queryByText('Draft cancelled')).not.toBeInTheDocument();
  });

  it('keeps unsaved text available after an edit fails', async () => {
    updateDraft.mockRejectedValue(new Error('Save failed'));
    render(<ReviewQueue />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Revised message' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/ }));
    expect(await screen.findByText('Save failed')).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveValue('Revised message');
    expect(screen.getByRole('button', { name: /Save Changes/ })).toBeEnabled();
  });

  describe('mark as sent', () => {
    beforeEach(() => {
      vi.mocked(useDrafts).mockReturnValue({ ...useDrafts(), drafts: [{ ...draft, status: 'APPROVED_WAITING' }] });
    });

    it('confirms what was recorded and offers Undo', async () => {
      render(<ReviewQueue />);
      fireEvent.click(screen.getByRole('button', { name: 'Mark as sent' }));
      expect(await screen.findByText('Marked as sent by you. Contact with Alex logged.')).toBeInTheDocument();
      expect(markSent).toHaveBeenCalledExactlyOnceWith('draft-1');
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      expect(await screen.findByText('No longer marked as sent. Contact log removed.')).toBeInTheDocument();
      expect(undoMarkSent).toHaveBeenCalledExactlyOnceWith('draft-1');
    });

    it('shows a failure without a success message or Undo, and unlocks the action', async () => {
      markSent.mockRejectedValue(new Error('Draft is unavailable or not approved. Refresh the queue.'));
      render(<ReviewQueue />);
      fireEvent.click(screen.getByRole('button', { name: 'Mark as sent' }));
      expect(await screen.findByText(/not approved/)).toBeInTheDocument();
      expect(screen.queryByText(/Marked as sent/)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Mark as sent' })).toBeEnabled();
    });

    it('sends one request while a mark is being saved', async () => {
      let finish!: () => void;
      markSent.mockImplementation(() => new Promise<void>(resolve => { finish = resolve; }));
      render(<ReviewQueue />);
      const button = screen.getByRole('button', { name: 'Mark as sent' });
      fireEvent.click(button);
      fireEvent.click(button);
      expect(markSent).toHaveBeenCalledTimes(1);
      expect(button).toBeDisabled();
      finish();
      await waitFor(() => expect(button).toBeEnabled());
    });

    it('undoes even while another change is being saved', async () => {
      render(<ReviewQueue />);
      fireEvent.click(screen.getByRole('button', { name: 'Mark as sent' }));
      const undo = await screen.findByRole('button', { name: 'Undo' });
      rejectDraft.mockImplementation(() => new Promise<void>(() => {}));
      fireEvent.click(screen.getByRole('button', { name: 'Cancel draft' }));
      fireEvent.click(undo);
      expect(undoMarkSent).toHaveBeenCalledOnce();
    });

    it('lets the user retry an undo that failed', async () => {
      undoMarkSent.mockRejectedValueOnce(new Error('Network down'));
      render(<ReviewQueue />);
      fireEvent.click(screen.getByRole('button', { name: 'Mark as sent' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
      expect(await screen.findByText('Could not undo: Network down')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(await screen.findByText('No longer marked as sent. Contact log removed.')).toBeInTheDocument();
    });
  });

  describe('copy draft', () => {
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

    const setClipboard = (value: Partial<Clipboard> | undefined) => {
      Object.defineProperty(navigator, 'clipboard', {
        value,
        configurable: true,
        writable: true,
      });
    };

    beforeEach(() => {
      vi.mocked(useDrafts).mockReturnValue({
        ...useDrafts(),
        drafts: [{ ...draft, status: 'APPROVED_WAITING' }],
      });
    });

    afterEach(() => {
      if (originalClipboard) {
        Object.defineProperty(navigator, 'clipboard', originalClipboard);
      } else {
        Reflect.deleteProperty(navigator, 'clipboard');
      }
      vi.restoreAllMocks();
    });

    it('copies the generated text when unedited and confirms with a toast', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      setClipboard({ writeText });
      render(<ReviewQueue />);
      fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
      expect(writeText).toHaveBeenCalledExactlyOnceWith('Original message');
      expect(await screen.findByText('Draft copied')).toBeInTheDocument();
    });

    it('copies the edited text instead of the generated text when edited', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      setClipboard({ writeText });
      vi.mocked(useDrafts).mockReturnValue({
        ...useDrafts(),
        drafts: [{ ...draft, status: 'APPROVED_WAITING', editedContent: 'Edited message', userEdited: true }],
      });
      render(<ReviewQueue />);
      fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
      expect(writeText).toHaveBeenCalledExactlyOnceWith('Edited message');
      expect(await screen.findByText('Draft copied')).toBeInTheDocument();
    });

    it('shows an error toast and logs when clipboard write is rejected', async () => {
      const writeText = vi.fn().mockRejectedValue(new Error('Permission denied'));
      const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {});
      setClipboard({ writeText });
      render(<ReviewQueue />);
      fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
      expect(await screen.findByText('Could not copy draft. Select the text and copy it manually.')).toBeInTheDocument();
      expect(screen.queryByText('Draft copied')).not.toBeInTheDocument();
      expect(warnSpy).toHaveBeenCalledWith('Failed to copy draft to clipboard', {
        draftId: 'draft-1',
        error: 'Permission denied',
      });
    });

    it('shows an error toast and logs when the Clipboard API is unavailable', async () => {
      const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {});
      setClipboard(undefined);
      render(<ReviewQueue />);
      fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
      expect(await screen.findByText('Could not copy draft. Select the text and copy it manually.')).toBeInTheDocument();
      expect(screen.queryByText('Draft copied')).not.toBeInTheDocument();
      expect(warnSpy).toHaveBeenCalledWith('Clipboard API unavailable when copying draft', {
        draftId: 'draft-1',
      });
    });
  });

  it('prevents duplicate approvals until the request finishes', async () => {
    let finish!: () => void;
    approveDraft.mockImplementation(() => new Promise<void>(resolve => { finish = resolve; }));
    render(<ReviewQueue />);
    const approve = screen.getByRole('button', { name: 'Approve' });
    fireEvent.click(approve);
    fireEvent.click(approve);
    expect(approveDraft).toHaveBeenCalledTimes(1);
    expect(approve).toBeDisabled();
    finish();
    await waitFor(() => expect(approve).toBeEnabled());
  });
});
