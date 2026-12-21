import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}

let requests: Array<{ method: string; url: URL }>;
let deleteResponse: () => Response;

beforeEach(() => {
  vi.setSystemTime(new Date(2026, 6, 25, 12));
  requests = [];
  deleteResponse = () => json([{ id: yearly.id }]);
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    requests.push({ method, url });
    if (url.pathname === '/rest/v1/contacts') return json([contact]);
    if (url.pathname === '/rest/v1/events') {
      if (method === 'DELETE') return deleteResponse();
      return json([yearly]);
    }
    throw new Error('Unexpected request to ' + url.pathname);
  }));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function openDeleteConfirm() {
  render(<Calendar />);
  fireEvent.click((await screen.findAllByText('Alice anniversary'))[0]);
  fireEvent.click(screen.getByRole('button', { name: 'Delete Event' }));
}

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
});
