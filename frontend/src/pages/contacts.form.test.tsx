import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Contacts } from './contacts';

let saveContact: () => Promise<unknown> = async () => ({});
const addContact = () => saveContact();
vi.mock('@/bloc/contacts/contacts.bloc', async importOriginal => ({
  ...(await importOriginal<typeof import('@/bloc/contacts/contacts.bloc')>()),
  useContacts: () => ({
    contacts: [], isLoading: false, addContact, updateContact: vi.fn(), deleteContact: vi.fn(),
  }),
  useSelectedContact: () => ({ selectedContact: null, select: vi.fn(), clear: vi.fn() }),
}));
vi.mock('@/bloc/messages/messages.bloc', () => ({
  useDrafts: () => ({ generateDraft: vi.fn(), isGenerating: false }),
}));

function openFormAndSubmit() {
  render(<MemoryRouter><Contacts /></MemoryRouter>);
  fireEvent.click(screen.getAllByRole('button', { name: 'Add Contact' })[0]);
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText(/^Full Name/), { target: { value: 'Jamie Rivera' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Add Contact' }));
  return dialog;
}

describe('Contacts form save', () => {
  beforeEach(() => { saveContact = async () => ({}); });

  it('closes the form and confirms once the contact is saved', async () => {
    openFormAndSubmit();

    expect(await screen.findByText('Contact added successfully')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('keeps the form open with the input and shows the error when the save fails', async () => {
    saveContact = async () => { throw new Error('Could not reach the database'); };
    const dialog = openFormAndSubmit();

    expect(await screen.findByText('Could not reach the database')).toBeInTheDocument();
    expect(screen.queryByText('Contact added successfully')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBe(dialog);
    expect(within(dialog).getByLabelText(/^Full Name/)).toHaveValue('Jamie Rivera');
  });
});
