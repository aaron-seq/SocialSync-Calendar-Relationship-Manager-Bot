import { describe, it, expect, vi, beforeEach } from 'vitest';
import { InteractionNotSyncedError, InteractionsSDK } from '@/services/interactionsSDK';

// -----------------------------------------------------------------------------
// A small fake of the PostgREST query builder. Every from() call records the
// chain of calls made on it; `respond` decides what the awaited chain returns.
// -----------------------------------------------------------------------------

interface Call { method: string; args: unknown[] }
interface Query { table: string; calls: Call[] }
type Result = { data: unknown; error: unknown };

const queries: Query[] = [];
let respond: (q: Query) => Result = () => ({ data: null, error: null });

function has(q: Query, method: string, ...args: unknown[]): boolean {
  return q.calls.some(c => c.method === method && args.every((a, i) => Object.is(c.args[i], a) || JSON.stringify(c.args[i]) === JSON.stringify(a)));
}
function argOf(q: Query, method: string): unknown {
  return q.calls.find(c => c.method === method)?.args[0];
}

function builder(table: string) {
  const q: Query = { table, calls: [] };
  queries.push(q);
  const chain: Record<string, unknown> = {};
  for (const method of ['select', 'insert', 'update', 'delete', 'eq', 'neq', 'or', 'order', 'limit', 'single']) {
    chain[method] = (...args: unknown[]) => {
      q.calls.push({ method, args });
      return chain;
    };
  }
  chain.then = (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) =>
    Promise.resolve().then(() => respond(q)).then(resolve, reject);
  return chain;
}

vi.mock('./supabase.service', () => ({
  getSupabaseClient: () => ({ from: (table: string) => builder(table) }),
}));

vi.mock('@/utils/telemetry', () => ({
  telemetry: {
    measure: vi.fn((_name: string, fn: () => unknown) => fn()),
    track: vi.fn(),
    trackError: vi.fn(),
  },
}));

const isInsert = (q: Query) => q.table === 'interaction_logs' && has(q, 'insert');
const isNewestLookup = (q: Query) => q.table === 'interaction_logs' && has(q, 'select', 'interaction_date');
const isDelete = (q: Query) => q.table === 'interaction_logs' && has(q, 'delete');
const contactUpdates = () => queries.filter(q => q.table === 'contacts' && has(q, 'update'));

const row = (over: Record<string, unknown> = {}) => ({
  id: 'log-1',
  contact_id: 'c1',
  interaction_type: 'MESSAGE_SENT',
  platform: 'WHATSAPP',
  summary: null,
  interaction_date: '2026-06-15T12:00:00.000Z',
  created_at: '2026-06-15T12:00:00.000Z',
  ...over,
});

beforeEach(() => {
  queries.length = 0;
  respond = () => ({ data: null, error: null });
});

describe('InteractionsSDK.list', () => {
  it('reads the newest 10 logs for one contact by default', async () => {
    respond = () => ({ data: [row(), row({ id: 'log-0', interaction_type: 'NOTE', summary: 'Asked about the move' })], error: null });

    const result = await InteractionsSDK.list('c1');

    expect(result.success).toBe(true);
    expect(result.data).toEqual([
      expect.objectContaining({ id: 'log-1', contactId: 'c1', interactionType: 'MESSAGE_SENT', platform: 'WHATSAPP' }),
      expect.objectContaining({ id: 'log-0', interactionType: 'NOTE', summary: 'Asked about the move' }),
    ]);
    const [q] = queries;
    expect(q.table).toBe('interaction_logs');
    expect(has(q, 'eq', 'contact_id', 'c1')).toBe(true);
    expect(has(q, 'order', 'interaction_date', { ascending: false })).toBe(true);
    expect(has(q, 'limit', 10)).toBe(true);
  });

  it('honours a custom limit and reports errors', async () => {
    respond = () => ({ data: null, error: new Error('boom') });
    const result = await InteractionsSDK.list('c1', 3);
    expect(result.success).toBe(false);
    expect(result.error?.message).toBe('boom');
    expect(has(queries[0], 'limit', 3)).toBe(true);
  });
});

describe('InteractionsSDK.log', () => {
  it('inserts the log and moves last_interaction_date to the newest touchpoint', async () => {
    respond = q => {
      if (isInsert(q)) return { data: row(), error: null };
      if (isNewestLookup(q)) return { data: [{ interaction_date: '2026-06-15T12:00:00.000Z' }], error: null };
      return { data: null, error: null };
    };

    const result = await InteractionsSDK.log({
      contactId: 'c1',
      interactionType: 'MESSAGE_SENT',
      platform: 'WHATSAPP',
      summary: '  caught up  ',
      interactionDate: new Date('2026-06-15T12:00:00.000Z'),
    });

    expect(result.success).toBe(true);
    expect(result.data?.id).toBe('log-1');
    expect(argOf(queries.find(isInsert)!, 'insert')).toEqual({
      contact_id: 'c1',
      interaction_type: 'MESSAGE_SENT',
      platform: 'WHATSAPP',
      summary: 'caught up',
      interaction_date: '2026-06-15T12:00:00.000Z',
    });

    const lookup = queries.find(isNewestLookup)!;
    expect(has(lookup, 'eq', 'contact_id', 'c1')).toBe(true);
    expect(has(lookup, 'neq', 'interaction_type', 'NOTE')).toBe(true);
    expect(has(lookup, 'limit', 1)).toBe(true);

    const [update] = contactUpdates();
    expect(argOf(update, 'update')).toEqual({ last_interaction_date: '2026-06-15T12:00:00.000Z' });
    expect(has(update, 'eq', 'id', 'c1')).toBe(true);
    // Guard: only ever moves the date forward.
    expect(argOf(update, 'or')).toBe('last_interaction_date.is.null,last_interaction_date.lt."2026-06-15T12:00:00.000Z"');
  });

  it('defaults the date to now and stores empty notes as null', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-01T08:30:00.000Z'));
    respond = q => (isInsert(q) ? { data: row(), error: null } : { data: [], error: null });

    await InteractionsSDK.log({ contactId: 'c1', interactionType: 'CALL', summary: '   ' });

    expect(argOf(queries.find(isInsert)!, 'insert')).toEqual(expect.objectContaining({
      interaction_type: 'CALL',
      platform: null,
      summary: null,
      interaction_date: '2026-07-01T08:30:00.000Z',
    }));
    vi.useRealTimers();
  });

  it('does not move the date back for a back-dated log', async () => {
    respond = q => {
      if (isInsert(q)) return { data: row({ interaction_date: '2026-05-01T12:00:00.000Z' }), error: null };
      // A later touchpoint already exists, so it stays the newest.
      if (isNewestLookup(q)) return { data: [{ interaction_date: '2026-06-10T12:00:00.000Z' }], error: null };
      return { data: null, error: null };
    };

    const result = await InteractionsSDK.log({
      contactId: 'c1',
      interactionType: 'MEETING',
      interactionDate: '2026-05-01T12:00:00.000Z',
    });

    expect(result.success).toBe(true);
    const [update] = contactUpdates();
    expect(argOf(update, 'update')).toEqual({ last_interaction_date: '2026-06-10T12:00:00.000Z' });
    expect(argOf(update, 'or')).toContain('last_interaction_date.lt."2026-06-10T12:00:00.000Z"');
  });

  it('does not count a NOTE as a touchpoint', async () => {
    respond = q => (isInsert(q) ? { data: row({ interaction_type: 'NOTE' }), error: null } : { data: null, error: null });

    const result = await InteractionsSDK.log({ contactId: 'c1', interactionType: 'NOTE', summary: 'Likes jazz' });

    expect(result.success).toBe(true);
    expect(queries.some(isNewestLookup)).toBe(false);
    expect(contactUpdates()).toHaveLength(0);
  });

  it('fails without touching the contact when the insert fails', async () => {
    respond = q => (isInsert(q) ? { data: null, error: new Error('rls') } : { data: null, error: null });
    const result = await InteractionsSDK.log({ contactId: 'c1', interactionType: 'CALL' });
    expect(result.success).toBe(false);
    expect(contactUpdates()).toHaveLength(0);
  });

  it('removes the new log again when the contact cannot be updated', async () => {
    respond = q => {
      if (isInsert(q)) return { data: row({ id: 'log-9' }), error: null };
      if (isNewestLookup(q)) return { data: [{ interaction_date: '2026-06-15T12:00:00.000Z' }], error: null };
      if (q.table === 'contacts') return { data: null, error: new Error('update failed') };
      return { data: null, error: null };
    };

    const result = await InteractionsSDK.log({ contactId: 'c1', interactionType: 'CALL' });

    expect(result.success).toBe(false);
    expect(result.error?.message).toBe('update failed');
    const rollback = queries.find(isDelete)!;
    expect(has(rollback, 'eq', 'id', 'log-9')).toBe(true);
  });

  it('says the log was kept when the rollback delete also fails', async () => {
    respond = q => {
      if (isInsert(q)) return { data: row({ id: 'log-9' }), error: null };
      if (isNewestLookup(q)) return { data: [{ interaction_date: '2026-06-15T12:00:00.000Z' }], error: null };
      if (q.table === 'contacts') return { data: null, error: new Error('update failed') };
      if (isDelete(q)) return { data: null, error: new Error('delete failed') };
      return { data: null, error: null };
    };

    const result = await InteractionsSDK.log({ contactId: 'c1', interactionType: 'CALL' });

    expect(result.success).toBe(false);
    expect(result.error).toBeInstanceOf(InteractionNotSyncedError);
    expect(result.error?.message).toBe("The contact log was saved, but the contact's last-contact date was not updated.");
    expect((result.error as InteractionNotSyncedError).logId).toBe('log-9');
    expect((result.error as InteractionNotSyncedError).contactId).toBe('c1');
  });

  it('removes the new log again when the newest-touchpoint lookup fails', async () => {
    respond = q => {
      if (isInsert(q)) return { data: row({ id: 'log-9' }), error: null };
      if (isNewestLookup(q)) return { data: null, error: new Error('lookup failed') };
      return { data: null, error: null };
    };

    const result = await InteractionsSDK.log({ contactId: 'c1', interactionType: 'CALL' });

    expect(result.success).toBe(false);
    expect(result.error?.message).toBe('lookup failed');
    expect(has(queries.find(isDelete)!, 'eq', 'id', 'log-9')).toBe(true);
    expect(contactUpdates()).toHaveLength(0);
  });
});

describe('InteractionsSDK.remove', () => {
  it('deletes the log and recomputes the date from the previous touchpoint', async () => {
    respond = q => {
      if (isDelete(q)) return { data: [{ contact_id: 'c1', interaction_type: 'CALL' }], error: null };
      if (isNewestLookup(q)) return { data: [{ interaction_date: '2026-06-01T09:00:00.000Z' }], error: null };
      return { data: null, error: null };
    };

    const result = await InteractionsSDK.remove('log-1');

    expect(result.success).toBe(true);
    expect(has(queries.find(isDelete)!, 'eq', 'id', 'log-1')).toBe(true);
    const [update] = contactUpdates();
    expect(argOf(update, 'update')).toEqual({ last_interaction_date: '2026-06-01T09:00:00.000Z' });
    expect(has(update, 'eq', 'id', 'c1')).toBe(true);
    expect(argOf(update, 'or')).toBeUndefined();
  });

  it('clears the date when no touchpoint is left', async () => {
    respond = q => {
      if (isDelete(q)) return { data: [{ contact_id: 'c1', interaction_type: 'MESSAGE_SENT' }], error: null };
      if (isNewestLookup(q)) return { data: [], error: null };
      return { data: null, error: null };
    };

    await InteractionsSDK.remove('log-1');

    expect(argOf(contactUpdates()[0], 'update')).toEqual({ last_interaction_date: null });
  });

  it('leaves the date alone when a NOTE is removed', async () => {
    respond = q => (isDelete(q) ? { data: [{ contact_id: 'c1', interaction_type: 'NOTE' }], error: null } : { data: null, error: null });
    const result = await InteractionsSDK.remove('log-1');
    expect(result.success).toBe(true);
    expect(contactUpdates()).toHaveLength(0);
  });

  it('fails when the delete fails, without touching the contact', async () => {
    respond = q => (isDelete(q) ? { data: null, error: new Error('rls') } : { data: null, error: null });
    const result = await InteractionsSDK.remove('log-1');
    expect(result.success).toBe(false);
    expect(result.error?.message).toBe('rls');
    expect(queries.some(isNewestLookup)).toBe(false);
    expect(contactUpdates()).toHaveLength(0);
  });

  it('fails when the newest-touchpoint lookup fails', async () => {
    respond = q => {
      if (isDelete(q)) return { data: [{ contact_id: 'c1', interaction_type: 'CALL' }], error: null };
      if (isNewestLookup(q)) return { data: null, error: new Error('lookup failed') };
      return { data: null, error: null };
    };
    const result = await InteractionsSDK.remove('log-1');
    expect(result.success).toBe(false);
    expect(result.error?.message).toBe('lookup failed');
    expect(contactUpdates()).toHaveLength(0);
  });

  it('fails when the contact cannot be updated', async () => {
    respond = q => {
      if (isDelete(q)) return { data: [{ contact_id: 'c1', interaction_type: 'CALL' }], error: null };
      if (isNewestLookup(q)) return { data: [{ interaction_date: '2026-06-01T09:00:00.000Z' }], error: null };
      if (q.table === 'contacts') return { data: null, error: new Error('update failed') };
      return { data: null, error: null };
    };
    const result = await InteractionsSDK.remove('log-1');
    expect(result.success).toBe(false);
    expect(result.error?.message).toBe('update failed');
    expect(contactUpdates()).toHaveLength(1);
  });

  it('fails when no row was deleted', async () => {
    respond = () => ({ data: [], error: null });
    const result = await InteractionsSDK.remove('missing');
    expect(result.success).toBe(false);
    expect(result.error?.message).toMatch(/not found/i);
    expect(contactUpdates()).toHaveLength(0);
  });
});
