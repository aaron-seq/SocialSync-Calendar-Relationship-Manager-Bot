/**
 * Supabase client, configuration check, and anonymous session.
 * Table access lives in the *SDK.ts files.
 */

import { createClient, isAuthError, isAuthRetryableFetchError, SupabaseClient } from '@supabase/supabase-js';
import { logger } from '@/lib/logger';
import type { Result } from '@/types';

// =============================================================================
// CONFIGURATION
// =============================================================================

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

/** Prefix of every local storage and Cache Storage key this app writes itself. */
const CACHE_PREFIX = 'socialsync-';

// Client initialization
// =============================================================================

let supabaseClient: SupabaseClient | null = null;

/**
 * Set once this browser has had a session. An anonymous account can only be
 * reached through its stored session, so when that is gone this is the only
 * sign that there was an account, and that this is not a first run.
 */
const HAD_ACCOUNT_KEY = 'socialsync:had-account';

/** Prefix of every local storage key this app writes itself. */
const APP_KEY_PREFIX = 'socialsync:';

function rememberAccount(): void {
  try {
    localStorage.setItem(HAD_ACCOUNT_KEY, '1');
  } catch {
    // Storage blocked: the session isn't stored either.
  }
}

function hadAccount(): boolean {
  try {
    return localStorage.getItem(HAD_ACCOUNT_KEY) !== null;
  } catch {
    return false;
  }
}

/** Looks under supabase-js's default storage key for this project. */
function hasStoredSession(): boolean {
  try {
    const [project] = new URL(SUPABASE_URL).hostname.split('.');
    return localStorage.getItem(`sb-${project}-auth-token`) !== null;
  } catch {
    return false;
  }
}

/** Longer than a slow phone needs to create the first account. */
const SIGN_UP_TIMEOUT_MS = 30_000;

/**
 * The fetch every Supabase request goes through. Without it these would lose
 * data or hide a failure:
 *
 * - auth-js deletes the stored session after any failed token refresh except a
 *   network error or a 502, 503 or 504. A 500, a rate limit (429), a gateway's
 *   401 or a proxy's HTML page would cost the user their account. Only a 400
 *   with a JSON body is the auth server refusing the token itself; anything
 *   else without a new token is thrown, which auth-js treats as a network
 *   error: it retries and keeps the session.
 * - Without a session supabase-js sends the anon key, and row-level security
 *   answers every read with an empty list. Fail those requests instead.
 * - A sign-up can hang for good. Give it up, so that Retry is offered and a
 *   late answer cannot replace the account the retry made.
 */
const supabaseFetch: typeof fetch = async (input, init) => {
  const url = input instanceof Request ? input.url : String(input);
  const headers = new Headers(input instanceof Request ? input.headers : undefined);
  if (init?.headers) new Headers(init.headers).forEach((value, key) => headers.set(key, value));

  const authHeader = headers.get('Authorization') ?? '';
  const bearerMatch = /^bearer\s+(.+)$/i.exec(authHeader);
  if (
    url.includes('/rest/v1/') &&
    bearerMatch?.[1]?.trim() === SUPABASE_ANON_KEY
  ) {
    throw new Error('No valid session. Check your connection and try again.');
  }

  if (url.includes('/auth/v1/signup')) {
    const giveUp = new AbortController();
    const timer = setTimeout(() => giveUp.abort(new Error('The sign-in service did not answer in time')), SIGN_UP_TIMEOUT_MS);
    const callerSignal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const signal = callerSignal && typeof AbortSignal.any === 'function'
      ? AbortSignal.any([callerSignal, giveUp.signal])
      : giveUp.signal;
    try {
      return await fetch(input, { ...init, signal });
    } finally {
      clearTimeout(timer);
    }
  }

  const response = await fetch(input, init);
  if (url.includes('/auth/v1/token')) {
    const refused = response.status === 400 && response.headers.get('Content-Type')?.includes('json');
    const renewed = response.ok && (await response.clone().json().catch(() => null))?.access_token;
    if (!refused && !renewed) throw new Error(`The sign-in service answered with status ${response.status}`);
  }
  return response;
};

/**
 * Whether Supabase credentials are present.
 *
 * Check this before calling getSupabaseClient() from anywhere that isn't
 * inside a try/catch — the getter throws, and a throw inside a React render
 * or effect unmounts the whole tree.
 */
export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

/**
 * Get or create the Supabase client instance.
 * Uses singleton pattern to prevent multiple connections.
 */
export function getSupabaseClient(): SupabaseClient {
  if (!supabaseClient) {
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
      logger.error('Supabase credentials not configured');
      throw new Error('Supabase credentials not configured. Please Check your .env file.');
    }
    
    // Browsers from before the flag existed: note the account before the client
    // starts, because starting it can already remove a refused session.
    if (hasStoredSession()) rememberAccount();

    supabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
      },
      global: { fetch: supabaseFetch },
    });
    
    logger.info('Supabase client initialized');
  }
  
  return supabaseClient;
}

// =============================================================================
// SESSION
// =============================================================================

/** How long to wait for a session before offering Retry. auth-js itself keeps trying for about 50 s. */
const SESSION_TIMEOUT_MS = 10_000;

function withSessionTimeout<T>(task: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('The sign-in service did not answer in time')), SESSION_TIMEOUT_MS);
  });
  return Promise.race([task, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

/**
 * Run `task` in one tab at a time. Browsers without Web Locks (or a page not
 * served over HTTPS) just run it.
 */
function oneTabAtATime<T>(task: () => Promise<T>): Promise<T> {
  return navigator.locks ? navigator.locks.request('socialsync:sign-up', task) : task();
}

/**
 * Ensure a Supabase session exists, signing in anonymously on a first run.
 *
 * Every RLS policy in database/schema.sql is `auth.uid() = user_id`, so
 * without a session auth.uid() is NULL, reads return zero rows, and writes
 * are rejected. Anonymous sign-in gives each browser a durable user id and
 * lets those policies work unchanged.
 *
 * Signing in replaces the stored session, and with it the only way to reach
 * the account's data. So it never happens when the session could not be read
 * or refreshed (`AUTH_ERROR`, worth a retry), and when this browser had an
 * account whose session is gone or refused (`SESSION_LOST`) it only happens
 * with `startFresh`.
 *
 * Requires "Anonymous sign-ins" enabled in Supabase Auth settings; without it
 * the error code is `ANONYMOUS_DISABLED`.
 */
export async function ensureSession({ startFresh = false } = {}): Promise<Result<string>> {
  try {
    const client = getSupabaseClient();

    const { data: existing, error: sessionError } = await withSessionTimeout(client.auth.getSession());
    if (existing.session?.user?.id) {
      rememberAccount();
      return { success: true, data: existing.session.user.id };
    }
    // Only a retryable error leaves the stored session in place.
    if (sessionError && isAuthRetryableFetchError(sessionError)) throw sessionError;
    if (!startFresh && (sessionError || hadAccount() || hasStoredSession())) {
      logger.warn('The saved session is gone', { error: sessionError?.message });
      return {
        success: false,
        error: { code: 'SESSION_LOST', message: sessionError?.message ?? 'No saved sign-in was found' },
      };
    }

    // Another tab may be signing up too. The later answer would replace the
    // earlier account and what was already saved in it, so wait and look again.
    const userId = await oneTabAtATime(async () => {
      const { data: other, error: readError } = await client.auth.getSession();
      if (readError) throw readError;
      if (other.session?.user?.id) return other.session.user.id;

      const { data, error } = await client.auth.signInAnonymously();
      if (error) throw error;
      if (!data.session?.user?.id) throw new Error('Anonymous sign-in returned no session');
      logger.info('Anonymous session established', { userId: data.session.user.id });
      return data.session.user.id;
    });

    rememberAccount();
    return { success: true, data: userId };
  } catch (error) {
    const err = error as Error;
    logger.error('Failed to establish session', { error: err.message });
    const disabled = isAuthError(error) && error.code === 'anonymous_provider_disabled';
    return {
      success: false,
      error: { code: disabled ? 'ANONYMOUS_DISABLED' : 'AUTH_ERROR', message: err.message },
    };
  }
}

/**
 * Current user id, or null when signed out. Rejects when there is a session
 * that can't be refreshed right now. Needed to populate user_id on insert,
 * since the column is NOT NULL and has no database default.
 */
export async function getUserId(): Promise<string | null> {
  const { data, error } = await getSupabaseClient().auth.getSession();
  if (error) throw error;
  return data.session?.user?.id ?? null;
}

/** Active clearLocalAccount() calls; non-zero means a sign-out is intentional, not a loss. */
let endingSessionCount = 0;

/**
 * Follow the session after start-up, including changes made in other tabs.
 * Calls back with the user id whenever there is a session (the same id on
 * every token refresh), and with null when the session was lost: refused by
 * the server, or ended in another tab.
 */
export function onSessionChange(callback: (userId: string | null) => void): () => void {
  const { data } = getSupabaseClient().auth.onAuthStateChange((event, session) => {
    if (session) callback(session.user.id);
    else if (event === 'SIGNED_OUT' && endingSessionCount === 0) callback(null);
  });
  return () => data.subscription.unsubscribe();
}

/**
 * Remove what this app keeps in the browser: Cache Storage, its local storage
 * keys and the session. The next load is then a first run. Rejects if any part
 * fails; the session goes last, so calling it again picks up what is left.
 */
export async function clearLocalAccount(): Promise<void> {
  if (typeof caches !== 'undefined') {
    for (const name of await caches.keys()) {
      if (name.startsWith(CACHE_PREFIX)) await caches.delete(name);
    }
  }
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(APP_KEY_PREFIX)) localStorage.removeItem(key);
  }

  endingSessionCount += 1;
  try {
    const { error } = await getSupabaseClient().auth.signOut({ scope: 'local' });
    if (error) throw error;
  } finally {
    endingSessionCount -= 1;
  }
}
