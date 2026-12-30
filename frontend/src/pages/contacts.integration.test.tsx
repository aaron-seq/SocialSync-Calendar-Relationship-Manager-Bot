import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { Contacts } from './contacts';

vi.mock('@/services/supabase.service', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  const client = createClient('http://localhost:54321', 'test-anon-key', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (...args) => fetch(...args) },
  });
  return { getSupabaseClient: () => client, getUserId: async () => 'user-1' };
});
// Live subscriptions require a running Supabase instance; HTTP stays real up to fetch.
vi.mock('@/hooks/useRealtime', () => ({ useRealtime: vi.fn() }));

afterEach(() => vi.unstubAllGlobals());

it('saves blanked fields as null and never writes the calculated health score back', async () => {
  let row: Record<string, unknown> = {
    id: 'c1', user_id: 'user-1', full_name: 'Alex Kim', nickname: 'Al', phone_number: '+1 555-0100',
    email: 'alex@example.com', instagram_handle: '@alex', notes: 'Met at work', relation_type: 'FRIEND',
    intimacy_level: 5, default_channel: 'SMS', default_auto_policy: 'ALWAYS_REVIEW', tags: ['work'],
    health_score: 90, last_interaction_date: '2020-01-01T00:00:00+00:00', created_at: '', updated_at: '',
  };
  const patches: Record<string, unknown>[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const isContacts = new URL(String(input)).pathname.endsWith('/contacts');
    if (init?.method === 'PATCH') {
      patches.push(JSON.parse(String(init.body)));
      row = { ...row, ...patches[patches.length - 1] };
      return new Response(JSON.stringify(row), { headers: { 'Content-Type': 'application/json' } });
    }
    const rows = isContacts ? [row] : [];
    return new Response(JSON.stringify(rows), {
      headers: { 'Content-Type': 'application/json', 'Content-Range': `*/${rows.length}` },
    });
  }));

  render(<MemoryRouter><Contacts /></MemoryRouter>);
  fireEvent.click(await screen.findByText('Alex Kim'));
  fireEvent.click(screen.getByRole('button', { name: 'Edit Contact' }));
  const form = within(screen.getByRole('dialog'));
  for (const label of ['Nickname', 'Phone', 'Email', 'Instagram', 'Notes']) {
    fireEvent.change(form.getByLabelText(label), { target: { value: '' } });
  }
  fireEvent.click(form.getByRole('button', { name: 'Save Changes' }));

  await waitFor(() => expect(patches).toHaveLength(1));
  expect(patches[0]).toMatchObject({
    full_name: 'Alex Kim', nickname: null, phone_number: null, email: null, instagram_handle: null, notes: null, tags: ['work'],
  });
  expect(patches[0]).not.toHaveProperty('health_score');
  // The page shows the cleared contact, not the old values.
  expect(await screen.findByText('No contact info added')).toBeInTheDocument();
});
