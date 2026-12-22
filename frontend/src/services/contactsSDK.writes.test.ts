import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContactsSDK } from './contactsSDK';
import { getUserId } from './supabase.service';

// Exercise the real Supabase query builder against a disposable HTTP fixture.
vi.mock('./supabase.service', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  const client = createClient('http://localhost:54321', 'test-anon-key', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (...args) => fetch(...args) },
  });
  return { getSupabaseClient: () => client, getUserId: vi.fn(async () => 'user-1') };
});
vi.mock('@/utils/telemetry', () => ({
  telemetry: { measure: (_name: string, fn: () => unknown) => fn(), track: vi.fn(), trackError: vi.fn() },
}));

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}

const row = { id: 'c1', user_id: 'user-1', full_name: 'Alex Kim', intimacy_level: 5, health_score: 50 };

let requests: { method: string; url: URL; body: Record<string, unknown> | null }[];
let respond: () => Response;

beforeEach(() => {
  requests = [];
  respond = () => json(row);
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({
      method: init?.method ?? 'GET',
      url: new URL(String(input)),
      body: init?.body ? JSON.parse(String(init.body)) : null,
    });
    return respond();
  }));
});

afterEach(() => vi.unstubAllGlobals());

describe('ContactsSDK.createContact', () => {
  it('inserts the row with the signed-in user id', async () => {
    const result = await ContactsSDK.createContact({ fullName: 'Alex Kim', userId: 'someone-else' });
    expect(result.success).toBe(true);
    expect(requests).toHaveLength(1);
    expect(requests[0].method).toBe('POST');
    expect(requests[0].body).toEqual({ full_name: 'Alex Kim', user_id: 'user-1' });
  });

  it('sends nothing when nobody is signed in', async () => {
    vi.mocked(getUserId).mockResolvedValueOnce(null);
    const result = await ContactsSDK.createContact({ fullName: 'Alex Kim' });
    expect(result.success).toBe(false);
    expect(requests).toHaveLength(0);
  });
});

describe('ContactsSDK.updateContact', () => {
  it('clears blanked fields and leaves out the ones the caller did not give', async () => {
    const result = await ContactsSDK.updateContact('c1', { nickname: '', notes: '', phoneNumber: '+1 555-0100', email: undefined });
    expect(result.success).toBe(true);
    expect(requests[0].method).toBe('PATCH');
    expect(requests[0].url.searchParams.get('id')).toBe('eq.c1');
    expect(requests[0].body).toEqual({
      nickname: null, notes: null, phone_number: '+1 555-0100', updated_at: expect.any(String),
    });
  });

  it('fails when no row was updated', async () => {
    respond = () => json({ code: 'PGRST116', message: 'Cannot coerce the result to a single JSON object' }, 406);
    const result = await ContactsSDK.updateContact('gone', { fullName: 'Alex' });
    expect(result.success).toBe(false);
  });
});

describe('ContactsSDK.deleteContact', () => {
  it('deletes by id, asks for the deleted id back and succeeds when one row went', async () => {
    respond = () => json([{ id: 'c1' }]);
    const result = await ContactsSDK.deleteContact('c1');
    expect(result).toEqual({ success: true, data: undefined, error: null });
    expect(requests).toHaveLength(1);
    expect(requests[0].method).toBe('DELETE');
    expect(requests[0].url.pathname).toBe('/rest/v1/contacts');
    expect(requests[0].url.searchParams.get('id')).toBe('eq.c1');
    expect(requests[0].url.searchParams.get('select')).toBe('id');
  });

  it('fails when no row was deleted (already gone or hidden by RLS)', async () => {
    respond = () => json([]);
    const result = await ContactsSDK.deleteContact('c1');
    expect(result.success).toBe(false);
    expect(result.error?.message).toMatch(/not found/i);
  });

  it('fails with the database error when the request is rejected', async () => {
    respond = () => json({ message: 'permission denied for table contacts' }, 403);
    const result = await ContactsSDK.deleteContact('c1');
    expect(result.success).toBe(false);
    expect(result.error?.message).toBe('permission denied for table contacts');
  });
});
