import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useRealtime } from '@/hooks/useRealtime';
import { Calendar } from './calendar';

vi.mock('@/services/supabase.service', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  const client = createClient('http://localhost:54321', 'test-anon-key', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (...args) => fetch(...args) },
  });
  return { getSupabaseClient: () => client, isSupabaseConfigured: () => true };
});
vi.mock('@/hooks/useRealtime', () => ({ useRealtime: vi.fn() }));

const contact = {
  id: 'c1', user_id: 'u1', full_name: 'Alice', relation_type: 'FRIEND', intimacy_level: 5,
  health_score: 80, ghosting_risk_score: 0, default_channel: 'EMAIL', default_auto_policy: 'ALWAYS_REVIEW',
};
const yearly = {
  id: 'base-uuid',
  contact_id: contact.id,
  event_type: 'CUSTOM',
  event_name: 'Alice anniversary',
  event_date: '2020-08-10',
  recurrence_rule: 'YEARLY',
  significance_level: 'MEDIUM',
  automation_override: 'USE_CONTACT_DEFAULT',
  reminder_days_before: [1],
  contacts: contact,
};

function json(data: unknown, status = 200) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (Array.isArray(data)) {
    headers['Content-Range'] = data.length > 0 ? `0-${data.length - 1}/${data.length}` : '*/0';
  }
  return new Response(JSON.stringify(data), { status, headers });
}

let requests: Array<{ method: string; url: URL }>;
let deleteResponse: () => Response;
let insertResponse: () => Response | Promise<Response>;
let eventRows: unknown[];
let contactsResponse: () => Response | Promise<Response>;

beforeEach(() => {
  vi.setSystemTime(new Date(2026, 6, 25, 12));
  requests = [];
  deleteResponse = () => json([{ id: yearly.id }]);
  insertResponse = () => json({ ...yearly, id: 'new-uuid' }, 201);
  eventRows = [yearly];
  contactsResponse = () => json([contact]);
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    requests.push({ method, url });
    if (url.pathname === '/rest/v1/contacts') return contactsResponse();
    if (url.pathname === '/rest/v1/events') {
      if (method === 'DELETE') return deleteResponse();
      if (method === 'POST') return insertResponse();
      return json(eventRows);
    }
    throw new Error('Unexpected request to ' + url.pathname);
  }));
});

afterEach(() => {
  vi.mocked(useRealtime).mockClear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function openDeleteConfirm() {
  render(<Calendar />);
  fireEvent.click((await screen.findAllByText('Alice anniversary'))[0]);
  fireEvent.click(screen.getByRole('button', { name: 'Delete Event' }));
}

it('keeps the contacts error up until the retry has an answer', async () => {
  contactsResponse = () => json({ message: 'contacts down' }, 500);
  render(<Calendar />);
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('Could not load contacts: Could not read contacts: contacts down');

  let resolveContacts: (response: Response) => void = () => {};
  contactsResponse = () => new Promise(resolve => { resolveContacts = resolve; });
  fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));

  expect(await screen.findByRole('button', { name: 'Retrying...' })).toBeDisabled();
  expect(screen.getByRole('alert')).toHaveTextContent('contacts down');
  expect(screen.queryByText(/Add contacts first/)).not.toBeInTheDocument();

  resolveContacts(json([contact]));
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  expect(screen.getByRole('button', { name: 'Add Event' })).toBeEnabled();
});

it('offers no action that does nothing', async () => {
  render(<Calendar />);
  fireEvent.click((await screen.findAllByText('Alice anniversary'))[0]);
  expect(screen.getByRole('heading', { name: 'Event Details' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Generate Draft' })).not.toBeInTheDocument();
});

describe('Calendar delete', () => {
  it('says a recurring delete removes every occurrence before deleting', async () => {
    await openDeleteConfirm();

    expect(screen.getByText(/deletes every occurrence/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete all occurrences' })).toBeInTheDocument();
    expect(requests.some(r => r.method === 'DELETE')).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText(/deletes every occurrence/i)).not.toBeInTheDocument();
    expect(requests.some(r => r.method === 'DELETE')).toBe(false);
  });

  it('deletes the base row by seriesId and confirms only after it succeeds', async () => {
    await openDeleteConfirm();
    fireEvent.click(screen.getByRole('button', { name: 'Delete all occurrences' }));

    expect(await screen.findByText('Event deleted')).toBeInTheDocument();
    const deletes = requests.filter(r => r.method === 'DELETE');
    expect(deletes).toHaveLength(1);
    expect(deletes[0].url.searchParams.get('id')).toBe('eq.base-uuid');
    expect(screen.queryByRole('heading', { name: 'Event Details' })).not.toBeInTheDocument();
  });

  it('shows an error and keeps the details open when the delete fails', async () => {
    deleteResponse = () => json([]);
    await openDeleteConfirm();
    fireEvent.click(screen.getByRole('button', { name: 'Delete all occurrences' }));

    expect(await screen.findByText(/not found or already deleted/i)).toBeInTheDocument();
    expect(screen.queryByText('Event deleted')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Event Details' })).toBeInTheDocument();
  });

  it('closes the details when a not-found delete refetches and the event is gone', async () => {
    deleteResponse = () => {
      eventRows = [];
      return json([]);
    };
    await openDeleteConfirm();
    fireEvent.click(screen.getByRole('button', { name: 'Delete all occurrences' }));

    expect(await screen.findByText(/not found or already deleted/i)).toBeInTheDocument();
    expect(await screen.findByText('No events yet')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Event Details' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
  });

  it('says a one-time delete removes only that event', async () => {
    eventRows = [{ ...yearly, recurrence_rule: 'ONCE', event_date: '2026-08-10' }];
    await openDeleteConfirm();

    expect(screen.getByText(/^Deletes this event\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete event' })).toBeInTheDocument();
    expect(screen.queryByText(/every occurrence/i)).not.toBeInTheDocument();
  });

  it('sends one delete when the button is clicked twice', async () => {
    await openDeleteConfirm();
    fireEvent.click(screen.getByRole('button', { name: 'Delete all occurrences' }));
    fireEvent.click(screen.getByRole('button', { name: 'Deleting...' }));

    expect(await screen.findByText('Event deleted')).toBeInTheDocument();
    expect(requests.filter(r => r.method === 'DELETE')).toHaveLength(1);
  });

  it('says drafts written for the event are kept', async () => {
    await openDeleteConfirm();

    expect(screen.getByText(/drafts already written for it stay in the war room/i)).toBeInTheDocument();
  });
});

describe('Calendar add', () => {
  async function submitNewEvent() {
    render(<Calendar />);
    await screen.findAllByText('Alice anniversary');
    fireEvent.click(screen.getByRole('button', { name: 'Add Event' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/^Contact/), { target: { value: contact.id } });
    fireEvent.change(within(dialog).getByLabelText(/^Event Date/), { target: { value: '2026-09-01' } });
    fireEvent.change(within(dialog).getByLabelText('Notes'), { target: { value: 'Bring cake' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add Event' }));
    return dialog;
  }

  it('confirms the add only after the insert resolves, then closes the form', async () => {
    let resolveInsert: (response: Response) => void = () => {};
    insertResponse = () => new Promise(resolve => { resolveInsert = resolve; });
    await submitNewEvent();

    await waitFor(() => expect(requests.some(r => r.method === 'POST')).toBe(true));
    expect(screen.queryByText('Event added successfully')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    resolveInsert(json({ ...yearly, id: 'new-uuid' }, 201));
    expect(await screen.findByText('Event added successfully')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('shows an error, keeps the form open with its input, and does not claim success', async () => {
    insertResponse = () => json({ message: 'insert failed' }, 500);
    const dialog = await submitNewEvent();

    expect(await screen.findByText('insert failed')).toBeInTheDocument();
    expect(screen.queryByText('Event added successfully')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBe(dialog);
    expect(within(dialog).getByLabelText(/^Event Date/)).toHaveValue('2026-09-01');
    expect(within(dialog).getByLabelText('Notes')).toHaveValue('Bring cake');
    expect(within(dialog).getByRole('button', { name: 'Add Event' })).toBeEnabled();
  });

  it('keeps the open form and its input through a realtime refetch while the save is pending', async () => {
    let resolveInsert: (response: Response) => void = () => {};
    insertResponse = () => new Promise(resolve => { resolveInsert = resolve; });
    const dialog = await submitNewEvent();
    await waitFor(() => expect(requests.some(r => r.method === 'POST')).toBe(true));

    const eventsRealtime = vi.mocked(useRealtime).mock.calls.filter(([options]) => options.table === 'events').pop();
    const getsBefore = requests.filter(r => r.method === 'GET' && r.url.pathname === '/rest/v1/events').length;
    await act(async () => { eventsRealtime?.[0].onUpdate?.({}); });
    await waitFor(() => expect(
      requests.filter(r => r.method === 'GET' && r.url.pathname === '/rest/v1/events').length,
    ).toBe(getsBefore + 1));
    expect(screen.queryByText('Loading calendar...')).not.toBeInTheDocument();

    resolveInsert(json({ message: 'insert failed' }, 500));

    expect(await screen.findByText('insert failed')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBe(dialog);
    expect(within(dialog).getByLabelText('Notes')).toHaveValue('Bring cake');
    expect(within(dialog).getByRole('button', { name: 'Add Event' })).toBeEnabled();
  });
});
