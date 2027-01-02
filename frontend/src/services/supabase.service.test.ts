import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The real supabase-js client runs here; only the network is faked. The bugs
// these tests cover live in how the app reacts to what the library does.

const ANON_KEY = 'anon-key';
let project = 0;
let storageKey = '';
/** Answers a request to the auth server. Replaced per test. */
let answer: (path: string, signal?: AbortSignal | null) => Promise<Response> | Response;
let requests: string[] = [];

/** auth-js reads the error `code` only when the version header is there, as the real server sends it. */
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'X-Supabase-Api-Version': '2024-01-01' },
  });

const now = () => Math.floor(Date.now() / 1000);

function session(userId: string, expiresIn = 3600) {
  return {
    access_token: `access-${userId}`,
    refresh_token: `refresh-${userId}`,
    token_type: 'bearer',
    expires_in: expiresIn,
    expires_at: now() + expiresIn,
    user: { id: userId, aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' },
  };
}

const store = (value: unknown) => localStorage.setItem(storageKey, JSON.stringify(value));
const storedUser = () => JSON.parse(localStorage.getItem(storageKey) ?? 'null')?.user.id ?? null;
const signUps = () => requests.filter(path => path === '/auth/v1/signup').length;

/** A page load: the module and its client start again, storage stays. */
async function load() {
  vi.resetModules();
  return import('./supabase.service');
}

/** Run a call to the end, through the library's retry delays. */
async function settle<T>(promise: Promise<T>): Promise<T> {
  promise.catch(() => {});
  await vi.advanceTimersByTimeAsync(70_000);
  return promise;
}

/**
 * Web Locks, which jsdom lacks: one holder at a time, in every tab. Only for
 * the app's own lock; the library's requests run at once, as without locks.
 */
function stubLocks() {
  let queue: Promise<unknown> = Promise.resolve();
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { locks: {
    request: (name: string, ...args: unknown[]) => {
      const run = args[args.length - 1] as (lock: { name: string }) => unknown;
      if (!name.startsWith('socialsync:')) return Promise.resolve(run({ name }));
      const result = queue.then(() => run({ name }));
      queue = result.catch(() => {});
      return result;
    },
  } }));
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-22T10:00:00Z') });
  localStorage.clear();
  // A new project per test keeps clients from earlier tests away from this
  // test's storage key and broadcast channel.
  project += 1;
  storageKey = `sb-p${project}-auth-token`;
  vi.stubEnv('VITE_SUPABASE_URL', `https://p${project}.supabase.test`);
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', ANON_KEY);
  requests = [];
  answer = path => (path === '/auth/v1/signup' ? json(200, session('new-user')) : json(404, {}));
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const { pathname } = new URL(String(input));
    requests.push(pathname);
    return answer(pathname, init?.signal);
  }));
  for (const method of ['error', 'warn', 'info'] as const) vi.spyOn(console, method).mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const refused = () => json(400, { code: 'refresh_token_not_found', message: 'Invalid Refresh Token: Refresh Token Not Found' });

describe('ensureSession', () => {
  it('signs in anonymously on a true first run', async () => {
    const { ensureSession } = await load();
    expect(await settle(ensureSession())).toEqual({ success: true, data: 'new-user' });
    expect(signUps()).toBe(1);
    expect(storedUser()).toBe('new-user');
  });

  it('uses a stored session that is still valid', async () => {
    store(session('owner'));
    const { ensureSession } = await load();
    expect(await settle(ensureSession())).toEqual({ success: true, data: 'owner' });
    expect(signUps()).toBe(0);
  });

  it.each<[string, () => Response]>([
    ['the network is down', () => { throw new TypeError('Failed to fetch'); }],
    ['the server answers 503', () => json(503, { message: 'unavailable' })],
    ['the server answers 500', () => json(500, { code: 'unexpected_failure', message: 'Database error' })],
    ['the server is rate limiting', () => json(429, { code: 'over_request_rate_limit', message: 'Too many requests' })],
    ['the gateway refuses the API key', () => json(401, { message: 'Invalid API key' })],
    ['the answer is JSON without a session', () => json(200, {})],
    ['a proxy answers with an HTML page', () => new Response('<html>', { status: 400, headers: { 'Content-Type': 'text/html' } })],
  ])('keeps the account when the refresh fails because %s', async (_reason, refresh) => {
    store(session('owner', -60));
    answer = path => (path === '/auth/v1/signup' ? json(200, session('new-user')) : refresh());
    const { ensureSession } = await load();

    const result = await settle(ensureSession());

    expect(storedUser()).toBe('owner');
    expect(signUps()).toBe(0);
    expect(result).toMatchObject({ success: false, error: { code: 'AUTH_ERROR' } });

    // Retry once the service is back: same account.
    answer = () => json(200, session('owner'));
    expect(await settle(ensureSession())).toEqual({ success: true, data: 'owner' });
  });

  it('gives up waiting after 10 seconds, without signing in', async () => {
    store(session('owner', -60));
    answer = path => (path === '/auth/v1/signup' ? json(200, session('new-user')) : new Promise<Response>(() => {}));
    const { ensureSession } = await load();
    const pending = ensureSession();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await Promise.race([pending, Promise.resolve('still waiting')]))
      .toMatchObject({ success: false, error: { code: 'AUTH_ERROR' } });
    expect(signUps()).toBe(0);
    expect(storedUser()).toBe('owner');
  });

  it('reports a refused sign-in instead of starting an empty account, also after a reload', async () => {
    // Nothing but the stored session marks this browser as used before.
    store(session('owner', -60));
    answer = path => (path === '/auth/v1/signup' ? json(200, session('new-user')) : refused());

    let service = await load();
    expect(await settle(service.ensureSession())).toMatchObject({ success: false, error: { code: 'SESSION_LOST' } });
    service = await load();
    expect(await settle(service.ensureSession())).toMatchObject({ success: false, error: { code: 'SESSION_LOST' } });
    expect(signUps()).toBe(0);

    // Only the explicit choice creates a new account.
    expect(await settle(service.ensureSession({ startFresh: true }))).toEqual({ success: true, data: 'new-user' });
    expect(signUps()).toBe(1);
  });

  /** An answer that takes a while, unless the request is given up first. */
  const after = (ms: number, response: () => Response, signal?: AbortSignal | null) =>
    new Promise<Response>((resolve, reject) => {
      setTimeout(() => resolve(response()), ms);
      signal?.addEventListener('abort', () => reject(signal.reason));
    });

  it('gives two tabs opened on a slow first run the same account', async () => {
    stubLocks();
    let created = 0;
    answer = (_path, signal) => {
      created += 1;
      const id = `account-${created}`;
      return after(created === 1 ? 20_000 : 300, () => json(200, session(id)), signal);
    };
    const tabA = (await load()).ensureSession();
    await vi.advanceTimersByTimeAsync(5000);
    const tabB = (await load()).ensureSession();
    expect(await settle(Promise.all([tabA, tabB]))).toEqual([
      { success: true, data: 'account-1' }, { success: true, data: 'account-1' },
    ]);
    expect(signUps()).toBe(1);
    expect(storedUser()).toBe('account-1');
  });

  it('signs up once when it is called twice at the same time', async () => {
    stubLocks();
    const { ensureSession } = await load();
    await settle(Promise.all([ensureSession(), ensureSession()]));
    expect(signUps()).toBe(1);
  });

  it('gives up on a sign-up that never answers, and lets a retry through', async () => {
    answer = (_path, signal) => after(120_000, () => json(200, session('late')), signal);
    const { ensureSession } = await load();
    expect(await settle(ensureSession())).toMatchObject({ success: false, error: { code: 'AUTH_ERROR' } });

    answer = () => json(200, session('new-user'));
    expect(await settle(ensureSession())).toEqual({ success: true, data: 'new-user' });
    await vi.advanceTimersByTimeAsync(120_000);
    expect(storedUser()).toBe('new-user');
  });

  it("ignores another project's session on the same origin", async () => {
    localStorage.setItem('sb-other-auth-token', JSON.stringify(session('someone')));
    const { ensureSession } = await load();
    expect(await settle(ensureSession())).toEqual({ success: true, data: 'new-user' });
  });

  it('reports a session that disappeared from storage after a successful run', async () => {
    await settle((await load()).ensureSession());
    localStorage.removeItem(storageKey);
    const { ensureSession } = await load();
    expect(await settle(ensureSession())).toMatchObject({ success: false, error: { code: 'SESSION_LOST' } });
    expect(signUps()).toBe(1);
  });

  it('does not replace a session that cannot be refreshed right now, even when starting fresh', async () => {
    store(session('owner', -60));
    answer = path => (path === '/auth/v1/signup' ? json(200, session('new-user')) : json(503, {}));
    const { ensureSession } = await load();
    expect(await settle(ensureSession({ startFresh: true }))).toMatchObject({ success: false, error: { code: 'AUTH_ERROR' } });
    expect(storedUser()).toBe('owner');
    expect(signUps()).toBe(0);
  });

  it('says when anonymous sign-ins are disabled', async () => {
    answer = () => json(422, { code: 'anonymous_provider_disabled', message: 'Anonymous sign-ins are disabled' });
    const { ensureSession } = await load();
    expect(await settle(ensureSession())).toMatchObject({
      success: false,
      error: { code: 'ANONYMOUS_DISABLED', message: 'Anonymous sign-ins are disabled' },
    });
  });
});

describe('getUserId', () => {
  it('returns the id of the stored session, or null when there is none', async () => {
    const { getUserId } = await load();
    expect(await settle(getUserId())).toBeNull();
    store(session('owner'));
    expect(await settle(getUserId())).toBe('owner');
  });

  it('rejects when the session exists but cannot be refreshed', async () => {
    store(session('owner', -60));
    answer = () => json(503, {});
    const { getUserId } = await load();
    await expect(settle(getUserId())).rejects.toThrow(/503/);
  });
});

describe('requests without a session', () => {
  // The library falls back to the anon key, and row-level security then
  // answers every read with an empty list.
  beforeEach(() => { answer = path => (path.startsWith('/rest/') ? json(200, []) : json(503, {})); });

  it('fails a read instead of returning an empty list', async () => {
    store(session('owner', -60));
    const { getSupabaseClient } = await load();
    const { data, error } = await settle(Promise.resolve(getSupabaseClient().from('contacts').select()));
    expect(data).toBeNull();
    expect(error?.message).toMatch(/no valid session/i);
  });

  it('sends a read that has a session', async () => {
    store(session('owner'));
    const { getSupabaseClient } = await load();
    const { data, error } = await settle(Promise.resolve(getSupabaseClient().from('contacts').select()));
    expect({ data, error }).toEqual({ data: [], error: null });
  });

  it('fails an anon-key read passed as a Request object including case-insensitive bearer scheme', async () => {
    const { getSupabaseClient } = await load();
    const client = getSupabaseClient();
    const rawFetch = (client.auth as unknown as { fetch: typeof fetch }).fetch;
    for (const value of [`Bearer ${ANON_KEY}`, `bearer ${ANON_KEY}`, `Bearer  ${ANON_KEY}`]) {
      const req = new Request(`https://p${project}.supabase.test/rest/v1/contacts`, {
        headers: { Authorization: value },
      });
      await expect(rawFetch(req)).rejects.toThrow(/no valid session/i);
    }
  });
});

describe('clearLocalAccount', () => {
  const cacheNames = ['socialsync-v2', 'socialsync-old', 'another-app-cache'];
  const deleteCache = vi.fn(async (_name: string) => true);

  beforeEach(() => {
    deleteCache.mockClear();
    vi.stubGlobal('caches', { keys: async () => cacheNames, delete: deleteCache });
    store(session('owner'));
    answer = path => (path === '/auth/v1/signup' ? json(200, session('new-user')) : new Response(null, { status: 204 }));
  });

  it('clears only socialsync caches, the app keys and the session, so the next load is a first run', async () => {
    const service = await load();
    await settle(service.ensureSession());
    localStorage.setItem('socialsync:reminded:e1:2026-12-22:1', 'x');
    localStorage.setItem('another-app', 'keep');
    const lost = vi.fn();
    service.onSessionChange(userId => { if (userId === null) lost(); });

    await settle(service.clearLocalAccount());

    expect(deleteCache.mock.calls.map(([name]) => name)).toEqual(['socialsync-v2', 'socialsync-old']);
    expect(Object.keys(localStorage)).toEqual(['another-app']);
    // This tab ended the session itself: that isn't a lost session.
    expect(lost).not.toHaveBeenCalled();

    const next = await load();
    expect(await settle(next.ensureSession())).toEqual({ success: true, data: 'new-user' });
  });

  it('reports a later session loss if the same client is reused after clearLocalAccount succeeds', async () => {
    const service = await load();
    await settle(service.ensureSession());
    const seen: (string | null)[] = [];
    service.onSessionChange(userId => seen.push(userId));

    await settle(service.clearLocalAccount());
    answer = path => (path === '/auth/v1/signup' ? json(200, session('second-user')) : new Response(null, { status: 204 }));
    await settle(service.ensureSession());
    expect(seen).toContain('second-user');
    const beforeRefresh = seen.length;
    answer = refused;
    await settle(service.getSupabaseClient().auth.refreshSession());
    expect(seen.length).toBeGreaterThan(beforeRefresh);
    expect(seen[seen.length - 1]).toBeNull();
  });

  it('rejects when the session could not be ended, and reports a later loss again', async () => {
    const service = await load();
    await settle(service.ensureSession());
    const seen: (string | null)[] = [];
    service.onSessionChange(userId => seen.push(userId));
    answer = () => json(500, { code: 'unexpected_failure', message: 'Database error' });

    await expect(settle(service.clearLocalAccount())).rejects.toThrow('Database error');
    expect(storedUser()).toBe('owner');

    answer = refused;
    await settle(service.getSupabaseClient().auth.refreshSession());
    expect(seen[seen.length - 1]).toBeNull();
  });

  it('tells the other open tabs, then moves them to the new account', async () => {
    vi.useRealTimers();
    store(session('owner'));
    const tabA = await load();
    await tabA.ensureSession();
    const tabB = await load();
    await tabB.ensureSession();
    const seenByB: (string | null)[] = [];
    tabB.onSessionChange(userId => seenByB.push(userId));

    await tabA.clearLocalAccount();
    await vi.waitFor(() => expect(seenByB[seenByB.length - 1]).toBeNull());
    expect(await tabB.getUserId()).toBeNull();

    // Tab A reloads and signs in as on a first run.
    await (await load()).ensureSession();
    await vi.waitFor(() => expect(seenByB[seenByB.length - 1]).toBe('new-user'));
    expect(await tabB.getUserId()).toBe('new-user');
  });
});

describe('onSessionChange', () => {
  it('does not report a loss on a first run, where there is no session yet', async () => {
    const { onSessionChange } = await load();
    const callback = vi.fn();
    onSessionChange(callback);
    await vi.advanceTimersByTimeAsync(1000);
    expect(callback).not.toHaveBeenCalled();
  });

  it('reports the user on a refresh and null when the session is refused', async () => {
    store(session('owner'));
    answer = () => json(200, session('owner'));
    const { getSupabaseClient, onSessionChange } = await load();
    const seen: (string | null)[] = [];
    const stop = onSessionChange(userId => seen.push(userId));

    await settle(getSupabaseClient().auth.refreshSession());
    expect(new Set(seen)).toEqual(new Set(['owner']));

    answer = refused;
    await settle(getSupabaseClient().auth.refreshSession());
    expect(seen[seen.length - 1]).toBeNull();

    const count = seen.length;
    stop();
    await settle(getSupabaseClient().auth.signOut({ scope: 'local' }));
    expect(seen).toHaveLength(count);
  });
});
