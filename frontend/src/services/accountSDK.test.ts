import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountSDK, EXPORT_PAGE_SIZE, EXPORT_TABLES } from './accountSDK';
import { getUserId } from './supabase.service';

type Row = Record<string, unknown>;
interface TableState {
  rows: Row[];
  error?: { message: string } | null;
  /** Override the count PostgREST reports, to simulate truncation. */
  count?: number | null;
}

let tables: Record<string, TableState> = {};
const calls: { table: string; select?: unknown[]; eq: unknown[][]; range?: [number, number]; order?: unknown[] }[] = [];

function builder(table: string) {
  const call: (typeof calls)[number] = { table, eq: [] };
  calls.push(call);
  const chain = {
    select: vi.fn((...args: unknown[]) => { call.select = args; return chain; }),
    eq: vi.fn((...args: unknown[]) => { call.eq.push(args); return chain; }),
    order: vi.fn((...args: unknown[]) => { call.order = args; return chain; }),
    range: vi.fn((from: number, to: number) => { call.range = [from, to]; return chain; }),
    then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => {
      const state = tables[table] ?? { rows: [] };
      if (state.error) return Promise.resolve({ data: null, error: state.error, count: null }).then(resolve, reject);
      const [from, to] = call.range ?? [0, state.rows.length - 1];
      return Promise.resolve({
        data: state.rows.slice(from, to + 1),
        error: null,
        count: state.count === undefined ? state.rows.length : state.count,
      }).then(resolve, reject);
    },
  };
  return chain;
}

const mockFrom = vi.fn((table: string) => builder(table));

vi.mock('./supabase.service', () => ({
  getSupabaseClient: () => ({ from: mockFrom }),
  getUserId: vi.fn(async () => 'user-1'),
}));

vi.mock('@/utils/telemetry', () => ({
  telemetry: {
    measure: vi.fn((_name: string, fn: () => unknown) => fn()),
    track: vi.fn(),
    trackError: vi.fn(),
  },
}));

const BASE_TABLES = ['contacts', 'events', 'interaction_logs', 'message_queue', 'user_assets', 'user_preferences'];
const VIEWS = ['upcoming_events_with_contacts', 'pending_review_messages', 'contact_health_dashboard'];

describe('AccountSDK.exportAll', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    calls.length = 0;
    tables = {
      contacts: { rows: [{ id: 'c1', user_id: 'user-1', full_name: 'Alex' }] },
      events: { rows: [{ id: 'e1', contact_id: 'c1' }] },
      interaction_logs: { rows: [{ id: 'i1', contact_id: 'c1' }] },
      message_queue: { rows: [{ id: 'm1', contact_id: 'c1' }] },
      user_assets: { rows: [{ id: 'a1', user_id: 'user-1' }] },
      user_preferences: { rows: [{ id: 'p1', user_id: 'user-1' }] },
    };
  });

  it('reads every base table and returns a versioned export', async () => {
    const result = await AccountSDK.exportAll();

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toMatchObject({
      format: 'socialsync-export',
      version: 1,
      contacts: tables.contacts.rows,
      events: tables.events.rows,
      interactions: tables.interaction_logs.rows,
      drafts: tables.message_queue.rows,
      assets: tables.user_assets.rows,
      preferences: tables.user_preferences.rows,
    });
    expect(new Date(result.data.exportedAt).toISOString()).toBe(result.data.exportedAt);
    expect(new Set(calls.map(c => c.table))).toEqual(new Set(BASE_TABLES));
  });

  it('never reads from the views, which skip row level security', async () => {
    await AccountSDK.exportAll();
    const read = mockFrom.mock.calls.map(([t]) => t);
    for (const view of VIEWS) expect(read).not.toContain(view);
    expect(EXPORT_TABLES.map(t => t.table).sort()).toEqual([...BASE_TABLES].sort());
  });

  it('filters by the signed-in user where the table has a user_id column', async () => {
    await AccountSDK.exportAll();
    for (const table of ['contacts', 'user_assets', 'user_preferences']) {
      for (const call of calls.filter(c => c.table === table)) {
        expect(call.eq).toContainEqual(['user_id', 'user-1']);
      }
    }
    for (const table of ['events', 'interaction_logs', 'message_queue']) {
      for (const call of calls.filter(c => c.table === table)) {
        expect(call.eq).toEqual([]);
      }
    }
  });

  it('pages past the PostgREST row cap in a stable order', async () => {
    const many = Array.from({ length: EXPORT_PAGE_SIZE + 5 }, (_, i) => ({ id: `c${String(i).padStart(5, '0')}` }));
    tables.contacts = { rows: many };

    const result = await AccountSDK.exportAll();

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.contacts).toHaveLength(EXPORT_PAGE_SIZE + 5);
    const contactCalls = calls.filter(c => c.table === 'contacts');
    expect(contactCalls.map(c => c.range)).toEqual([
      [0, EXPORT_PAGE_SIZE - 1],
      [EXPORT_PAGE_SIZE, 2 * EXPORT_PAGE_SIZE - 1],
    ]);
    for (const call of contactCalls) expect(call.order).toEqual(['id', { ascending: true }]);
  });

  it.each(BASE_TABLES)('fails the whole export when reading %s fails', async table => {
    tables[table] = { rows: [], error: { message: `${table} unavailable` } };

    const result = await AccountSDK.exportAll();

    expect(result.success).toBe(false);
    expect(result.data).toBeNull();
    expect(result.error?.message).toContain(`${table} unavailable`);
  });

  it('fails when the rows read do not match the count the server reports', async () => {
    tables.events = { rows: [{ id: 'e1' }], count: 3 };

    const result = await AccountSDK.exportAll();

    expect(result.success).toBe(false);
    expect(result.error?.message).toMatch(/events/);
  });

  it('fails without reading anything when nobody is signed in', async () => {
    vi.mocked(getUserId).mockResolvedValueOnce(null);

    const result = await AccountSDK.exportAll();

    expect(result.success).toBe(false);
    expect(mockFrom).not.toHaveBeenCalled();
  });
});
