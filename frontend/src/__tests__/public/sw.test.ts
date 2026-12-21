import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = (event: { request?: Request; respondWith?: (p: Promise<Response>) => void; waitUntil?: (p: Promise<unknown>) => void }) => void;

const source = readFileSync(path.resolve(__dirname, '../../../public/sw.js'), 'utf8');

function loadWorker() {
  const listeners: Record<string, Listener> = {};
  const put = vi.fn();
  const cache = { put, addAll: vi.fn().mockResolvedValue(undefined) };
  const caches = {
    open: vi.fn().mockResolvedValue(cache),
    match: vi.fn(),
    keys: vi.fn().mockResolvedValue(['socialsync-v1', 'socialsync-v2']),
    delete: vi.fn().mockResolvedValue(true),
  };
  const self = {
    location: { origin: 'https://app.example' },
    addEventListener: (type: string, fn: Listener) => { listeners[type] = fn; },
    registration: { showNotification: vi.fn() },
  };
  new Function('self', 'caches', source)(self, caches);
  return { listeners, caches, put };
}

function fakeResponse(ok: boolean) {
  const response = { ok, type: 'basic', clone: () => response };
  return response;
}

function fetchEvent(url: string, method = 'GET') {
  const respondWith = vi.fn();
  return { event: { request: new Request(url, { method }), respondWith }, respondWith };
}

describe('service worker caching', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('leaves cross-origin requests such as Supabase to the browser', () => {
    const { listeners } = loadWorker();
    const { event, respondWith } = fetchEvent('https://abc.supabase.co/rest/v1/contacts?select=*');
    listeners.fetch(event);
    expect(respondWith).not.toHaveBeenCalled();
  });

  it('leaves non-GET requests alone', () => {
    const { listeners } = loadWorker();
    const { event, respondWith } = fetchEvent('https://app.example/api', 'POST');
    listeners.fetch(event);
    expect(respondWith).not.toHaveBeenCalled();
  });

  it('caches successful same-origin responses', async () => {
    const { listeners, put } = loadWorker();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(fakeResponse(true)));
    const { event, respondWith } = fetchEvent('https://app.example/assets/app.js');
    listeners.fetch(event);
    await respondWith.mock.calls[0][0];
    await new Promise((r) => setTimeout(r, 0));
    expect(put).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it('does not cache error responses', async () => {
    const { listeners, put } = loadWorker();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(fakeResponse(false)));
    const { event, respondWith } = fetchEvent('https://app.example/missing.js');
    listeners.fetch(event);
    await respondWith.mock.calls[0][0];
    await new Promise((r) => setTimeout(r, 0));
    expect(put).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('deletes the old v1 cache on activate', async () => {
    const { listeners, caches } = loadWorker();
    let pending: Promise<unknown> = Promise.resolve();
    listeners.activate({ waitUntil: (p) => { pending = p; } });
    await pending;
    expect(caches.delete).toHaveBeenCalledWith('socialsync-v1');
    expect(caches.delete).not.toHaveBeenCalledWith('socialsync-v2');
  });
});
