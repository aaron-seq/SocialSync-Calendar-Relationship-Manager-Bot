import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { subDays } from 'date-fns';
import { Contacts } from '@/pages/contacts';
import { useContacts } from '@/bloc/contacts/contacts.bloc';
import { InteractionNotSyncedError, useInteractions } from '@/bloc/interactions/interactions.bloc';
import type { Contact, InteractionLog } from '@/types';

vi.mock('@/bloc/contacts/contacts.bloc', async importOriginal => ({
  ...await importOriginal<typeof import('@/bloc/contacts/contacts.bloc')>(),
  useContacts: vi.fn(),
}));
vi.mock('@/bloc/interactions/interactions.bloc', async importOriginal => ({
  ...await importOriginal<typeof import('@/bloc/interactions/interactions.bloc')>(),
  useInteractions: vi.fn(),
}));
vi.mock('@/bloc/messages/messages.bloc', () => ({
  useDrafts: () => ({ generateDraft, isGenerating: false }),
}));

const base: Contact = {
  id: 'c1', userId: 'u1', fullName: 'Alex Kim', relationType: 'FRIEND', intimacyLevel: 5,
  defaultChannel: 'SMS', defaultAutoPolicy: 'ALWAYS_REVIEW', healthScore: 50, ghostingRiskScore: 0,
  createdAt: '', updatedAt: '',
};
const second: Contact = { ...base, id: 'c2', fullName: 'Sam Lee', email: 'sam@example.com', relationType: 'WORK' };

// Local time (no Z) so the formatted date is the same in every time zone.
const timeline: InteractionLog[] = [
  { id: 'l1', contactId: 'c1', interactionType: 'CALL', platform: 'PHONE',
    interactionDate: '2026-06-15T12:00:00', createdAt: '' },
];

const generateDraft = vi.fn();
const deleteContact = vi.fn();
const quickLog = vi.fn();
const undo = vi.fn();
const remove = vi.fn();
const refetch = vi.fn();

function renderPage(path = '/contacts') {
  return render(<MemoryRouter initialEntries={[path]}><Contacts /></MemoryRouter>);
}

beforeEach(() => {
  vi.clearAllMocks();
  quickLog.mockResolvedValue({ ...timeline[0], id: 'l2' });
  undo.mockResolvedValue(undefined);
  remove.mockResolvedValue(undefined);
  deleteContact.mockResolvedValue(true);
  vi.mocked(useContacts).mockReturnValue({
    contacts: [base, second], isLoading: false, error: null, refetch,
    addContact: vi.fn(), updateContact: vi.fn(), deleteContact,
  });
  vi.mocked(useInteractions).mockImplementation((contactId) => ({
    logs: contactId ? timeline : [], isLoading: false, error: null, isLogging: () => false,
    refetch: vi.fn(), quickLog, remove, undo,
  }));
});

describe('Contacts page: touchpoint log', () => {
  it('refreshes contacts after a log and passes the selected contact to the timeline', () => {
    renderPage();
    expect(useInteractions).toHaveBeenLastCalledWith(undefined, { onChange: refetch });
    fireEvent.click(screen.getByText('Sam Lee'));
    expect(useInteractions).toHaveBeenLastCalledWith('c2', { onChange: refetch });
  });

  it('logs from the row in one tap and offers undo', async () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Log contact with Alex Kim' }));
    expect(quickLog).toHaveBeenCalledWith(base, undefined);
    expect(await screen.findByText('Logged contact with Alex Kim')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(undo).toHaveBeenCalledWith('l2');
    expect(await screen.findByText('Contact log removed')).toBeInTheDocument();
  });

  it('disables only the rows whose log is still saving', () => {
    vi.mocked(useInteractions).mockImplementation(() => ({
      logs: [], isLoading: false, error: null, isLogging: (id: string) => id === 'c1',
      refetch: vi.fn(), quickLog, remove, undo,
    }));
    renderPage();
    expect(screen.getByRole('button', { name: 'Log contact with Alex Kim' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Log contact with Sam Lee' })).toBeEnabled();
  });

  it('shows an error when logging fails', async () => {
    quickLog.mockRejectedValue(new Error('Network down'));
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Log contact with Alex Kim' }));
    expect(await screen.findByText('Network down')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });

  it('shows the recent-contact timeline in the detail panel, with delete and a detailed log', async () => {
    renderPage();
    fireEvent.click(screen.getByText('Alex Kim'));
    const timelineList = screen.getByRole('list');
    expect(within(timelineList).getByText('Call')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Delete Call on 15 Jun 2026' }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith('l1'));
    expect(await screen.findByText('Contact log deleted')).toBeInTheDocument();

    expect(screen.getByText('Message sent via SMS, today')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add type or note' }));
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'MEETING' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save log' }));
    expect(quickLog).toHaveBeenCalledWith(base, { interactionType: 'MEETING', summary: undefined });
  });
});

describe('Contacts page: detailed log', () => {
  it('keeps the note when the save fails and clears it once a retry succeeds', async () => {
    quickLog.mockRejectedValueOnce(new Error('Network down'));
    renderPage();
    fireEvent.click(screen.getByText('Alex Kim'));
    fireEvent.click(screen.getByRole('button', { name: 'Add type or note' }));
    fireEvent.change(screen.getByLabelText('Note (optional)'), { target: { value: 'Asked about the move' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save log' }));

    expect(await screen.findByText('Network down')).toBeInTheDocument();
    expect(screen.getByLabelText('Note (optional)')).toHaveValue('Asked about the move');

    fireEvent.click(screen.getByRole('button', { name: 'Save log' }));
    expect(await screen.findByText('Logged contact with Alex Kim')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByLabelText('Note (optional)')).not.toBeInTheDocument());
    expect(quickLog).toHaveBeenLastCalledWith(base, { interactionType: 'MESSAGE_SENT', summary: 'Asked about the move' });
  });
});

describe('Contacts page: log saved but not synced', () => {
  it('clears the draft and warns, so a second Save does not log twice', async () => {
    quickLog.mockRejectedValueOnce(new InteractionNotSyncedError('l9', 'c1'));
    renderPage();
    fireEvent.click(screen.getByText('Alex Kim'));
    fireEvent.click(screen.getByRole('button', { name: 'Add type or note' }));
    fireEvent.change(screen.getByLabelText('Note (optional)'), { target: { value: 'Asked about the move' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save log' }));

    expect(await screen.findByText("The contact log was saved, but the contact's last-contact date was not updated.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByLabelText('Note (optional)')).not.toBeInTheDocument());
    expect(quickLog).toHaveBeenCalledTimes(1);
  });
});

describe('Contacts page: refresh failure', () => {
  it('keeps the list on screen and says the refresh failed', () => {
    vi.mocked(useContacts).mockReturnValue({ ...useContacts(), error: 'offline' });
    renderPage();
    expect(screen.getByText('Alex Kim')).toBeInTheDocument();
    expect(screen.queryByText('No contacts yet')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/could not refresh contacts/i);
  });
});

describe('Contacts page: cadence', () => {
  it('shows a due chip on each row and the cadence in the detail panel', () => {
    const recent = { ...base, lastInteractionDate: subDays(new Date(), 40).toISOString() };
    vi.mocked(useContacts).mockReturnValue({ ...useContacts(), contacts: [recent, second] });
    renderPage();
    expect(screen.getByText('Overdue by 8 days')).toBeInTheDocument();
    expect(screen.getByText('No contact logged yet')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Alex Kim'));
    expect(screen.getByText('About every 32 days')).toBeInTheDocument();
  });
});


describe('Contacts page: search, tags and filters', () => {
  const tagged = { ...base, tags: ['climbing', 'work'] };
  const overdue = { ...second, lastInteractionDate: subDays(new Date(), 40).toISOString() };
  const third: Contact = { ...base, id: 'c3', fullName: 'Kai Ono', relationType: 'FAMILY', tags: ['family'] };

  beforeEach(() => {
    vi.mocked(useContacts).mockReturnValue({ ...useContacts(), contacts: [tagged, overdue, third] });
  });

  it('shows tags on contact rows', () => {
    renderPage();
    expect(screen.getByText('#climbing')).toBeInTheDocument();
    expect(screen.getByText('#family')).toBeInTheDocument();
  });

  it('searches email and tags', () => {
    renderPage();
    const search = screen.getByPlaceholderText('Search name, email or tag...');
    fireEvent.change(search, { target: { value: 'SAM@example' } });
    expect(screen.getByText('Sam Lee')).toBeInTheDocument();
    expect(screen.queryByText('Alex Kim')).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'climb' } });
    expect(screen.getByText('Alex Kim')).toBeInTheDocument();
    expect(screen.queryByText('Sam Lee')).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'nobody' } });
    expect(screen.getByText('No contacts found')).toBeInTheDocument();
  });

  it('filters with the Filter menu', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    fireEvent.change(screen.getByLabelText('Relationship'), { target: { value: 'FAMILY' } });
    expect(screen.getByText('Kai Ono')).toBeInTheDocument();
    expect(screen.queryByText('Alex Kim')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Relationship'), { target: { value: 'ALL' } });
    fireEvent.change(screen.getByLabelText('Tag'), { target: { value: 'work' } });
    expect(screen.getByText('Alex Kim')).toBeInTheDocument();
    expect(screen.queryByText('Kai Ono')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Tag'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Due'), { target: { value: 'overdue' } });
    expect(screen.getByText('Sam Lee')).toBeInTheDocument();
    expect(screen.queryByText('Alex Kim')).not.toBeInTheDocument();
  });

  it('opens with the reach-out filter from the dashboard link', () => {
    renderPage('/contacts?due=reach_out');
    expect(screen.getByRole('button', { name: 'Filter (1 on)' })).toBeInTheDocument();
    expect(screen.getByText('Sam Lee')).toBeInTheDocument();
    expect(screen.queryByText('Alex Kim')).not.toBeInTheDocument();
  });
});

describe('Contacts page: deleting a contact', () => {
  const askToDelete = () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'More actions for Sam Lee' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
  };
  const confirm = () => within(screen.getByRole('dialog')).getByRole('button', { name: /^Delet/ });

  it('asks first, names the contact and what goes with it, and focuses Cancel', () => {
    askToDelete();
    expect(deleteContact).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', { name: 'Delete Sam Lee?' });
    expect(dialog).toHaveTextContent('Their occasions, drafts and contact log are deleted too.');
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
  });

  it('deletes once confirmed, and a second click while deleting does nothing', async () => {
    let finish!: () => void;
    deleteContact.mockReturnValue(new Promise<void>(resolve => { finish = resolve; }));
    askToDelete();
    fireEvent.click(confirm());
    expect(deleteContact).toHaveBeenCalledWith('c2');
    expect(confirm()).toBeDisabled();
    fireEvent.click(confirm());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    finish();
    expect(await screen.findByText('Contact deleted')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(deleteContact).toHaveBeenCalledOnce();
  });

  it('takes no more clicks once it is closing', async () => {
    askToDelete();
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(dialog).toHaveStyle({ pointerEvents: 'none' }));
  });

  it('closes the details of a contact that is no longer in the list', () => {
    const { rerender } = renderPage();
    fireEvent.click(screen.getByText('Sam Lee'));
    expect(screen.getByRole('button', { name: 'Generate Draft' })).toBeInTheDocument();
    // Deleted here or on another device: the refreshed list does not have it.
    vi.mocked(useContacts).mockReturnValue({ ...useContacts(), contacts: [base] });
    rerender(<MemoryRouter initialEntries={['/contacts']}><Contacts /></MemoryRouter>);
    expect(screen.queryByText('Sam Lee')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Generate Draft' })).not.toBeInTheDocument();
  });

  it('shows why a delete failed, keeps the contact and lets the user try again', async () => {
    deleteContact.mockRejectedValueOnce(new Error('Could not reach the database'));
    askToDelete();
    fireEvent.click(confirm());
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('Could not reach the database');
    expect(screen.queryByText('Contact deleted')).not.toBeInTheDocument();
    expect(screen.getByText('Sam Lee')).toBeInTheDocument();

    fireEvent.click(confirm());
    expect(await screen.findByText('Contact deleted')).toBeInTheDocument();
    expect(deleteContact).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['Cancel', () => fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))],
    ['Escape', () => fireEvent.keyDown(document, { key: 'Escape' })],
  ])('%s closes the dialog and deletes nothing', async (_label, close) => {
    askToDelete();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    close();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(deleteContact).not.toHaveBeenCalled();
  });
});

describe('Contacts page: failures', () => {
  it('shows the load error with Retry instead of an empty network', () => {
    vi.mocked(useContacts).mockReturnValue({ ...useContacts(), contacts: [], error: 'offline' });
    renderPage();
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load contacts: offline');
    expect(screen.queryByText('No contacts yet')).not.toBeInTheDocument();
    expect(screen.queryByText(/in your network/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it('shows why a draft could not be generated', async () => {
    generateDraft.mockRejectedValue(new Error('The draft could not be saved'));
    renderPage();
    fireEvent.click(screen.getByText('Alex Kim'));
    fireEvent.click(screen.getByRole('button', { name: 'Generate Draft' }));
    expect(await screen.findByText('The draft could not be saved')).toBeInTheDocument();
  });
});

describe('Contacts page: tag filter and open log panel', () => {
  it('clears the tag filter when no contact has the tag any more', () => {
    vi.mocked(useContacts).mockReturnValue({ ...useContacts(), contacts: [{ ...base, tags: ['climbing'] }, second] });
    const page = <MemoryRouter><Contacts /></MemoryRouter>;
    const { rerender } = render(page);
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    fireEvent.change(screen.getByLabelText('Tag'), { target: { value: 'climbing' } });
    expect(screen.queryByText('Sam Lee')).not.toBeInTheDocument();

    vi.mocked(useContacts).mockReturnValue({ ...useContacts(), contacts: [base, second] });
    rerender(<MemoryRouter><Contacts /></MemoryRouter>);
    expect(screen.getByText('Sam Lee')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Filter' })).toBeInTheDocument();
  });

  it("hides that contact's one-tap button while its log details are open", () => {
    renderPage();
    fireEvent.click(screen.getByText('Alex Kim'));
    fireEvent.click(screen.getByRole('button', { name: 'Add type or note' }));
    expect(screen.queryByRole('button', { name: 'Log contact with Alex Kim' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Log contact with Sam Lee' })).toBeInTheDocument();

    // Another contact's panel starts closed, so every row can be logged again.
    fireEvent.click(screen.getByText('Sam Lee'));
    expect(screen.getByRole('button', { name: 'Log contact with Alex Kim' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Log contact with Sam Lee' })).toBeInTheDocument();
  });
});

describe('Contacts page: row actions menu keyboard', () => {
  it('closes on Escape from inside the menu and returns focus to that row button', () => {
    renderPage();
    const trigger = screen.getByRole('button', { name: 'More actions for Alex Kim' });
    fireEvent.click(trigger);
    const edit = screen.getByRole('button', { name: 'Edit' });
    edit.focus();
    fireEvent.keyDown(edit, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('closes on Escape from the open actions button and keeps focus there', () => {
    renderPage();
    const trigger = screen.getByRole('button', { name: 'More actions for Alex Kim' });
    fireEvent.click(trigger);
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('does not close another row menu when Escape is pressed on a different row', () => {
    renderPage();
    const firstTrigger = screen.getByRole('button', { name: 'More actions for Alex Kim' });
    const secondTrigger = screen.getByRole('button', { name: 'More actions for Sam Lee' });
    fireEvent.click(firstTrigger);
    secondTrigger.focus();
    fireEvent.keyDown(secondTrigger, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(secondTrigger).toHaveFocus();
  });

  it('does not steal focus from a modal dialog when Escape closes it while a row menu is open', async () => {
    renderPage();
    const trigger = screen.getByRole('button', { name: 'More actions for Alex Kim' });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('button', { name: 'Add Contact' }));
    const dialog = screen.getByRole('dialog', { name: 'Add New Contact' });
    const closeButton = within(dialog).getByRole('button', { name: 'Close modal' });
    closeButton.focus();
    fireEvent.keyDown(closeButton, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(trigger).not.toHaveFocus();
  });
});
