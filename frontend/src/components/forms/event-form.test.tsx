import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Contact } from '@/types';
import { EventsSDK } from '@/services/eventsSDK';
import { EventForm } from './event-form';

// Exercise the real Supabase query builder against a disposable HTTP fixture.
vi.mock('@/services/supabase.service', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  const client = createClient('http://localhost:54321', 'test-anon-key', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (...args) => fetch(...args) },
  });
  return { getSupabaseClient: () => client };
});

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
  it('displays a readable event type and submits its stored code', async () => {
    const onSubmit = vi.fn();
    render(<EventForm isOpen onClose={vi.fn()} onSubmit={onSubmit} contacts={[contact]} />);

    fireEvent.change(screen.getByDisplayValue('Birthday'), { target: { value: 'HOUSE_WARMING' } });
    expect(screen.getByDisplayValue('House Warming')).toBeInTheDocument();
    fillAndSubmit();

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ eventType: 'HOUSE_WARMING' }));
    });
  });

  it('opens clean after a failed save was closed', async () => {
    const props = { onClose: vi.fn(), onSubmit: vi.fn().mockRejectedValue(new Error('Network down')), contacts: [contact] };
    const { rerender } = render(<EventForm isOpen {...props} />);
    fillAndSubmit();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    rerender(<EventForm isOpen={false} {...props} />);
    rerender(<EventForm isOpen {...props} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^Event Date/)).toHaveValue('');
  });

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
    const cancel = new Event('cancel', { cancelable: true });
    fireEvent(screen.getByRole('dialog'), cancel);
    expect(cancel.defaultPrevented).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Close modal' }));
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => save.resolve());
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('EventForm automation override', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('does not promise sending', () => {
    render(<EventForm isOpen onClose={vi.fn()} onSubmit={vi.fn()} contacts={[contact]} />);
    expect(screen.getByRole('dialog')).not.toHaveTextContent(/auto-send/i);
  });

  it.each(['FORCE_REVIEW', 'FORCE_AUTO'])('saves %s to the events row', async override => {
    let saved: Record<string, unknown> = {};
    vi.stubGlobal('fetch', vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      saved = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ ...saved, id: 'e1' }), { status: 201, headers: { 'Content-Type': 'application/json' } });
    }));
    render(
      <EventForm isOpen onClose={vi.fn()} contacts={[contact]}
        onSubmit={async data => { await EventsSDK.createEvent(data); }} />
    );
    fireEvent.change(screen.getByDisplayValue(/Use Contact Default/), { target: { value: override } });
    fillAndSubmit();
    await waitFor(() => expect(saved.automation_override).toBe(override));
  });
});
