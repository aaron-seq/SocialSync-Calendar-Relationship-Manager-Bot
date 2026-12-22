import { afterEach, describe, expect, it, vi } from 'vitest';
import { logger } from '@/lib/logger';
import { telemetry } from './telemetry';

describe('telemetry.trackError', () => {
  afterEach(() => vi.restoreAllMocks());

  it('keeps the code and hint of a Supabase error and leaves out details', () => {
    const spy = vi.spyOn(logger, 'error').mockImplementation(() => {});
    const supabaseError = {
      code: '42501',
      hint: null,
      details: 'Failing row contains (secret)',
      message: 'new row violates row-level security policy for table "contacts"',
    } as unknown as Error;

    telemetry.trackError(supabaseError, 'ContactsSDK.createContact');

    const context = spy.mock.calls[0][1] as Record<string, unknown>;
    expect(context.code).toBe('42501');
    expect(context.message).toContain('row-level security');
    expect(context).not.toHaveProperty('details');
    expect(context).not.toHaveProperty('hint');
  });

  it('logs ordinary errors without a code', () => {
    const spy = vi.spyOn(logger, 'error').mockImplementation(() => {});
    telemetry.trackError(new Error('boom'), 'Somewhere');
    const context = spy.mock.calls[0][1] as Record<string, unknown>;
    expect(context).toMatchObject({ name: 'Error', message: 'boom' });
    expect(context).not.toHaveProperty('code');
  });
});
