import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountSDK, EXPORT_ID_CHUNK_SIZE, EXPORT_PAGE_SIZE, EXPORT_TABLES } from './accountSDK';
import { getUserId } from './supabase.service';

type Row = Record<string, unknown>;
interface TableState {
  rows: Row[];
  error?: { message: string } | null;
  /** Override the count PostgREST reports, to simulate truncation. */
  count?: number | null;
  /** Simulate a server whose max-rows is lower than the page size asked for. */
  maxRows?: number;
  /** Simulate a page that comes back with neither data nor an error. */
  nullData?: boolean;
  /** Runs after each page is read, to change the table between pages. */
  afterPage?: (page: number) => void;
}

let tables: Record<string, TableState> = {};
const calls: {
  table: string;
  select?: unknown[];
  eq: [string, unknown][];
  in: [string, unknown[]][];
  gt?: [string, string];
  limit?: number;
  order?: unknown[];
}[] = [];

function builder(table: string) {
  const call: (typeof calls)[number] = { table, eq: [], in: [] };
  calls.push(call);
  const chain = {
    select: vi.fn((...args: unknown[]) => { call.select = args; return chain; }),
    eq: vi.fn((column: string, value: unknown) => { call.eq.push([column, value]); return chain; }),
    in: vi.fn((column: string, values: unknown[]) => { call.in.push([column, values]); return chain; }),
    order: vi.fn((...args: unknown[]) => { call.order = args; return chain; }),
    gt: vi.fn((column: string, value: string) => { call.gt = [column, value]; return chain; }),
    limit: vi.fn((n: number) => { call.limit = n; return chain; }),
    then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => {
      const state = tables[table] ?? { rows: [] };
      if (state.error) return Promise.resolve({ data: null, error: state.error, count: null }).then(resolve, reject);
      // Apply the filters the way PostgREST would, so a row the SDK never asks
      // for can't come back.
      const matching = state.rows.filter(
        r => call.eq.every(([c, v]) => r[c] === v) && call.in.every(([c, vs]) => vs.includes(r[c]))
      );
      const { gt } = call;
      const rows = gt ? matching.filter(r => String(r[gt[0]]) > gt[1]) : matching;
      const response = {
        data: state.nullData ? null : rows.slice(0, Math.min(call.limit ?? Infinity, state.maxRows ?? Infinity)),
        error: null,
        // The reported count covers the filtered rows, so rows before the
        // cursor aren't in it.
        count: state.count == null ? (state.count === null ? null : rows.length)
          : state.count - (matching.length - rows.length),
      };
      state.afterPage?.(calls.filter(c => c.table === table).length);
      return Promise.resolve(response).then(resolve, reject);
    },
  };
  return chain;
}

const mockFrom = vi.fn((table: string) => builder(table));
const mockRpc = vi.fn();

vi.mock('./supabase.service', () => ({
  getSupabaseClient: () => ({ from: mockFrom, rpc: mockRpc }),
  getUserId: vi.fn(async () => 'user-1'),
}));

vi.mock('@/utils/telemetry', () => ({
  telemetry: {
    measure: vi.fn((_name: string, fn: () => unknown) => fn()),
    track: vi.fn(),
    trackError: vi.fn(),
  },
}));

/** The id a request starts after, and how many rows it asks for. */
const pageOf = (call: (typeof calls)[number]) => [call.gt?.[1], call.limit];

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

  it('never reads from the views, which only repeat rows from the base tables', async () => {
    await AccountSDK.exportAll();
    const read = mockFrom.mock.calls.map(([t]) => t);
    for (const view of VIEWS) expect(read).not.toContain(view);
    expect(EXPORT_TABLES.map(t => t.table).sort()).toEqual([...BASE_TABLES].sort());
  });

  it('asks for an exact row count with every page', async () => {
    await AccountSDK.exportAll();
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) expect(call.select).toEqual(['*', { count: 'exact' }]);
  });

  it('covers every table that database/schema.sql defines', () => {
    const schema = readFileSync(path.resolve(__dirname, '../../../database/schema.sql'), 'utf8');
    const defined = [...schema.matchAll(/^\s*create table (?:if not exists )?(?:public\.)?(\w+)/gim)].map(m => m[1]);
    expect(defined.length).toBeGreaterThan(0);
    expect(BASE_TABLES).toEqual(defined.sort());
  });

  it('neither skips nor repeats a row when the table changes between pages', async () => {
    const row = (id: string) => ({ id, user_id: 'user-1' });
    const ids = Array.from({ length: 1005 }, (_, i) => `a${String(i).padStart(5, '0')}`);
    const state: TableState = {
      rows: ids.map(row),
      // One row already read goes away and another is added at the end: the
      // total stays the same, so a count alone can't notice the shift.
      afterPage: page => {
        if (page === 1) state.rows = [...state.rows.slice(1), row('z')];
      },
    };
    tables.user_assets = state;

    const result = await AccountSDK.exportAll();

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.assets.map(r => r.id)).toEqual([...ids, 'z']);
  });

  const CONTACT_TABLES = ['events', 'interaction_logs', 'message_queue'];

  it('filters by the signed-in user where the table has a user_id column', async () => {
    await AccountSDK.exportAll();
    for (const table of ['contacts', 'user_assets', 'user_preferences']) {
      const tableCalls = calls.filter(c => c.table === table);
      expect(tableCalls.length).toBeGreaterThan(0);
      for (const call of tableCalls) expect(call.eq).toContainEqual(['user_id', 'user-1']);
    }
  });

  it("filters the other tables by the user's own contact ids, not by RLS alone", async () => {
    await AccountSDK.exportAll();
    for (const table of CONTACT_TABLES) {
      const tableCalls = calls.filter(c => c.table === table);
      expect(tableCalls.length).toBeGreaterThan(0);
      for (const call of tableCalls) {
        expect(call.in).toEqual([['contact_id', ['c1']]]);
        expect(call.order).toEqual(['id', { ascending: true }]);
      }
    }
  });

  it("never requests rows for another user's contacts, so they can't appear", async () => {
    tables.contacts.rows.push({ id: 'c2', user_id: 'user-2', full_name: 'Not mine' });
    for (const table of CONTACT_TABLES) tables[table].rows.push({ id: `${table}-x`, contact_id: 'c2' });

    const result = await AccountSDK.exportAll();

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.contacts.map(c => c.id)).toEqual(['c1']);
    expect(result.data.events.map(r => r.id)).toEqual(['e1']);
    expect(result.data.interactions.map(r => r.id)).toEqual(['i1']);
    expect(result.data.drafts.map(r => r.id)).toEqual(['m1']);
    for (const call of calls.filter(c => CONTACT_TABLES.includes(c.table))) {
      expect(call.in.flatMap(([, ids]) => ids)).not.toContain('c2');
    }
  });

  it('returns empty contact-scoped tables without querying them when there are no contacts', async () => {
    tables.contacts = { rows: [] };

    const result = await AccountSDK.exportAll();

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toMatchObject({ contacts: [], events: [], interactions: [], drafts: [] });
    expect(calls.filter(c => CONTACT_TABLES.includes(c.table))).toEqual([]);
  });

  it('asks for contact ids in chunks and combines the results', async () => {
    const n = 2 * EXPORT_ID_CHUNK_SIZE + 50;
    const ids = Array.from({ length: n }, (_, i) => `c${String(i).padStart(5, '0')}`);
    tables.contacts = { rows: ids.map(id => ({ id, user_id: 'user-1' })) };
    tables.events = { rows: ids.map(id => ({ id: `e-${id}`, contact_id: id })) };

    const result = await AccountSDK.exportAll();

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.events).toEqual(tables.events.rows);
    const eventCalls = calls.filter(c => c.table === 'events');
    expect(eventCalls.map(c => c.in)).toEqual([
      [['contact_id', ids.slice(0, EXPORT_ID_CHUNK_SIZE)]],
      [['contact_id', ids.slice(EXPORT_ID_CHUNK_SIZE, 2 * EXPORT_ID_CHUNK_SIZE)]],
      [['contact_id', ids.slice(2 * EXPORT_ID_CHUNK_SIZE)]],
    ]);
    for (const call of eventCalls) expect(pageOf(call)).toEqual([undefined, EXPORT_PAGE_SIZE]);
  });

  it('pages within a chunk of contact ids', async () => {
    tables.events = {
      rows: Array.from({ length: 1200 }, (_, i) => ({ id: `e${String(i).padStart(5, '0')}`, contact_id: 'c1' })),
      maxRows: 500,
    };

    const result = await AccountSDK.exportAll();

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.events).toHaveLength(1200);
    const eventCalls = calls.filter(c => c.table === 'events');
    expect(eventCalls.map(pageOf)).toEqual([
      [undefined, EXPORT_PAGE_SIZE],
      ['e00499', EXPORT_PAGE_SIZE],
      ['e00999', EXPORT_PAGE_SIZE],
    ]);
    for (const call of eventCalls) expect(call.in).toEqual([['contact_id', ['c1']]]);
  });

  it('checks the row count of each chunk', async () => {
    tables.interaction_logs = { rows: [{ id: 'i1', contact_id: 'c1' }], count: 2 };

    const result = await AccountSDK.exportAll();

    expect(result.success).toBe(false);
    expect(result.error?.message).toMatch(/interaction_logs: got 1 of 2/);
  });

  it('pages past the PostgREST row cap in a stable order', async () => {
    const many = Array.from({ length: EXPORT_PAGE_SIZE + 5 }, (_, i) => ({
      id: `c${String(i).padStart(5, '0')}`,
      user_id: 'user-1',
    }));
    tables.contacts = { rows: many };

    const result = await AccountSDK.exportAll();

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.contacts).toHaveLength(EXPORT_PAGE_SIZE + 5);
    const contactCalls = calls.filter(c => c.table === 'contacts');
    expect(contactCalls.map(pageOf)).toEqual([
      [undefined, EXPORT_PAGE_SIZE],
      ['c00999', EXPORT_PAGE_SIZE],
    ]);
    for (const call of contactCalls) expect(call.order).toEqual(['id', { ascending: true }]);
  });

  const userRows = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ id: `a${String(i).padStart(5, '0')}`, user_id: 'user-1' }));

  it('keeps paging when the server caps pages below the page size', async () => {
    tables.user_assets = { rows: userRows(1200), maxRows: 500 };

    const result = await AccountSDK.exportAll();

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.assets).toEqual(tables.user_assets.rows);
    expect(calls.filter(c => c.table === 'user_assets').map(pageOf)).toEqual([
      [undefined, EXPORT_PAGE_SIZE],
      ['a00499', EXPORT_PAGE_SIZE],
      ['a00999', EXPORT_PAGE_SIZE],
    ]);
  });

  it('stops once the reported count is reached when rows fill whole pages', async () => {
    tables.user_assets = { rows: userRows(2 * EXPORT_PAGE_SIZE) };

    const result = await AccountSDK.exportAll();

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.assets).toHaveLength(2 * EXPORT_PAGE_SIZE);
    expect(calls.filter(c => c.table === 'user_assets').map(pageOf)).toEqual([
      [undefined, EXPORT_PAGE_SIZE],
      ['a00999', EXPORT_PAGE_SIZE],
    ]);
  });

  it('stops at an empty page and fails if the count was not reached', async () => {
    tables.user_assets = { rows: userRows(3), count: 5 };

    const result = await AccountSDK.exportAll();

    expect(result.success).toBe(false);
    expect(result.error?.message).toMatch(/user_assets: got 3 of 5/);
    expect(calls.filter(c => c.table === 'user_assets').map(pageOf)).toEqual([
      [undefined, EXPORT_PAGE_SIZE],
      ['a00002', EXPORT_PAGE_SIZE],
    ]);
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

  it('fails when the server does not report a row count', async () => {
    tables.user_assets = { rows: [{ id: 'a1', user_id: 'user-1' }], count: null };

    const result = await AccountSDK.exportAll();

    expect(result.success).toBe(false);
    expect(result.data).toBeNull();
    expect(result.error?.message).toMatch(/user_assets.*count/);
  });

  it('fails when a page comes back with no data and no error', async () => {
    tables.user_preferences = { rows: [{ id: 'p1', user_id: 'user-1' }], nullData: true };

    const result = await AccountSDK.exportAll();

    expect(result.success).toBe(false);
    expect(result.data).toBeNull();
    expect(result.error?.message).toMatch(/user_preferences.*no data/);
  });

  it('fails without reading anything when looking up the user throws', async () => {
    vi.mocked(getUserId).mockRejectedValueOnce(new Error('session expired'));

    const result = await AccountSDK.exportAll();

    expect(result.success).toBe(false);
    expect(result.data).toBeNull();
    expect(result.error?.message).toBe('session expired');
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('fails without reading anything when nobody is signed in', async () => {
    vi.mocked(getUserId).mockResolvedValueOnce(null);

    const result = await AccountSDK.exportAll();

    expect(result.success).toBe(false);
    expect(mockFrom).not.toHaveBeenCalled();
  });
});

describe('AccountSDK.deleteAll', () => {
  beforeEach(() => vi.clearAllMocks());

  it('calls delete_my_data once, without saying whose data', async () => {
    mockRpc.mockResolvedValue({ data: 'user-1', error: null });
    expect(await AccountSDK.deleteAll()).toEqual({ success: true, data: null, error: null });
    expect(mockRpc.mock.calls).toEqual([['delete_my_data']]);
  });

  it('says nothing was deleted when the database refuses', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { code: '57014', message: 'statement timeout' } });
    const result = await AccountSDK.deleteAll();
    expect(result.success).toBe(false);
    expect(result.error?.message).toMatch(/^Nothing was deleted.*statement timeout/);
  });

  // postgrest-js reports an empty 404, which a proxy can send, as a success.
  it.each([
    ['no answer came back', { data: null, error: { code: '', message: 'TypeError: Failed to fetch' } }],
    ['the answer is empty', { data: null, error: null }],
    ['the answer is for someone else', { data: 'user-2', error: null }],
  ])('does not claim to know the outcome when %s', async (_name, response) => {
    mockRpc.mockResolvedValue(response);
    const result = await AccountSDK.deleteAll();
    expect(result.success).toBe(false);
    expect(result.error?.message).not.toMatch(/nothing was deleted/i);
    expect(result.error?.message).toMatch(/may or may not have been deleted/i);
  });

  it.each([
    ['nobody is signed in', () => vi.mocked(getUserId).mockResolvedValueOnce(null)],
    ['the session cannot be read', () => vi.mocked(getUserId).mockRejectedValueOnce(new Error('offline'))],
  ])('sends nothing when %s', async (_name, arrange) => {
    arrange();
    const result = await AccountSDK.deleteAll();
    expect(result.error?.message).toMatch(/^Nothing was deleted/);
    expect(mockRpc).not.toHaveBeenCalled();
  });
});
