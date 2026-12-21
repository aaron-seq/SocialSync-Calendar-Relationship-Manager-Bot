import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Contact } from '@/types';
import { EventForm } from './event-form';

const contact: Contact = {
  id: 'c1', userId: 'u1', fullName: 'Jamie Rivera', relationType: 'FRIEND', intimacyLevel: 5,
  defaultChannel: 'EMAIL', defaultAutoPolicy: 'ALWAYS_REVIEW', healthScore: 50, ghostingRiskScore: 0,
  createdAt: '', updatedAt: '',
};

function deferred() {
  let resolve: () => void = () => {};
  let reject: (error: Error) => void = () => {};
  const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function fillAndSubmit() {
  fireEvent.change(screen.getByLabelText(/^Contact/), { target: { value: contact.id } });
  fireEvent.change(screen.getByLabelText(/^Event Date/), { target: { value: '2026-09-01' } });
  fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'Bring cake' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add Event' }));
}

describe('EventForm submit', () => {
  it('stays open while the save is pending and closes once it succeeds', async () => {
    const save = deferred();
    const onClose = vi.fn();
    render(<EventForm isOpen onClose={onClose} onSubmit={() => save.promise} contacts={[contact]} />);

    fillAndSubmit();
    expect(await screen.findByRole('button', { name: 'Saving...' })).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => save.resolve());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps the form open with the input intact and shows an error when the save fails', async () => {
    const save = deferred();
    const onClose = vi.fn();
    render(<EventForm isOpen onClose={onClose} onSubmit={() => save.promise} contacts={[contact]} />);

    fillAndSubmit();
    await act(async () => save.reject(new Error('Network down')));

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/not saved/i);
    expect(screen.getByLabelText(/^Contact/)).toHaveValue(contact.id);
    expect(screen.getByLabelText(/^Event Date/)).toHaveValue('2026-09-01');
    expect(screen.getByLabelText('Notes')).toHaveValue('Bring cake');
    expect(screen.getByRole('button', { name: 'Add Event' })).toBeEnabled();
  });
});

describe('EventForm closing while saving', () => {
  it('ignores Escape until the save settles', async () => {
    const save = deferred();
    const onClose = vi.fn();
    render(<EventForm isOpen onClose={onClose} onSubmit={() => save.promise} contacts={[contact]} />);

    fillAndSubmit();
    await screen.findByRole('button', { name: 'Saving...' });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => save.resolve());
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
