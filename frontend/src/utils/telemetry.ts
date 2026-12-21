/**
 * Dev-only event and latency logging. Nothing is stored or sent anywhere;
 * add a transport here if analytics are ever wanted.
 */

import { logger } from '@/lib/logger';

type Properties = Record<string, any>;

function track(eventName: string, properties?: Properties) {
  logger.debug(`telemetry: ${eventName}`, properties);
}

function trackDuration(name: string, durationMs: number, properties?: Properties) {
  track(`performance.${name}`, { ...properties, duration: Math.round(durationMs), metricType: 'latency' });
}

async function measure<T>(name: string, fn: () => Promise<T>, properties?: Properties): Promise<T> {
  const start = performance.now();
  try {
    const result = await fn();
    trackDuration(name, performance.now() - start, { ...properties, status: 'success' });
    return result;
  } catch (error) {
    trackDuration(name, performance.now() - start, { ...properties, status: 'error' });
    throw error;
  }
}

function trackError(error: Error, context: string, properties?: Properties) {
  // Supabase errors are plain objects with a code and hint (for example 42501
  // for a row-level security denial). Keep those; leave out `details`, which
  // can quote row values.
  const { code, hint } = error as Error & { code?: unknown; hint?: unknown };
  logger.error(`Error in ${context}`, {
    ...properties,
    name: error.name,
    message: error.message,
    ...(code ? { code } : {}),
    ...(hint ? { hint } : {}),
    stack: error.stack,
  });
}

export const telemetry = { track, trackDuration, measure, trackError };
