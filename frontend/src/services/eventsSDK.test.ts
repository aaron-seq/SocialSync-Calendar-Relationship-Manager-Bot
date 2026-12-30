import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventsSDK } from './eventsSDK';

// Exercise the real Supabase query builder against a disposable HTTP fixture.
vi.mock('./supabase.service', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  const client = createClient('http://localhost:54321', 'test-anon-key', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (...args) => fetch(...args) },
  });
  return { getSupabaseClient: () => client };
});
vi.mock('@/utils/telemetry', () => ({
  telemetry: { measure: (_name: string, fn: () => unknown) => fn(), track: vi.fn(), trackError: vi.fn() },
}));

function json(data: unknown, status = 200, headers?: Record<string, string>) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('EventsSDK.getEvents default range', () => {
  it('starts on the last day of a shorter previous month', async () => {
    vi.setSystemTime(new Date(2027, 2, 31, 12));
    const contacts = { full_name: 'Alice', health_score: 80, default_auto_policy: 'ALWAYS_REVIEW' };
    const dates = ['2027-02-27', '2027-02-28', '2027-03-01', '2027-03-02', '2027-03-03', '2028-03-31', '2028-04-01'];
    vi.stubGlobal('fetch', vi.fn(async () => json(
      dates.map(date => ({ id: date, event_date: date, recurrence_rule: 'ONCE', contacts })),
      200,
      { 'Content-Range': `*/${dates.length}` },
    )));

    const result = await EventsSDK.getEvents();

    expect(result.data?.map(event => event.id)).toEqual(['2027-02-28', '2027-03-01', '2027-03-02', '2027-03-03', '2028-03-31']);
  });

  it('pages across multiple keyset pages with count=exact', async () => {
    vi.setSystemTime(new Date(2027, 2, 15, 12));
    const contacts = { full_name: 'Alice', health_score: 80, default_auto_policy: 'ALWAYS_REVIEW' };
    const rows = [
      { id: 'e1', event_date: '2027-04-01', recurrence_rule: 'ONCE', contacts },
      { id: 'e2', event_date: '2027-04-02', recurrence_rule: 'ONCE', contacts },
      { id: 'e3', event_date: '2027-04-03', recurrence_rule: 'ONCE', contacts },
    ];
    const requested: URL[] = [];
    const prefers: (string | null)[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      requested.push(url);
      prefers.push(new Headers(init?.headers).get('prefer'));
      const gt = url.searchParams.get('id')?.replace(/^gt\./, '');
      const remaining = gt ? rows.filter(r => r.id > gt) : rows;
      return json(remaining.slice(0, 2), 200, { 'Content-Range': `*/${remaining.length}` });
    }));

    const result = await EventsSDK.getEvents();

    expect(result.success).toBe(true);
    expect(result.data?.map(event => event.id)).toEqual(['e1', 'e2', 'e3']);
    expect(requested.map(u => u.searchParams.get('id'))).toEqual([null, 'gt.e2']);
    for (const url of requested) expect(url.searchParams.get('order')).toBe('id.asc');
    for (const prefer of prefers) expect(prefer).toContain('count=exact');
  });

  it('fails when the server omits content-range', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json([])));
    const result = await EventsSDK.getEvents();
    expect(result.success).toBe(false);
    expect(result.error?.message).toMatch(/count/i);
  });
});

describe('EventsSDK.deleteEvent', () => {
  let requests: Array<{ method: string; url: URL }>;
  let respond: () => Response;

  beforeEach(() => {
    requests = [];
    respond = () => json([{ id: 'base-uuid' }]);
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({ method: init?.method ?? 'GET', url: new URL(String(input)) });
      return respond();
    }));
  });

  it('deletes the base events row by id and succeeds when exactly one row is removed', async () => {
    const result = await EventsSDK.deleteEvent('base-uuid');

    expect(result).toEqual({ success: true, data: undefined, error: null });
    expect(requests).toHaveLength(1);
    expect(requests[0].method).toBe('DELETE');
    expect(requests[0].url.pathname).toBe('/rest/v1/events');
    expect(requests[0].url.searchParams.get('id')).toBe('eq.base-uuid');
    expect(requests[0].url.searchParams.get('select')).toBe('id');
  });

  it('fails when no row was deleted (already gone or hidden by RLS)', async () => {
    respond = () => json([]);
    const result = await EventsSDK.deleteEvent('base-uuid');

    expect(result.success).toBe(false);
    expect(result.error?.message).toMatch(/not found|already deleted/i);
  });

  it('fails when more than one row was deleted', async () => {
    respond = () => json([{ id: 'a' }, { id: 'b' }]);
    const result = await EventsSDK.deleteEvent('base-uuid');

    expect(result.success).toBe(false);
  });

  it('fails with the database error when the request is rejected', async () => {
    respond = () => json({ message: 'permission denied for table events' }, 403);
    const result = await EventsSDK.deleteEvent('base-uuid');

    expect(result.success).toBe(false);
    expect(result.error?.message).toBe('permission denied for table events');
  });
});
