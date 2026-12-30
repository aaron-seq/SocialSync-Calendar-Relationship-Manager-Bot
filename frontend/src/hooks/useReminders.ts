import { useEffect } from 'react';
import { differenceInCalendarDays, format, isValid, parseISO } from 'date-fns';
import { calculateDaysUntil, useEvents } from '@/bloc/events/events.bloc';
import { logger } from '@/lib/logger';
import { EVENT_TYPE_LABELS } from '@/utils/event-labels';

const REMINDED_PREFIX = 'socialsync:reminded:';
const REMINDED_RETENTION_DAYS = 30;

// Used only when localStorage is unavailable (blocked or private mode), so
// reminders still show once per session instead of on every check.
const remindedThisSession = new Set<string>();

/** `socialsync:reminded:<seriesId>:<occurrenceDate>:<daysBefore>`, with the occurrence's local date. */
function reminderKey(seriesId: string, eventDate: string, daysBefore: number): string {
  return `${REMINDED_PREFIX}${seriesId}:${format(parseISO(eventDate), 'yyyy-MM-dd')}:${daysBefore}`;
}

function wasReminded(key: string): boolean {
  // Check the in-memory set too: when storage is full, getItem works but
  // setItem throws, so the record only exists in the set.
  if (remindedThisSession.has(key)) return true;
  try {
    return localStorage.getItem(key) !== null;
  } catch {
    return false;
  }
}

function markReminded(key: string): void {
  try {
    localStorage.setItem(key, new Date().toISOString());
  } catch {
    remindedThisSession.add(key);
  }
}

/** Removes reminder records whose occurrence is more than 30 days past, and unreadable ones. */
function pruneReminded(today: Date): void {
  try {
    const stale: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(REMINDED_PREFIX)) continue;
      const parts = key.slice(REMINDED_PREFIX.length).split(':');
      const occurrence = parts.length >= 3 ? parseISO(parts[parts.length - 2]) : new Date(NaN);
      if (!isValid(occurrence) || differenceInCalendarDays(today, occurrence) > REMINDED_RETENTION_DAYS) {
        stale.push(key);
      }
    }
    stale.forEach(key => localStorage.removeItem(key));
  } catch {
    // Storage unavailable: nothing persisted to prune.
  }
}

export function useReminders() {
  const { events } = useEvents();

  useEffect(() => {
    if (events.length === 0 || typeof Notification === 'undefined') return;

    const checkReminders = () => {
      if (Notification.permission !== 'granted') return;

      pruneReminded(new Date());

      events.forEach(event => {
        const daysUntil = calculateDaysUntil(event.eventDate);
        const reminderDays = event.reminderDaysBefore || [];

        if (!reminderDays.includes(daysUntil)) return;

        // One notification per occurrence per reminder day, across re-checks, refetches and reloads.
        const key = reminderKey(event.seriesId, event.eventDate, daysUntil);
        if (wasReminded(key)) return;

        try {
          const typeLabel = EVENT_TYPE_LABELS[event.eventType];
          new Notification(`Upcoming Event: ${event.eventName || typeLabel}`, {
            body: `${daysUntil === 0 ? 'Today' : `In ${daysUntil} days`}: ${typeLabel} for ${event.contactName}`,
            icon: '/icon-192.png'
          });
        } catch {
          // Some browsers grant permission but only support persistent notifications.
          logger.warn('Browser could not show a reminder');
          return;
        }
        markReminded(key);
        logger.info('Reminder triggered', { eventId: event.seriesId, daysUntil });
      });
    };

    // Check on mount and every hour
    checkReminders();
    const interval = setInterval(checkReminders, 60 * 60 * 1000);

    return () => clearInterval(interval);
  }, [events]);
}
