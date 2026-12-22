import { afterEach, describe, expect, it, vi } from 'vitest';

type WorkerEvent = {
  request?: Request;
  respondWith?: (p: Promise<unknown>) => void;
  waitUntil?: (p: Promise<unknown>) => void;
};
type Listener = (event: WorkerEvent) => void;

// Imported, not evaluated from a string, so v8 can attribute coverage to the file.
const workerPath = '../../../public/sw.js';

async function loadWorker() {
  const listeners: Record<string, Listener> = {};
  const cache = { put: vi.fn(), addAll: vi.fn().mockResolvedValue(undefined) };
  const caches = {
    open: vi.fn().mockResolvedValue(cache),
    match: vi.fn().mockResolvedValue('cached-response'),
    keys: vi.fn().mockResolvedValue(['socialsync-v1', 'socialsync-v2']),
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

function fakeResponse(ok: boolean, type = 'basic') {
  const response = { ok, type, clone: () => response };
  return response;
}

async function runFetch(url: string, response: unknown, method = 'GET') {
  const worker = await loadWorker();
  vi.stubGlobal('fetch', vi.fn().mockImplementation(() =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response)));
  const respondWith = vi.fn();
  worker.listeners.fetch({ request: new Request(url, { method }), respondWith });
  const result = respondWith.mock.calls.length ? await respondWith.mock.calls[0][0] : undefined;
  await new Promise((r) => setTimeout(r, 0));
  return { ...worker, respondWith, result };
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
    const { respondWith } = await runFetch('https://app.example/api', fakeResponse(true), 'POST');
    expect(respondWith).not.toHaveBeenCalled();
  });

  it('caches successful same-origin responses', async () => {
    const { cache } = await runFetch('https://app.example/assets/app.js', fakeResponse(true));
    expect(cache.put).toHaveBeenCalledTimes(1);
  });

  it('does not cache error responses', async () => {
    const { cache } = await runFetch('https://app.example/missing.js', fakeResponse(false));
    expect(cache.put).not.toHaveBeenCalled();
  });

  it.each(['cors', 'opaque'])('does not cache %s responses from a redirect', async (type) => {
    const { cache } = await runFetch('https://app.example/redirects-away', fakeResponse(true, type));
    expect(cache.put).not.toHaveBeenCalled();
  });

  it('serves the cached copy when the network fails', async () => {
    const { result, caches } = await runFetch('https://app.example/', new Error('offline'));
    expect(caches.match).toHaveBeenCalled();
    expect(result).toBe('cached-response');
  });

  it('precaches the app shell on install and activates at once', async () => {
    const { listeners, cache, self } = await loadWorker();
    let pending: Promise<unknown> = Promise.resolve();
    listeners.install({ waitUntil: (p) => { pending = p; } });
    await pending;
    expect(cache.addAll).toHaveBeenCalledWith(['/', '/index.html', '/manifest.json']);
    expect(self.skipWaiting).toHaveBeenCalled();
  });

  it('deletes the old v1 cache on activate and takes control of open tabs', async () => {
    const { listeners, caches, self } = await loadWorker();
    let pending: Promise<unknown> = Promise.resolve();
    listeners.activate({ waitUntil: (p) => { pending = p; } });
    await pending;
    expect(caches.delete).toHaveBeenCalledWith('socialsync-v1');
    expect(caches.delete).not.toHaveBeenCalledWith('socialsync-v2');
    expect(self.clients.claim).toHaveBeenCalled();
  });
});
