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
  it('moves focus to the first field that needs fixing', () => {
    render(<ContactForm isOpen onClose={vi.fn()} onSubmit={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add Contact' }));
    expect(screen.getByLabelText(/^Full Name/)).toHaveFocus();
    expect(screen.getByText('Full name is required')).toBeInTheDocument();
  });

  it("does not write the contact's name to the console", async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    render(<ContactForm isOpen onClose={vi.fn()} onSubmit={vi.fn().mockResolvedValue(undefined)} />);
    fillAndSubmit();
    await act(async () => {});
    expect(JSON.stringify([...info.mock.calls, ...log.mock.calls])).not.toContain('Jamie');
    info.mockRestore();
    log.mockRestore();
  });

  it('opens clean after a failed save was closed', async () => {
    const props = { onClose: vi.fn(), onSubmit: vi.fn().mockRejectedValue(new Error('Network down')) };
    const { rerender } = render(<ContactForm isOpen {...props} />);
    fillAndSubmit();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    rerender(<ContactForm isOpen={false} {...props} />);
    rerender(<ContactForm isOpen {...props} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^Full Name/)).toHaveValue('');
  });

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
  it('loads existing tags and saves added ones to the tags field', async () => {
    const onSubmit = vi.fn();
    render(<ContactForm isOpen onClose={vi.fn()} onSubmit={onSubmit} editContact={existing} />);
    expect(screen.getByText('work')).toBeInTheDocument();

    const input = screen.getByLabelText('Tags');
    fireEvent.change(input, { target: { value: 'Climbing' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save Changes' })); });

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ tags: ['work', 'climbing'] }));
  });

  it('keeps stored tags exactly as they are when only the name is edited', async () => {
    const onSubmit = vi.fn();
    const stored = ['Work', 'x'.repeat(40)];
    render(<ContactForm isOpen onClose={vi.fn()} onSubmit={onSubmit} editContact={{ ...existing, tags: stored }} />);
    fireEvent.change(screen.getByLabelText(/^Full Name/), { target: { value: 'Alex Kim-Park' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save Changes' })); });

    expect(onSubmit).toHaveBeenCalledOnce();
    const submitted = onSubmit.mock.calls[0][0];
    expect(submitted.fullName).toBe('Alex Kim-Park');
    expect(submitted.tags).toEqual(['Work', 'x'.repeat(40)]);
  });

  it('normalises the list once the tags are edited', async () => {
    const onSubmit = vi.fn();
    render(<ContactForm isOpen onClose={vi.fn()} onSubmit={onSubmit} editContact={{ ...existing, tags: ['Work', 'x'.repeat(40)] }} />);
    const input = screen.getByLabelText('Tags');
    fireEvent.change(input, { target: { value: 'Climbing' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save Changes' })); });
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ tags: ['work', 'climbing'] }));
  });

  it('saves an empty list for a new contact with no tags', async () => {
    const onSubmit = vi.fn();
    render(<ContactForm isOpen onClose={vi.fn()} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText(/Full Name/), { target: { value: 'Sam Lee' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add Contact' })); });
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

describe('ContactForm clearing optional fields', () => {
  it('sends blanked fields as empty, not as "not supplied"', async () => {
    const onSubmit = vi.fn();
    const filled = {
      ...existing, nickname: 'Al', phoneNumber: '+1 555-0100', email: 'alex@example.com', instagramHandle: '@alex', notes: 'Met at work',
    };
    render(<ContactForm isOpen onClose={vi.fn()} onSubmit={onSubmit} editContact={filled} />);
    for (const label of ['Nickname', 'Phone', 'Email', 'Instagram', 'Notes']) {
      fireEvent.change(screen.getByLabelText(label), { target: { value: '' } });
    }
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save Changes' })); });
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      nickname: '', phoneNumber: '', email: '', instagramHandle: '', notes: '',
    }));
  });
});

describe('ContactForm health score', () => {
  it('shows the score as calculated and does not send it once there is a last-contact date', async () => {
    const onSubmit = vi.fn();
    render(
      <ContactForm isOpen onClose={vi.fn()} onSubmit={onSubmit}
        editContact={{ ...existing, healthScore: 37, lastInteractionDate: '2026-11-01T00:00:00Z' }} />
    );
    expect(screen.queryByRole('slider', { name: /Relationship Health/ })).not.toBeInTheDocument();
    expect(screen.getByText('37%')).toBeInTheDocument();
    expect(screen.getByText(/last contact and intimacy level/i)).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save Changes' })); });
    expect(onSubmit).toHaveBeenCalledOnce();
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty('healthScore');
  });

  it('keeps the slider for a contact with no last-contact date', async () => {
    const onSubmit = vi.fn();
    render(<ContactForm isOpen onClose={vi.fn()} onSubmit={onSubmit} editContact={existing} />);
    fireEvent.change(screen.getByRole('slider', { name: /Relationship Health/ }), { target: { value: '80' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save Changes' })); });
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ healthScore: 80 }));
  });
});

describe('ContactForm automation policy', () => {
  it('does not promise sending, and keeps the stored values', () => {
    const { container } = render(<ContactForm isOpen onClose={vi.fn()} onSubmit={vi.fn()} />);
    expect(screen.getByRole('dialog')).not.toHaveTextContent(/auto-send|never require approval/i);
    expect([...container.querySelectorAll<HTMLInputElement>('input[name="autoPolicy"]')].map(i => i.value))
      .toEqual(['ALWAYS_REVIEW', 'AUTO_SEND_LOW_RISK', 'ALWAYS_AUTO_SEND']);
  });

  it('does not overwrite an existing contact policy when the intimacy slider moves', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<ContactForm isOpen onClose={vi.fn()} onSubmit={onSubmit} editContact={existing} />);
    fireEvent.change(screen.getByLabelText(/Intimacy Level/), { target: { value: '2' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save Changes' })); });
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      intimacyLevel: 2,
      defaultAutoPolicy: 'ALWAYS_REVIEW',
    }));
  });
});
