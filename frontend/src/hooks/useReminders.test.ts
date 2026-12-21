import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EventWithContact } from '@/types';
import { useReminders } from './useReminders';

let mockEvents: EventWithContact[] = [];

vi.mock('@/bloc/events/events.bloc', async importOriginal => ({
  ...(await importOriginal<typeof import('@/bloc/events/events.bloc')>()),
  useEvents: () => ({ events: mockEvents }),
}));

function occurrence(overrides: Partial<EventWithContact> = {}): EventWithContact {
  return {
    id: 'series-1_2026',
    seriesId: 'series-1',
    contactId: 'c1',
    contactName: 'Example Contact',
    eventType: 'BIRTHDAY',
    eventName: 'Birthday',
    eventDate: '2026-12-21',
    recurrenceRule: 'YEARLY',
    significanceLevel: 'MEDIUM',
    automationOverride: 'USE_CONTACT_DEFAULT',
    reminderDaysBefore: [0],
    createdAt: '',
    updatedAt: '',
    contactHealthScore: 80,
    contactAutoPolicy: 'ALWAYS_REVIEW',
    ...overrides,
  };
}

function grantNotifications() {
  const notify = vi.fn();
  class BrowserNotification {
    static permission = 'granted';
    constructor(title: string, options: NotificationOptions) {
      notify(title, options);
    }
  }
  vi.stubGlobal('Notification', BrowserNotification);
  return notify;
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 21, 9) });
  localStorage.clear();
  mockEvents = [occurrence()];
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('keeps the app usable with loaded events on browsers without notifications', () => {
  vi.stubGlobal('Notification', undefined);
  expect(() => renderHook(() => useReminders())).not.toThrow();
});

it('does not request permission during a background reminder check', () => {
  const requestPermission = vi.fn();
  vi.stubGlobal('Notification', { permission: 'default', requestPermission });
  renderHook(() => useReminders());
  expect(requestPermission).not.toHaveBeenCalled();
});

it('shows an eligible reminder when permission is already granted', () => {
  const notify = grantNotifications();
  renderHook(() => useReminders());
  expect(notify).toHaveBeenCalledWith('Upcoming Event: Birthday',
    expect.objectContaining({ body: 'Today: BIRTHDAY for Example Contact' }));
});

it('keeps the app usable when the browser rejects the notification constructor', () => {
  class UnsupportedNotification {
    static permission = 'granted';
    constructor() {
      throw new TypeError('Nonpersistent notifications unavailable');
    }
  }
  vi.stubGlobal('Notification', UnsupportedNotification);
  expect(() => renderHook(() => useReminders())).not.toThrow();
  expect(Object.keys(localStorage)).toEqual([]);
});

describe('reminder dedupe', () => {
  beforeEach(() => {
    mockEvents = [occurrence({ eventDate: '2026-12-22', reminderDaysBefore: [1, 0] })];
  });

  it('notifies once per occurrence and reminder day across hourly re-checks', () => {
    const notify = grantNotifications();
    renderHook(() => useReminders());
    vi.advanceTimersByTime(3 * 60 * 60 * 1000);

    expect(notify).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('socialsync:reminded:series-1:2026-12-22:1')).not.toBeNull();
  });

  it('does not notify again when a refetch delivers the same rows in a new array', () => {
    const notify = grantNotifications();
    const { rerender } = renderHook(() => useReminders());
    mockEvents = mockEvents.map(event => ({ ...event }));
    rerender();

    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('does not notify again after the app remounts', () => {
    const notify = grantNotifications();
    renderHook(() => useReminders()).unmount();
    renderHook(() => useReminders());

    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('notifies again for the next reminder day of the same occurrence', () => {
    const notify = grantNotifications();
    renderHook(() => useReminders());
    vi.setSystemTime(new Date(2026, 11, 22, 9));
    vi.advanceTimersByTime(2 * 60 * 60 * 1000);

    expect(notify).toHaveBeenCalledTimes(2);
    expect(notify).toHaveBeenLastCalledWith('Upcoming Event: Birthday',
      expect.objectContaining({ body: 'Today: BIRTHDAY for Example Contact' }));
  });

  it('keeps different series apart', () => {
    mockEvents = [
      occurrence({ id: 'series-1_a', eventDate: '2026-12-22', reminderDaysBefore: [1] }),
      occurrence({ id: 'series-2_a', seriesId: 'series-2', eventDate: '2026-12-22', reminderDaysBefore: [1] }),
    ];
    const notify = grantNotifications();
    renderHook(() => useReminders());

    expect(notify).toHaveBeenCalledTimes(2);
  });

  it('prunes reminder records for occurrences more than 30 days old', () => {
    localStorage.setItem('socialsync:reminded:old:2026-11-01:1', '1');
    localStorage.setItem('socialsync:reminded:recent:2026-12-01:1', '1');
    localStorage.setItem('socialsync:reminded:broken', '1');
    localStorage.setItem('unrelated-key', 'keep');
    grantNotifications();
    renderHook(() => useReminders());

    expect(localStorage.getItem('socialsync:reminded:old:2026-11-01:1')).toBeNull();
    expect(localStorage.getItem('socialsync:reminded:broken')).toBeNull();
    expect(localStorage.getItem('socialsync:reminded:recent:2026-12-01:1')).not.toBeNull();
    expect(localStorage.getItem('unrelated-key')).toBe('keep');
  });

  it('still dedupes within the session when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied'); });
    const notify = grantNotifications();
    renderHook(() => useReminders());
    vi.advanceTimersByTime(2 * 60 * 60 * 1000);

    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('still dedupes when storage is full (reads work, writes throw)', () => {
    mockEvents = [occurrence({ id: 'series-full_a', seriesId: 'series-full', eventDate: '2026-12-22', reminderDaysBefore: [1] })];
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    const notify = grantNotifications();
    const { rerender } = renderHook(() => useReminders());
    vi.advanceTimersByTime(3 * 60 * 60 * 1000);
    mockEvents = mockEvents.map(event => ({ ...event }));
    rerender();

    expect(notify).toHaveBeenCalledTimes(1);
  });
});
