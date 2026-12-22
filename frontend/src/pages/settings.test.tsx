import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Settings } from './settings';
import settingsSource from './settings.tsx?raw';
import { useAccount } from '@/bloc/account/account.bloc';
import { useContacts } from '@/bloc/contacts/contacts.bloc';
import { useMessages } from '@/bloc/messages/messages.bloc';

vi.mock('@/bloc/account/account.bloc', () => ({ useAccount: vi.fn() }));
vi.mock('@/bloc/contacts/contacts.bloc', async importOriginal => ({
  ...await importOriginal<typeof import('@/bloc/contacts/contacts.bloc')>(),
  useContacts: vi.fn(),
}));
vi.mock('@/bloc/messages/messages.bloc', async importOriginal => ({
  ...await importOriginal<typeof import('@/bloc/messages/messages.bloc')>(),
  useMessages: vi.fn(),
}));

const exportData = vi.fn();
const deleteData = vi.fn();
const account = {
  userId: 'user-1', llmConfigured: false, isExporting: false, isDeleting: false, exportData, deleteData,
};

describe('Settings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAccount).mockReturnValue(account);
    vi.mocked(useContacts).mockReturnValue({ contacts: [] } as unknown as ReturnType<typeof useContacts>);
    vi.mocked(useMessages).mockReturnValue({ drafts: [] } as unknown as ReturnType<typeof useMessages>);
  });

  it('explains what the export contains and why anonymous users need it', () => {
    render(<Settings />);
    expect(screen.getByText(/downloads everything stored for this browser's account/i)).toBeInTheDocument();
    expect(screen.getByText(/can't be recovered if browser data is cleared/i)).toBeInTheDocument();
  });

  it('starts the export when the button is pressed', async () => {
    exportData.mockResolvedValue(undefined);
    render(<Settings />);
    fireEvent.click(screen.getByRole('button', { name: /export my data/i }));
    expect(exportData).toHaveBeenCalledOnce();
    expect(await screen.findByText('Export downloaded')).toBeInTheDocument();
  });

  it('shows an error toast when the export fails', async () => {
    exportData.mockRejectedValue(new Error('Could not read events'));
    render(<Settings />);
    fireEvent.click(screen.getByRole('button', { name: /export my data/i }));
    expect(await screen.findByText(/Could not read events/)).toBeInTheDocument();
    expect(screen.queryByText('Export downloaded')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: /export my data/i })).toBeEnabled());
  });

  it('disables the button while an export is running', () => {
    vi.mocked(useAccount).mockReturnValue({ ...account, isExporting: true });
    render(<Settings />);
    expect(screen.getByRole('button', { name: /export/i })).toBeDisabled();
  });

  it('shows the user id and LLM status from the account bloc', () => {
    vi.mocked(useAccount).mockReturnValue({ ...account, userId: 'user-42', llmConfigured: true });
    render(<Settings />);
    expect(screen.getByText('User ID: user-42')).toBeInTheDocument();
    expect(screen.getByText('llama-3.3-70b-versatile')).toBeInTheDocument();
  });

  it('shows that loading failed instead of zeros, and retries', () => {
    const refetchContacts = vi.fn();
    const refetchDrafts = vi.fn();
    vi.mocked(useContacts).mockReturnValue({
      contacts: [], isLoading: false, error: 'offline', refetch: refetchContacts,
    } as unknown as ReturnType<typeof useContacts>);
    vi.mocked(useMessages).mockReturnValue({
      drafts: [], isLoading: false, error: 'offline', refetch: refetchDrafts,
    } as unknown as ReturnType<typeof useMessages>);
    render(<Settings />);

    expect(screen.queryByText('0')).not.toBeInTheDocument();
    expect(screen.getByText(/could not load your contacts and drafts/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^retry$/i }));
    expect(refetchContacts).toHaveBeenCalledOnce();
    expect(refetchDrafts).toHaveBeenCalledOnce();
  });

  it('still shows the numbers that did load', () => {
    vi.mocked(useContacts).mockReturnValue({
      contacts: [], isLoading: false, error: 'offline', refetch: vi.fn(),
    } as unknown as ReturnType<typeof useContacts>);
    render(<Settings />);
    expect(screen.getAllByText('0')).toHaveLength(1);
    expect(screen.getByText(/could not load your contacts\./i)).toBeInTheDocument();
  });

  it('shows no zeros while the first load is running', () => {
    vi.mocked(useContacts).mockReturnValue({ contacts: [], isLoading: true } as unknown as ReturnType<typeof useContacts>);
    vi.mocked(useMessages).mockReturnValue({ drafts: [], isLoading: true } as unknown as ReturnType<typeof useMessages>);
    render(<Settings />);
    expect(screen.queryByText('0')).not.toBeInTheDocument();
  });

  describe('delete all my data', () => {
    const button = () => screen.getByRole('button', { name: /delete all my data|deleting/i });
    const type = (value: string) =>
      fireEvent.change(screen.getByLabelText(/to confirm/i), { target: { value } });

    it('explains what goes, what stays, and that it is final', () => {
      render(<Settings />);
      expect(screen.getByText(/cannot be undone/i)).toBeInTheDocument();
      expect(screen.getByText(/export your data first/i)).toBeInTheDocument();
      expect(screen.getByText(/empty anonymous sign-in record/i)).toBeInTheDocument();
    });

    it('stays disabled until the exact phrase is typed', () => {
      render(<Settings />);
      for (const value of ['', 'delete', 'Delete all my data', 'delete all my data ']) {
        type(value);
        expect(button()).toBeDisabled();
        fireEvent.submit(button().closest('form')!);
      }
      expect(deleteData).not.toHaveBeenCalled();
      type('delete all my data');
      expect(button()).toBeEnabled();
    });

    it('deletes once the phrase is typed', async () => {
      deleteData.mockResolvedValue(undefined);
      render(<Settings />);
      type('delete all my data');
      await act(async () => { fireEvent.click(button()); });
      expect(deleteData).toHaveBeenCalledOnce();
    });

    it('keeps the failure on screen and allows another try', async () => {
      deleteData.mockRejectedValue(new Error('Nothing was deleted: timeout'));
      render(<Settings />);
      type('delete all my data');
      await act(async () => { fireEvent.click(button()); });
      expect(screen.getByRole('alert')).toHaveTextContent('Nothing was deleted: timeout');
      expect(button()).toBeEnabled();
    });

    it('is busy while deleting, and exporting waits', () => {
      vi.mocked(useAccount).mockReturnValue({ ...account, isDeleting: true });
      render(<Settings />);
      type('delete all my data');
      expect(button()).toBeDisabled();
      expect(button()).toHaveTextContent(/deleting/i);
      expect(screen.getByRole('button', { name: /export my data/i })).toBeDisabled();
    });

    it('waits for a running export', () => {
      vi.mocked(useAccount).mockReturnValue({ ...account, isExporting: true });
      render(<Settings />);
      type('delete all my data');
      expect(button()).toBeDisabled();
    });
  });

  it('does not import from services', () => {
    expect(settingsSource).not.toMatch(/from\s+['"][^'"]*services\//);
  });
});
