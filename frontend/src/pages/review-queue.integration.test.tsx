import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ReviewQueue } from './review-queue';

vi.mock('@/services/supabase.service', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  const client = createClient('http://localhost:54321', 'test-anon-key', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (...args) => fetch(...args) },
  });
  return { getSupabaseClient: () => client };
});
// Live subscriptions require a running Supabase instance; HTTP stays real up to fetch.
vi.mock('@/hooks/useRealtime', () => ({ useRealtime: vi.fn() }));

afterEach(() => vi.unstubAllGlobals());

it('reviews, edits twice, reapproves, and cancels through /review and the real BLoC/SDK', async () => {
  const row = {
    id: 'draft-1', contact_id: 'contact-1', status: 'WAITING_FOR_REVIEW',
    generated_content: 'Original message', edited_content: '', user_edited: false,
    updated_at: '2026-12-01T09:30:00.000001+00:00',
    contacts: { full_name: 'Alex', health_score: 80 }, events: null,
  };
  const patches: unknown[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (init?.method === 'PATCH') {
      const version = url.searchParams.get('updated_at');
      if (!url.searchParams.get('status')?.includes(row.status) || (version && version !== `eq.${row.updated_at}`)) {
        return new Response('[]', { headers: { 'Content-Type': 'application/json' } });
      }
      const change = JSON.parse(String(init.body));
      patches.push(change);
      Object.assign(row, change, { updated_at: `2026-12-01T09:30:00.00000${patches.length + 1}+00:00` });
      return new Response(JSON.stringify([{ id: row.id, updated_at: row.updated_at }]), { headers: { 'Content-Type': 'application/json' } });
    }
    const rows = row.status === 'CANCELLED' ? [] : [row];
    return new Response(JSON.stringify(rows), {
      headers: { 'Content-Type': 'application/json', 'Content-Range': `*/${rows.length}` },
    });
  }));

  render(<MemoryRouter initialEntries={['/review']}>
    <Routes><Route path="/review" element={<ReviewQueue />} /></Routes>
  </MemoryRouter>);
  const approve = await screen.findByRole('button', { name: 'Approve' });
  fireEvent.click(approve);
  await waitFor(() => expect(row.status).toBe('APPROVED_WAITING'));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument());

  for (const text of ['First revision', 'Second revision']) {
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/ }));
    await waitFor(() => expect(row.edited_content).toBe(text));
    await waitFor(() => expect(screen.queryByRole('textbox')).not.toBeInTheDocument());
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(row.status).toBe('WAITING_FOR_REVIEW');
  }
  fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
  await waitFor(() => expect(row.status).toBe('APPROVED_WAITING'));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel draft' }));
  expect(await screen.findByText('No drafts yet')).toBeInTheDocument();
  expect(row.status).toBe('CANCELLED');
  expect(patches).toHaveLength(5);
  expect(within(screen.getByText('No drafts yet').parentElement!).getByText(/Generate a draft/)).toBeInTheDocument();
});

it('marks an approved draft as sent and undoes it through /review and the real BLoC/SDK', async () => {
  const row = {
    id: 'draft-1', contact_id: 'contact-1', status: 'APPROVED_WAITING', generated_content: 'Approved message',
    updated_at: '2026-12-01T09:30:00.000001+00:00', contacts: { full_name: 'Alex', health_score: 80 }, events: null,
  };
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const path = new URL(String(input)).pathname;
    if (path.includes('/rpc/')) {
      row.status = path.endsWith('/rpc/mark_draft_sent') ? 'SENT' : 'APPROVED_WAITING';
      return new Response(JSON.stringify(row.id), { headers: { 'Content-Type': 'application/json' } });
    }
    const rows = row.status === 'SENT' ? [] : [row];
    return new Response(JSON.stringify(rows), {
      headers: { 'Content-Type': 'application/json', 'Content-Range': `*/${rows.length}` },
    });
  }));

  render(<MemoryRouter><ReviewQueue /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Mark as sent' }));
  const undo = await screen.findByRole('button', { name: 'Undo' });
  expect(row.status).toBe('SENT');
  await waitFor(() => expect(screen.queryByText('Approved message')).not.toBeInTheDocument());
  fireEvent.click(undo);
  expect(await screen.findByText('Approved message')).toBeInTheDocument();
  expect(row.status).toBe('APPROVED_WAITING');
});
