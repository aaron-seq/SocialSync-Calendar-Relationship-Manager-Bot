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
  for (const method of ['select', 'insert', 'update', 'delete', 'eq', 'neq', 'is', 'or', 'order', 'limit', 'single', 'maybeSingle']) {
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
    // Newest first; logs with the same date fall back to when they were saved.
    expect(q.calls.filter(c => c.method === 'order').map(c => c.args)).toEqual([
      ['interaction_date', { ascending: false }],
      ['created_at', { ascending: false }],
    ]);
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
    expect(has(lookup, 'order', 'interaction_date', { ascending: false })).toBe(true);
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

// -----------------------------------------------------------------------------
// remove() and undo, against a small stateful fake: one contact row (its
// last-contact date) plus its interaction_logs.
// -----------------------------------------------------------------------------

interface LogRow {
  id: string; contact_id: string; interaction_type: string; interaction_date: string;
  /** Absent in a project without migration 0002. */
  previous_last_interaction_date?: string | null;
}

const eqOf = (q: Query, column: string) => q.calls.find(c => c.method === 'eq' && c.args[0] === column)?.args[1];
const isLogUpdate = (q: Query) => q.table === 'interaction_logs' && has(q, 'update');
const isLogRead = (q: Query) => q.table === 'interaction_logs' && !isInsert(q) && !isDelete(q) && !isNewestLookup(q) && !isLogUpdate(q);
const isContactRead = (q: Query) => q.table === 'contacts' && !has(q, 'update');

let contactDate: string | null;
let logs: LogRow[];
/** Return an error to make a request fail; may also change the state first. */
let failOn: (q: Query) => Error | undefined;

const touch = (id: string, interaction_date: string, interaction_type = 'CALL'): LogRow =>
  ({ id, contact_id: 'c1', interaction_type, interaction_date });

function matchesContact(q: Query): boolean {
  if (has(q, 'is', 'last_interaction_date', null)) return contactDate === null;
  const expected = eqOf(q, 'last_interaction_date');
  if (expected !== undefined) return contactDate !== null && Date.parse(contactDate) === Date.parse(String(expected));
  const orFilter = argOf(q, 'or');
  if (orFilter === undefined) return true;
  return String(orFilter).split(',').some(part => {
    if (part === 'last_interaction_date.is.null') return contactDate === null;
    const m = /^last_interaction_date\.(lt|lte)\."(.+)"$/.exec(part);
    if (!m || contactDate === null) return false;
    const [current, bound] = [Date.parse(contactDate), Date.parse(m[2])];
    return m[1] === 'lt' ? current < bound : current <= bound;
  });
}

function resetWorld() {
  contactDate = null;
  logs = [];
  failOn = () => undefined;
  respond = q => {
    const error = failOn(q);
    if (error) return { data: null, error };
    if (isInsert(q)) {
      const input = argOf(q, 'insert') as { interaction_type: string; interaction_date: string };
      const inserted = { id: `log-${logs.length + 1}`, contact_id: 'c1', ...input };
      logs.push(inserted);
      return { data: row(inserted), error: null };
    }
    if (isNewestLookup(q)) {
      const skipped = q.calls.filter(c => c.method === 'neq' && c.args[0] === 'id').map(c => c.args[1]);
      const newest = logs
        .filter(l => l.interaction_type !== 'NOTE' && !skipped.includes(l.id))
        .sort((a, b) => Date.parse(b.interaction_date) - Date.parse(a.interaction_date))[0];
      return { data: newest ? [{ interaction_date: newest.interaction_date }] : [], error: null };
    }
    if (isDelete(q)) {
      const gone = logs.filter(l => l.id === eqOf(q, 'id'));
      logs = logs.filter(l => l.id !== eqOf(q, 'id'));
      return { data: gone, error: null };
    }
    if (isLogUpdate(q)) {
      const saved = String(eqOf(q, 'previous_last_interaction_date'));
      for (const l of logs) {
        if (l.contact_id === eqOf(q, 'contact_id') && l.previous_last_interaction_date === saved) Object.assign(l, argOf(q, 'update'));
      }
      return { data: null, error: null };
    }
    if (isLogRead(q)) return { data: logs.find(l => l.id === eqOf(q, 'id')) ?? null, error: null };
    if (isContactRead(q)) return { data: { last_interaction_date: contactDate }, error: null };
    if (matchesContact(q)) {
      contactDate = (argOf(q, 'update') as { last_interaction_date: string | null }).last_interaction_date;
    }
    return { data: null, error: null };
  };
}

describe('InteractionsSDK.remove', () => {
  const OLD = '2026-06-01T09:00:00+00:00';
  const NEW = '2026-06-15T12:00:00+00:00';
  const BY_HAND = '2026-07-01T00:00:00+00:00';
  const ids = () => logs.map(l => l.id);

  beforeEach(() => {
    resetWorld();
    logs = [touch('old', OLD), touch('new', NEW)];
    contactDate = NEW;
  });

  it('moves the date to the next newest touchpoint when the newest is deleted', async () => {
    logs.push(touch('memo', '2026-06-20T12:00:00+00:00', 'NOTE'));
    const result = await InteractionsSDK.remove('new');
    expect(result.success).toBe(true);
    expect(ids()).toEqual(['old', 'memo']);
    expect(contactDate).toBe(OLD);
  });

  it('leaves the date alone when an older log is deleted', async () => {
    const result = await InteractionsSDK.remove('old');
    expect(result.success).toBe(true);
    expect(ids()).toEqual(['new']);
    expect(contactDate).toBe(NEW);
  });

  it('clears the date when the only touchpoint is deleted', async () => {
    logs = [touch('only', NEW)];
    await InteractionsSDK.remove('only');
    expect(ids()).toEqual([]);
    expect(contactDate).toBeNull();
  });

  it.each(['old', 'new'])('keeps a date set by hand later than every log (deleting %s)', async id => {
    contactDate = BY_HAND;
    const result = await InteractionsSDK.remove(id);
    expect(result.success).toBe(true);
    expect(contactDate).toBe(BY_HAND);
  });

  it('keeps an older date that did not come from the deleted log', async () => {
    // The log was saved but the contact was never moved on to it.
    logs = [touch('unsynced', NEW)];
    contactDate = OLD;
    const result = await InteractionsSDK.remove('unsynced');
    expect(result.success).toBe(true);
    expect(contactDate).toBe(OLD);
  });

  it('leaves the contact alone when a NOTE is deleted, even one with the same date', async () => {
    logs = [touch('memo', NEW, 'NOTE')];
    const result = await InteractionsSDK.remove('memo');
    expect(result.success).toBe(true);
    expect(ids()).toEqual([]);
    expect(contactDate).toBe(NEW);
    expect(queries.some(q => q.table === 'contacts')).toBe(false);
  });

  it.each([
    ['the contact cannot be read', isContactRead],
    ['the newest-touchpoint lookup fails', isNewestLookup],
    ['the contact cannot be updated', (q: Query) => q.table === 'contacts' && has(q, 'update')],
    ['the delete fails', isDelete],
  ])('changes nothing when %s, and a retry works', async (_label, matches) => {
    failOn = q => (matches(q) ? new Error('offline') : undefined);
    const failed = await InteractionsSDK.remove('new');
    expect(failed.success).toBe(false);
    expect(ids()).toEqual(['old', 'new']);
    expect(contactDate).toBe(NEW);

    failOn = () => undefined;
    const retried = await InteractionsSDK.remove('new');
    expect(retried.success).toBe(true);
    expect(ids()).toEqual(['old']);
    expect(contactDate).toBe(OLD);
  });

  it('fails and puts the date back when the delete removes no row but the log is still there', async () => {
    const base = respond;
    respond = q => (isDelete(q) ? { data: [], error: null } : base(q));
    const result = await InteractionsSDK.remove('new');
    expect(result.success).toBe(false);
    expect(contactDate).toBe(NEW);
  });

  it('can still be finished by a retry when the date could not be put back either', async () => {
    let updates = 0;
    failOn = q => {
      if (isDelete(q)) return new Error('offline');
      return q.table === 'contacts' && has(q, 'update') && ++updates === 2 ? new Error('offline') : undefined;
    };
    expect((await InteractionsSDK.remove('new', { restoreTo: BY_HAND })).success).toBe(false);
    failOn = () => undefined;
    expect((await InteractionsSDK.remove('new', { restoreTo: BY_HAND })).success).toBe(true);
    expect(ids()).toEqual(['old']);
    expect(contactDate).toBe(BY_HAND);
  });

  it('does not put the date back over a newer one saved meanwhile', async () => {
    failOn = q => {
      if (!isDelete(q)) return undefined;
      contactDate = BY_HAND;
      return new Error('offline');
    };
    const result = await InteractionsSDK.remove('new');
    expect(result.success).toBe(false);
    expect(contactDate).toBe(BY_HAND);
  });

  it('succeeds when the delete worked but its response was lost', async () => {
    failOn = q => {
      if (!isDelete(q)) return undefined;
      logs = logs.filter(l => l.id !== 'new');
      return new Error('connection reset');
    };
    const result = await InteractionsSDK.remove('new');
    expect(result.success).toBe(true);
    expect(contactDate).toBe(OLD);
  });

  describe('with logs made by "Mark as sent", which save the date they replaced', () => {
    const PRIOR = '2026-05-01T00:00:00+00:00'; // no log behind it
    const mark = (id: string, date: string, previous: string | null): LogRow =>
      ({ ...touch(id, date, 'MESSAGE_SENT'), previous_last_interaction_date: previous });

    it('restores the saved date when the log is deleted', async () => {
      logs = [mark('m1', NEW, PRIOR)];
      expect((await InteractionsSDK.remove('m1')).success).toBe(true);
      expect(contactDate).toBe(PRIOR);
    });

    it.each([[['m1', 'm2']], [['m2', 'm1']]])('ends at the same date when two are deleted in the order %s', async order => {
      logs = [mark('m1', OLD, PRIOR), mark('m2', NEW, OLD)];
      for (const id of order) expect((await InteractionsSDK.remove(id)).success).toBe(true);
      expect(contactDate).toBe(PRIOR);
    });

    it('does not bring back the date of a quick log that was undone before the mark was deleted', async () => {
      logs = [{ ...touch('quick', OLD), previous_last_interaction_date: null }, mark('m2', NEW, OLD)];
      await InteractionsSDK.remove('quick', { restoreTo: PRIOR });
      expect(contactDate).toBe(NEW);
      await InteractionsSDK.remove('m2');
      expect(contactDate).toBe(PRIOR);
    });

    it('changes nothing when the saved date cannot be handed on, and a retry works', async () => {
      logs = [mark('m1', OLD, PRIOR), mark('m2', NEW, OLD)];
      failOn = q => (isLogUpdate(q) ? new Error('offline') : undefined);
      expect((await InteractionsSDK.remove('m1')).success).toBe(false);
      expect(ids()).toEqual(['m1', 'm2']);
      failOn = () => undefined;
      expect((await InteractionsSDK.remove('m1')).success).toBe(true);
      expect(logs).toEqual([mark('m2', NEW, PRIOR)]);
    });
  });

  it('fails when the log does not exist, without touching the contact', async () => {
    const result = await InteractionsSDK.remove('missing');
    expect(result.success).toBe(false);
    expect(result.error?.message).toMatch(/not found/i);
    expect(contactUpdates()).toHaveLength(0);
  });
});

// Undo restores what the contact had before the log, even with no log behind it.
describe('InteractionsSDK log then undo', () => {
  const PRIOR = '2026-11-01T00:00:00+00:00';

  beforeEach(() => {
    resetWorld();
    contactDate = PRIOR;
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

  it('puts the date back when the update went through but its answer was lost', async () => {
    const base = respond;
    let updates = 0;
    respond = q => {
      const result = base(q);
      return q.table === 'contacts' && has(q, 'update') && ++updates === 1 ? { data: null, error: new Error('connection reset') } : result;
    };
    const result = await InteractionsSDK.log({ contactId: 'c1', interactionType: 'CALL', interactionDate: '2026-12-20T10:00:00.000Z' });
    expect(result.success).toBe(false);
    expect(logs).toEqual([]);
    expect(contactDate).toBe(PRIOR);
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
