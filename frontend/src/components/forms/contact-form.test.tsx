import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ContactForm } from './contact-form';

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
