import { describe, it, expect, vi, beforeEach } from 'vitest';
import { InteractionsSDK } from '@/services/interactionsSDK';

interface Call { method: string; args: unknown[] }
interface Query { table: string; calls: Call[] }
type Result = { data: unknown; error: unknown };

const queries: Query[] = [];
const rpcCalls: { fn: string; args: Record<string, unknown> }[] = [];
let respondQuery: (q: Query) => Result = () => ({ data: null, error: null });
let respondRpc: (fn: string, args: Record<string, unknown>) => Result = () => ({ data: null, error: null });

function has(q: Query, method: string, ...args: unknown[]): boolean {
  return q.calls.some(c => c.method === method && args.every((a, i) => Object.is(c.args[i], a) || JSON.stringify(c.args[i]) === JSON.stringify(a)));
}

function builder(table: string) {
  const q: Query = { table, calls: [] };
  queries.push(q);
  const chain: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'order', 'limit']) {
    chain[method] = (...args: unknown[]) => {
      q.calls.push({ method, args });
      return chain;
    };
  }
  chain.then = (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) =>
    Promise.resolve().then(() => respondQuery(q)).then(resolve, reject);
  return chain;
}

vi.mock('./supabase.service', () => ({
  getSupabaseClient: () => ({
    from: (table: string) => builder(table),
    rpc: (fn: string, args: Record<string, unknown>) => {
      rpcCalls.push({ fn, args });
      return Promise.resolve().then(() => respondRpc(fn, args));
    },
  }),
}));

vi.mock('@/utils/telemetry', () => ({
  telemetry: {
    measure: vi.fn((_name: string, fn: () => unknown) => fn()),
    track: vi.fn(),
    trackError: vi.fn(),
  },
}));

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
  rpcCalls.length = 0;
  respondQuery = () => ({ data: null, error: null });
  respondRpc = () => ({ data: null, error: null });
});

describe('InteractionsSDK.list', () => {
  it('reads the newest 10 logs for one contact by default', async () => {
    respondQuery = () => ({ data: [row(), row({ id: 'log-0', interaction_type: 'NOTE', summary: 'Asked about the move' })], error: null });

    const result = await InteractionsSDK.list('c1');

    expect(result.success).toBe(true);
    expect(result.data).toEqual([
      expect.objectContaining({ id: 'log-1', contactId: 'c1', interactionType: 'MESSAGE_SENT', platform: 'WHATSAPP' }),
      expect.objectContaining({ id: 'log-0', interactionType: 'NOTE', summary: 'Asked about the move' }),
    ]);
    const [q] = queries;
    expect(q.table).toBe('interaction_logs');
    expect(has(q, 'eq', 'contact_id', 'c1')).toBe(true);
    expect(q.calls.filter(c => c.method === 'order').map(c => c.args)).toEqual([
      ['interaction_date', { ascending: false }],
      ['created_at', { ascending: false }],
    ]);
    expect(has(q, 'limit', 10)).toBe(true);
  });

  it('honours a custom limit and reports errors', async () => {
    respondQuery = () => ({ data: null, error: new Error('boom') });
    const result = await InteractionsSDK.list('c1', 3);
    expect(result.success).toBe(false);
    expect(result.error?.message).toBe('boom');
    expect(has(queries[0], 'limit', 3)).toBe(true);
  });
});

describe('InteractionsSDK.log', () => {
  it('calls log_interaction RPC with normalized fields and maps the returned row', async () => {
    respondRpc = () => ({ data: row({ summary: 'caught up' }), error: null });

    const result = await InteractionsSDK.log({
      contactId: 'c1',
      interactionType: 'MESSAGE_SENT',
      platform: 'WHATSAPP',
      summary: '  caught up  ',
      interactionDate: new Date('2026-06-15T12:00:00.000Z'),
    });

    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      id: 'log-1',
      contactId: 'c1',
      interactionType: 'MESSAGE_SENT',
      platform: 'WHATSAPP',
      summary: 'caught up',
      interactionDate: '2026-06-15T12:00:00.000Z',
      createdAt: '2026-06-15T12:00:00.000Z',
    });
    expect(rpcCalls).toEqual([{
      fn: 'log_interaction',
      args: {
        p_contact_id: 'c1',
        p_interaction_type: 'MESSAGE_SENT',
        p_platform: 'WHATSAPP',
        p_summary: 'caught up',
        p_interaction_date: '2026-06-15T12:00:00.000Z',
      },
    }]);
    expect(queries).toHaveLength(0);
  });

  it('omits p_interaction_date when unset and sends null for blank summary and missing platform', async () => {
    respondRpc = () => ({ data: row({ interaction_type: 'CALL', platform: null, summary: null }), error: null });

    const result = await InteractionsSDK.log({ contactId: 'c1', interactionType: 'CALL', summary: '   ' });

    expect(result.success).toBe(true);
    expect(rpcCalls).toEqual([{
      fn: 'log_interaction',
      args: {
        p_contact_id: 'c1',
        p_interaction_type: 'CALL',
        p_platform: null,
        p_summary: null,
      },
    }]);
  });

  it('supports NOTE interactions via the same RPC', async () => {
    respondRpc = () => ({ data: row({ interaction_type: 'NOTE', platform: null, summary: 'Likes jazz' }), error: null });

    const result = await InteractionsSDK.log({ contactId: 'c1', interactionType: 'NOTE', summary: 'Likes jazz' });

    expect(result.success).toBe(true);
    expect(result.data?.interactionType).toBe('NOTE');
    expect(result.data?.summary).toBe('Likes jazz');
  });

  it('returns an error when the RPC fails', async () => {
    respondRpc = () => ({ data: null, error: new Error('Interaction date must be a valid date no more than 5 minutes in the future.') });
    const result = await InteractionsSDK.log({ contactId: 'c1', interactionType: 'CALL' });
    expect(result.success).toBe(false);
    expect(result.error?.message).toMatch(/5 minutes/);
  });

  it('fails on an invalid date string before calling the RPC', async () => {
    const result = await InteractionsSDK.log({ contactId: 'c1', interactionType: 'CALL', interactionDate: 'not-a-date' });
    expect(result.success).toBe(false);
    expect(rpcCalls).toHaveLength(0);
  });

  it.each([
    ['null (empty 404 proxy response)', null],
    ['empty object', {}],
    ['missing interaction_date', { id: 'log-1', contact_id: 'c1' }],
    ['mismatched contact_id', row({ contact_id: 'other' })],
  ])('rejects malformed log_interaction payload: %s', async (_label, payload) => {
    respondRpc = () => ({ data: payload, error: null });
    const result = await InteractionsSDK.log({ contactId: 'c1', interactionType: 'CALL' });
    expect(result.success).toBe(false);
    expect(result.error?.message).toBe('The server did not confirm the contact log.');
  });
});

describe('InteractionsSDK.remove', () => {
  it('calls delete_interaction RPC and returns contactId and interactionDate', async () => {
    respondRpc = () => ({
      data: { id: 'log-1', contact_id: 'c1', interaction_date: '2026-06-15T12:00:00+00:00' },
      error: null,
    });

    const result = await InteractionsSDK.remove('log-1');

    expect(result.success).toBe(true);
    expect(result.data).toEqual({ contactId: 'c1', interactionDate: '2026-06-15T12:00:00+00:00' });
    expect(rpcCalls).toEqual([{ fn: 'delete_interaction', args: { p_log_id: 'log-1' } }]);
    expect(queries).toHaveLength(0);
  });

  it('returns an error when the RPC fails', async () => {
    respondRpc = () => ({ data: null, error: new Error('Interaction not found') });
    const result = await InteractionsSDK.remove('missing');
    expect(result.success).toBe(false);
    expect(result.error?.message).toMatch(/not found/i);
  });

  it.each([
    ['null (empty 404 proxy response)', null],
    ['empty object', {}],
    ['missing contact_id', { id: 'log-1', interaction_date: '2026-06-15T12:00:00+00:00' }],
    ['mismatched id', { id: 'other', contact_id: 'c1', interaction_date: '2026-06-15T12:00:00+00:00' }],
  ])('rejects malformed delete_interaction payload: %s', async (_label, payload) => {
    respondRpc = () => ({ data: payload, error: null });
    const result = await InteractionsSDK.remove('log-1');
    expect(result.success).toBe(false);
    expect(result.error?.message).toBe('The server did not confirm removing the contact log.');
  });
});
