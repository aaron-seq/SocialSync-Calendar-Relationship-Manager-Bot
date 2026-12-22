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

// -----------------------------------------------------------------------------
// Undo restores what the contact had before the log, even with no log behind it.
// A small stateful fake: one contact row plus its interaction_logs.
// -----------------------------------------------------------------------------

describe('InteractionsSDK log then undo', () => {
  const PRIOR = '2026-11-01T00:00:00+00:00';
  let contactDate: string | null;
  let logs: { id: string; contact_id: string; interaction_type: string; interaction_date: string }[];

  const passesGuard = (orFilter: unknown): boolean => {
    if (orFilter === undefined) return true;
    return String(orFilter).split(',').some(part => {
      if (part === 'last_interaction_date.is.null') return contactDate === null;
      const m = /^last_interaction_date\.(lt|lte)\."(.+)"$/.exec(part);
      if (!m || contactDate === null) return false;
      const [current, bound] = [Date.parse(contactDate), Date.parse(m[2])];
      return m[1] === 'lt' ? current < bound : current <= bound;
    });
  };

  beforeEach(() => {
    contactDate = PRIOR;
    logs = [];
    respond = q => {
      if (isInsert(q)) {
        const input = argOf(q, 'insert') as { interaction_type: string; interaction_date: string };
        const inserted = { id: `log-${logs.length + 1}`, contact_id: 'c1', ...input };
        logs.push(inserted);
        return { data: row(inserted), error: null };
      }
      if (isNewestLookup(q)) {
        const newest = logs
          .filter(l => l.interaction_type !== 'NOTE')
          .sort((a, b) => Date.parse(b.interaction_date) - Date.parse(a.interaction_date))[0];
        return { data: newest ? [{ interaction_date: newest.interaction_date }] : [], error: null };
      }
      if (isDelete(q)) {
        const id = q.calls.find(c => c.method === 'eq' && c.args[0] === 'id')?.args[1];
        const gone = logs.filter(l => l.id === id);
        logs = logs.filter(l => l.id !== id);
        return { data: gone, error: null };
      }
      if (q.table === 'contacts' && has(q, 'update')) {
        if (passesGuard(argOf(q, 'or'))) {
          contactDate = (argOf(q, 'update') as { last_interaction_date: string | null }).last_interaction_date;
        }
        return { data: null, error: null };
      }
      if (q.table === 'contacts') return { data: { last_interaction_date: contactDate }, error: null };
      return { data: null, error: null };
    };
  });

  it('reports the last-contact date from before the log', async () => {
    const result = await InteractionsSDK.log({ contactId: 'c1', interactionType: 'CALL', interactionDate: '2026-12-20T10:00:00.000Z' });
    expect(result.success).toBe(true);
    expect(result.data?.previousLastInteractionDate).toBe(PRIOR);
    expect(contactDate).toBe('2026-12-20T10:00:00.000Z');
  });

  it('restores a date that had no log behind it when the log is undone', async () => {
    const logged = await InteractionsSDK.log({ contactId: 'c1', interactionType: 'CALL', interactionDate: '2026-12-20T10:00:00.000Z' });
    const undone = await InteractionsSDK.remove(logged.data!.id, { restoreTo: logged.data!.previousLastInteractionDate });
    expect(undone.success).toBe(true);
    expect(contactDate).toBe(PRIOR);
  });

  it('restores the newer of the remaining touchpoints and the previous date', async () => {
    logs.push({ id: 'old', contact_id: 'c1', interaction_type: 'MEETING', interaction_date: '2026-11-15T09:00:00.000Z' });
    contactDate = '2026-11-15T09:00:00.000Z';
    const logged = await InteractionsSDK.log({ contactId: 'c1', interactionType: 'CALL', interactionDate: '2026-12-20T10:00:00.000Z' });
    // The previous date is older than the remaining log, so the log wins.
    await InteractionsSDK.remove(logged.data!.id, { restoreTo: PRIOR });
    expect(contactDate).toBe('2026-11-15T09:00:00.000Z');
  });

  it('does not move the date back past a newer value set since the log', async () => {
    const logged = await InteractionsSDK.log({ contactId: 'c1', interactionType: 'CALL', interactionDate: '2026-12-20T10:00:00.000Z' });
    // Something else moved the date on since this log was saved.
    contactDate = '2026-12-21T08:00:00.000Z';
    await InteractionsSDK.remove(logged.data!.id, { restoreTo: logged.data!.previousLastInteractionDate });
    expect(contactDate).toBe('2026-12-21T08:00:00.000Z');
  });

  it('still recomputes from the remaining logs when removed without restoreTo', async () => {
    const logged = await InteractionsSDK.log({ contactId: 'c1', interactionType: 'CALL', interactionDate: '2026-12-20T10:00:00.000Z' });
    await InteractionsSDK.remove(logged.data!.id);
    expect(contactDate).toBeNull();
  });

  it('does not read the contact for a NOTE', async () => {
    const result = await InteractionsSDK.log({ contactId: 'c1', interactionType: 'NOTE', summary: 'Likes jazz' });
    expect(result.data?.previousLastInteractionDate).toBeUndefined();
    expect(queries.some(q => q.table === 'contacts')).toBe(false);
  });

  it('logs normally with an unknown previous date when the contact read fails', async () => {
    const base = respond;
    respond = q => (q.table === 'contacts' && !has(q, 'update') ? { data: null, error: new Error('read failed') } : base(q));
    const result = await InteractionsSDK.log({ contactId: 'c1', interactionType: 'CALL', interactionDate: '2026-12-20T10:00:00.000Z' });
    expect(result.success).toBe(true);
    expect(result.data?.previousLastInteractionDate).toBeUndefined();
    expect(contactDate).toBe('2026-12-20T10:00:00.000Z');
  });
});
