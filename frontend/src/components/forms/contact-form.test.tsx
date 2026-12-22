import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ContactForm } from './contact-form';
import type { Contact } from '@/types';

function deferred() {
  let resolve: () => void = () => {};
  let reject: (error: Error) => void = () => {};
  const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function fillAndSubmit() {
  fireEvent.change(screen.getByLabelText(/^Full Name/), { target: { value: 'Jamie Rivera' } });
  fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'Met at the conference' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add Contact' }));
}

describe('ContactForm submit', () => {
  it('stays open while the save is pending and closes once it succeeds', async () => {
    const save = deferred();
    const onClose = vi.fn();
    render(<ContactForm isOpen onClose={onClose} onSubmit={() => save.promise} />);

    fillAndSubmit();
    expect(await screen.findByRole('button', { name: 'Saving...' })).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => save.resolve());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps the form open with the input intact and shows an error when the save fails', async () => {
    const save = deferred();
    const onClose = vi.fn();
    render(<ContactForm isOpen onClose={onClose} onSubmit={() => save.promise} />);

    fillAndSubmit();
    await act(async () => save.reject(new Error('Network down')));

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/not saved/i);
    expect(screen.getByLabelText(/^Full Name/)).toHaveValue('Jamie Rivera');
    expect(screen.getByLabelText('Notes')).toHaveValue('Met at the conference');
    expect(screen.getByRole('button', { name: 'Add Contact' })).toBeEnabled();
  });
});

const existing: Contact = {
  id: 'c1', userId: 'u1', fullName: 'Alex Kim', relationType: 'FRIEND', intimacyLevel: 5,
  defaultChannel: 'SMS', defaultAutoPolicy: 'ALWAYS_REVIEW', healthScore: 50, ghostingRiskScore: 0,
  tags: ['work'], createdAt: '', updatedAt: '',
};

describe('ContactForm tags', () => {
  it('loads existing tags and saves added ones to the tags field', () => {
    const onSubmit = vi.fn();
    render(<ContactForm isOpen onClose={vi.fn()} onSubmit={onSubmit} editContact={existing} />);
    expect(screen.getByText('work')).toBeInTheDocument();

    const input = screen.getByLabelText('Tags');
    fireEvent.change(input, { target: { value: 'Climbing' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ tags: ['work', 'climbing'] }));
  });

  it('keeps stored tags exactly as they are when only the name is edited', () => {
    const onSubmit = vi.fn();
    const stored = ['Work', 'x'.repeat(40)];
    render(<ContactForm isOpen onClose={vi.fn()} onSubmit={onSubmit} editContact={{ ...existing, tags: stored }} />);
    fireEvent.change(screen.getByLabelText(/^Full Name/), { target: { value: 'Alex Kim-Park' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    expect(onSubmit).toHaveBeenCalledOnce();
    const submitted = onSubmit.mock.calls[0][0];
    expect(submitted.fullName).toBe('Alex Kim-Park');
    expect(submitted.tags).toEqual(['Work', 'x'.repeat(40)]);
  });

  it('normalises the list once the tags are edited', () => {
    const onSubmit = vi.fn();
    render(<ContactForm isOpen onClose={vi.fn()} onSubmit={onSubmit} editContact={{ ...existing, tags: ['Work', 'x'.repeat(40)] }} />);
    const input = screen.getByLabelText('Tags');
    fireEvent.change(input, { target: { value: 'Climbing' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ tags: ['work', 'climbing'] }));
  });

  it('saves an empty list for a new contact with no tags', () => {
    const onSubmit = vi.fn();
    render(<ContactForm isOpen onClose={vi.fn()} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText(/Full Name/), { target: { value: 'Sam Lee' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Contact' }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ fullName: 'Sam Lee', tags: [] }));
  });

  it('offers tags already in use', () => {
    const { container } = render(
      <ContactForm isOpen onClose={vi.fn()} onSubmit={vi.fn()} tagSuggestions={['family', 'work']} />
    );
    expect(container.querySelectorAll('datalist option')).toHaveLength(2);
  });
});

describe('ContactForm closing while saving', () => {
  it('ignores Escape and the close button until the save settles', async () => {
    const save = deferred();
    const onClose = vi.fn();
    render(<ContactForm isOpen onClose={onClose} onSubmit={() => save.promise} />);

    fillAndSubmit();
    await screen.findByRole('button', { name: 'Saving...' });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => save.resolve());
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
