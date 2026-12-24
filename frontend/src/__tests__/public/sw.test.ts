import { existsSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

type WorkerEvent = {
  request?: Request;
  data?: { json: () => unknown; text: () => string } | null;
  respondWith?: (p: Promise<unknown>) => void;
  waitUntil?: (p: Promise<unknown>) => void;
};
type Listener = (event: WorkerEvent) => void;

// Imported, not evaluated from a string, so v8 can attribute coverage to the file.
const workerPath = '../../../public/sw.js';

const cachedCopies: Record<string, string> = { '/': 'cached-shell', '/assets/app.js': 'cached-asset' };

async function loadWorker() {
  const listeners: Record<string, Listener> = {};
  const cache = {
    put: vi.fn(),
    addAll: vi.fn().mockResolvedValue(undefined),
    match: vi.fn(async () => new Response(
      '<script src="/assets/index-a1.js"></script><link href="/assets/index-b2.css"><link href="https://fonts.example/assets/x.css">')),
  };
  const caches = {
    open: vi.fn().mockResolvedValue(cache),
    match: vi.fn(async (key: Request | string) =>
      cachedCopies[typeof key === 'string' ? key : new URL(key.url).pathname]),
    keys: vi.fn().mockResolvedValue(['socialsync-v1', 'socialsync-v2', 'socialsync-v3']),
    delete: vi.fn().mockResolvedValue(true),
  };
  const self = {
    location: { origin: 'https://app.example' },
    addEventListener: (type: string, fn: Listener) => { listeners[type] = fn; },
    registration: { showNotification: vi.fn() },
    skipWaiting: vi.fn().mockResolvedValue(undefined),
    clients: { claim: vi.fn().mockResolvedValue(undefined) },
  };
  vi.stubGlobal('self', self);
  vi.stubGlobal('caches', caches);
  vi.resetModules();
  await import(/* @vite-ignore */ workerPath);
  return { listeners, caches, cache, self };
}

function fakeResponse(ok: boolean, type = 'basic', { redirected = false, headers = {} } = {}) {
  const response = { ok, type, redirected, headers: new Headers(headers), clone: () => response };
  return response;
}

async function runFetch(
  url: string,
  response: unknown,
  { method = 'GET', mode = 'cors', putError }: { method?: string; mode?: string; putError?: Error } = {},
) {
  const worker = await loadWorker();
  if (putError) worker.cache.put.mockRejectedValue(putError);
  vi.stubGlobal('fetch', vi.fn().mockImplementation(() =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response)));
  const respondWith = vi.fn();
  const waitUntil = vi.fn();
  // new Request() rejects mode 'navigate'; only the browser can create one.
  worker.listeners.fetch({ request: { url, method, mode } as Request, respondWith, waitUntil });
  const result = respondWith.mock.calls.length ? await respondWith.mock.calls[0][0] : undefined;
  await new Promise((r) => setTimeout(r, 0));
  return { ...worker, respondWith, waitUntil, result };
}

describe('service worker caching', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('leaves cross-origin requests such as Supabase to the browser', async () => {
    const { respondWith } = await runFetch('https://abc.supabase.co/rest/v1/contacts?select=*', fakeResponse(true));
    expect(respondWith).not.toHaveBeenCalled();
  });

  it('leaves non-GET requests alone', async () => {
    const { respondWith } = await runFetch('https://app.example/api', fakeResponse(true), { method: 'POST' });
    expect(respondWith).not.toHaveBeenCalled();
  });

  it.each(['/assets/app.js', '/manifest.json', '/icon-192.png'])('caches the app file %s', async (path) => {
    const { cache } = await runFetch(`https://app.example${path}`, fakeResponse(true));
    expect(cache.put).toHaveBeenCalledTimes(1);
  });

  it('caches navigations', async () => {
    const { cache } = await runFetch('https://app.example/contacts', fakeResponse(true), { mode: 'navigate' });
    expect(cache.put).toHaveBeenCalledTimes(1);
  });

  it.each(['/api/example', '/auth/callback', '/api/assets/x.js', '/icon-192.png/private'])(
    'does not cache %s, which is not an app file', async (path) => {
      const { cache, result } = await runFetch(`https://app.example${path}`, fakeResponse(true));
      expect(result).toMatchObject({ ok: true });
      expect(cache.put).not.toHaveBeenCalled();
    });

  it.each(['cors', 'navigate'])('respects no-store on an allowed file (mode %s)', async (mode) => {
    const response = fakeResponse(true, 'basic', { headers: { 'Cache-Control': 'private, No-Store' } });
    const { cache } = await runFetch('https://app.example/assets/app.js', response, { mode });
    expect(cache.put).not.toHaveBeenCalled();
  });

  it('does not cache error responses', async () => {
    const { cache } = await runFetch('https://app.example/assets/missing.js', fakeResponse(false));
    expect(cache.put).not.toHaveBeenCalled();
  });

  it.each(['cors', 'opaque'])('does not cache %s responses from a redirect', async (type) => {
    const { cache } = await runFetch('https://app.example/assets/app.js', fakeResponse(true, type));
    expect(cache.put).not.toHaveBeenCalled();
  });

  it('does not cache a same-origin redirected response', async () => {
    const response = fakeResponse(true, 'basic', { redirected: true });
    const { cache } = await runFetch('https://app.example/assets/app.js', response);
    expect(cache.put).not.toHaveBeenCalled();
  });

  it('keeps the worker alive for the cache write and survives a failed one', async () => {
    const response = fakeResponse(true);
    const { waitUntil, result } = await runFetch(
      'https://app.example/assets/app.js', response, { putError: new Error('quota exceeded') });
    expect(result).toBe(response);
    expect(waitUntil).toHaveBeenCalledTimes(1);
    await expect(waitUntil.mock.calls[0][0]).resolves.toBeUndefined();
  });

  it('serves the cached copy when the network fails', async () => {
    const { result } = await runFetch('https://app.example/assets/app.js', new Error('offline'));
    expect(result).toBe('cached-asset');
  });

  it.each(['/', '/contacts'])('serves the cached shell for an offline navigation to %s', async (path) => {
    const { result } = await runFetch(`https://app.example${path}`, new Error('offline'), { mode: 'navigate' });
    expect(result).toBe('cached-shell');
  });

  it('does not answer a missing asset with the HTML shell', async () => {
    const { result } = await runFetch('https://app.example/assets/gone.js', new Error('offline'));
    expect(result).toBeUndefined();
  });

  it('precaches the app shell on install and activates at once', async () => {
    const { listeners, cache, self } = await loadWorker();
    let pending: Promise<unknown> = Promise.resolve();
    listeners.install({ waitUntil: (p) => { pending = p; } });
    await pending;
    expect(cache.addAll).toHaveBeenCalledWith(['/', '/index.html', '/manifest.json']);
    // The first visit loads these before the worker is in control.
    expect(cache.addAll).toHaveBeenLastCalledWith(['/assets/index-a1.js', '/assets/index-b2.css']);
    expect(self.skipWaiting).toHaveBeenCalled();
  });

  it('deletes only older socialsync caches on activate and takes control of open tabs', async () => {
    const { listeners, caches, self } = await loadWorker();
    caches.keys.mockResolvedValue(['socialsync-v1', 'socialsync-v2', 'socialsync-v3', 'other-app-v1']);
    let pending: Promise<unknown> = Promise.resolve();
    listeners.activate({ waitUntil: (p) => { pending = p; } });
    await pending;
    expect(caches.delete).toHaveBeenCalledWith('socialsync-v1');
    expect(caches.delete).toHaveBeenCalledWith('socialsync-v2');
    expect(caches.delete).not.toHaveBeenCalledWith('socialsync-v3');
    expect(caches.delete).not.toHaveBeenCalledWith('other-app-v1');
    expect(self.clients.claim).toHaveBeenCalled();
  });
});

describe('service worker push', () => {
  afterEach(() => vi.unstubAllGlobals());

  async function push(payload: string) {
    const { listeners, self } = await loadWorker();
    const waitUntil = vi.fn();
    listeners.push({ data: { json: () => JSON.parse(payload), text: () => payload }, waitUntil });
    expect(waitUntil).toHaveBeenCalledTimes(1);
    const [title, options] = self.registration.showNotification.mock.calls[0];
    return { title, ...options };
  }

  it('shows the title, body and same-origin icon of a JSON payload', async () => {
    const shown = await push(JSON.stringify({ title: 'Birthday', body: 'Ada, today', icon: '/icon-512.png' }));
    expect(shown).toMatchObject({ title: 'Birthday', body: 'Ada, today', icon: '/icon-512.png' });
  });

  it('uses a badge file that exists', async () => {
    const { badge } = await push('{}');
    expect(existsSync(path.resolve(__dirname, '../../../public', `.${badge}`))).toBe(true);
  });

  it('shows a non-JSON payload as the body', async () => {
    expect(await push('hello')).toMatchObject({ title: 'SocialSync', body: 'hello', icon: '/icon-192.png' });
  });

  it.each([['null', ''], ['"hi"', 'hi'], ['42', '42'], ['{}', undefined]])(
    'does not throw on the JSON payload %s', async (payload, body) => {
      expect(await push(payload)).toMatchObject({ title: 'SocialSync', body });
    });

  it.each([
    'https://evil.example/x.png', '//evil.example/x.png', '/\\evil.example/x.png', '/\t/evil.example/x.png',
    'data:image/png;base64,AA', 'x.png', 7,
  ])('replaces the icon %j, which is not a same-origin path', async (icon) => {
    expect((await push(JSON.stringify({ title: 'Hi', icon }))).icon).toBe('/icon-192.png');
  });

  it('ignores a push without data', async () => {
    const { listeners, self } = await loadWorker();
    listeners.push({ data: null });
    expect(self.registration.showNotification).not.toHaveBeenCalled();
  });

  it('bounds and coerces push title, body, and icon values', async () => {
    const shown = await push(JSON.stringify({
      title: `  ${'T'.repeat(200)}  `,
      body: 'B'.repeat(500),
      icon: ['/icon-512.png'],
    }));
    expect(shown.title).toHaveLength(100);
    expect(shown.body).toHaveLength(300);
    expect(shown.icon).toBe('/icon-192.png');

    const nonString = await push(JSON.stringify({
      title: '   ',
      body: { nested: true },
      icon: '/\x00/evil.example',
    }));
    expect(nonString.title).toBe('SocialSync');
    expect(nonString.body).toBe('');
    expect(nonString.icon).toBe('/icon-192.png');
  });
});
