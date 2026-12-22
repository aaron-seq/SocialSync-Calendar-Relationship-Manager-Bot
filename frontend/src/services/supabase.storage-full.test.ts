import { afterEach, expect, it, vi } from 'vitest';

// In a file of its own: auth-js tests once per page whether it can write to
// storage. When it can't, it keeps sessions in memory and ignores the stored one.
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('does not open an empty account over a stored one when storage is full', async () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://full.supabase.test');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
  localStorage.setItem('sb-full-auth-token', JSON.stringify({ user: { id: 'owner' } }));
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  vi.spyOn(console, 'warn').mockImplementation(() => {});

  const { ensureSession } = await import('./supabase.service');

  expect(await ensureSession()).toMatchObject({ success: false, error: { code: 'SESSION_LOST' } });
  expect(request).not.toHaveBeenCalled();
});
