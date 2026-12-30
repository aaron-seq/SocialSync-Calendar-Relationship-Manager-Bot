import { useState, useEffect, useCallback, useRef } from 'react';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { EventsSDK } from '@/services/eventsSDK';
import { logger } from '@/lib/logger';
import { telemetry } from '@/utils/telemetry';
import { useRealtime } from '@/hooks/useRealtime';
import { useReloadTogether } from '@/hooks/useReloadTogether';
import { isSupabaseConfigured } from '@/services/supabase.service';
import type { Event, EventWithContact } from '@/types';

// =============================================================================
// UTILITIES
// =============================================================================

export function calculateDaysUntil(eventDate: string): number {
  return differenceInCalendarDays(parseISO(eventDate), new Date());
}

export function countByEventType(events: EventWithContact[]): Record<string, number> {
  return events.reduce((acc, event) => {
    acc[event.eventType] = (acc[event.eventType] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);
}

export function getEventsInRange(events: EventWithContact[], days: number): EventWithContact[] {
  const today = new Date();

  return events.filter(event => {
    const daysUntil = differenceInCalendarDays(parseISO(event.eventDate), today);
    return daysUntil >= 0 && daysUntil <= days;
  });
}

// =============================================================================
// REACT HOOKS
// =============================================================================

interface EventsState {
  events: EventWithContact[];
  isLoading: boolean;
  error: string | null;
}

export function useEvents() {
  const [state, setState] = useState<EventsState>({
    events: [],
    isLoading: true,
    error: null,
  });

  // Only the first load shows the loading state. Later refetches (after a
  // write or a realtime event) keep the current list, and any open form, on screen.
  const hasLoadedRef = useRef(false);
  const requestIdRef = useRef(0);

  const fetchEvents = useCallback(async () => {
    // Nothing to fetch without a database. Avoids a throw-and-log storm on
    // first paint when the app is unconfigured.
    if (!isSupabaseConfigured()) {
      requestIdRef.current += 1;
      setState({ events: [], isLoading: false, error: null });
      return;
    }

    const requestId = ++requestIdRef.current;

    // An earlier error stays until this result is in: clearing it now would
    // show a failed load as an empty calendar for as long as the retry takes.
    setState(prev => ({ ...prev, isLoading: !hasLoadedRef.current }));

    // SDK handles mapping and error normalization
    const result = await EventsSDK.getEvents();
    if (requestId !== requestIdRef.current) return;
    hasLoadedRef.current = true;

    if (result.success) {
      setState({
        events: result.data,
        isLoading: false,
        error: null,
      });
      telemetry.track('events.loaded', { count: result.data.length });
    } else {
      // Keep whatever is on screen: a failed background refetch must not
      // empty the list (it would read as "No events yet").
      setState(prev => ({
        events: prev.events,
        isLoading: false,
        error: result.error.message,
      }));
      logger.error('Failed to load events', { error: result.error });
    }
  }, []);

  useReloadTogether('events', state.error !== null, fetchEvents);

  // Subscribe to real-time changes
  useRealtime({
    table: 'events',
    onInsert: () => fetchEvents(),
    onUpdate: () => fetchEvents(),
    onDelete: () => fetchEvents(),
  });

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  const addEvent = useCallback(async (data: Partial<Event>) => {
    const result = await EventsSDK.createEvent(data);
    if (result.success) {
      fetchEvents();
      return result.data;
    } else {
      throw result.error;
    }
  }, [fetchEvents]);

  // No SDK support or caller yet. Fail loudly rather than report a save that never happened.
  const updateEvent = useCallback(async (_id: string, _updates: Partial<Event>): Promise<never> => {
    throw new Error('Editing events is not supported yet');
  }, []);

  /**
   * Deletes the event row and with it every occurrence of a recurring event.
   * Pass the base row id (`seriesId`). Resolves `true` on success; rejects with
   * the SDK error otherwise. Refetches either way so the list matches the database.
   */
  const deleteEvent = useCallback(async (seriesId: string) => {
    const result = await EventsSDK.deleteEvent(seriesId);
    // As in the contacts bloc: drop it now, because the refetch can fail.
    if (result.success) setState(prev => ({ ...prev, events: prev.events.filter(e => e.seriesId !== seriesId) }));
    fetchEvents();
    if (!result.success) throw result.error;
    return true;
  }, [fetchEvents]);

  return {
    ...state,
    refetch: fetchEvents,
    addEvent,
    updateEvent,
    deleteEvent
  };
}
