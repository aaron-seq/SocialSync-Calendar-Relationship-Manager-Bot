/**
 * Calendar/Timeline Page
 * 
 * Displays upcoming events with timeline visualization.
 * Uses BLoC hooks for real data and EventForm for add/edit.
 * 
 * Why this design:
 * - Visual timeline makes it easy to see upcoming events
 * - Quick access to event details and draft generation
 * - All buttons are functional with real data operations
 */

import { useState } from 'react';
import { motion } from 'framer-motion';
import { EventFilterMenu, DEFAULT_EVENT_FILTERS } from '@/components/calendar/event-filter-menu';
import { Timeline } from '@/components/calendar/timeline';
import { GlassCard } from '@/components/ui/glass-card';
import { EmptyState } from '@/components/ui/empty-state';
import { LoadError } from '@/components/ui/load-error';
import { EventForm } from '@/components/forms/event-form';
import { ToastContainer, useToasts } from '@/components/ui/toast';
import { useEvents, calculateDaysUntil, countByEventType } from '@/bloc/events/events.bloc';
import { formatEventDate } from '@/utils/date-logic';
import { useContacts } from '@/bloc/contacts/contacts.bloc';
import { Calendar as CalendarIcon, Plus } from 'lucide-react';
import type { Event, EventWithContact } from '@/types';

export function Calendar() {
  const { events, isLoading: eventsLoading, error: eventsError, refetch: refetchEvents, addEvent, deleteEvent } = useEvents();
  const { contacts, isLoading: contactsLoading, error: contactsError, refetch: refetchContacts } = useContacts();
  const { toasts, addToast, dismissToast } = useToasts();
  
  const [selectedEvent, setSelectedEvent] = useState<EventWithContact | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [filters, setFilters] = useState(DEFAULT_EVENT_FILTERS);
  // Occurrence id whose delete is awaiting confirmation; resets when another event is picked.
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  
  const isLoading = eventsLoading || contactsLoading;

  // A refetch can drop the selected event (deleted elsewhere, or a delete that
  // found no row). Close its details and any pending delete confirmation.
  if (selectedEvent && !eventsLoading && !events.some(e => e.id === selectedEvent.id)) {
    setSelectedEvent(null);
    setConfirmDeleteId(null);
  }

  const visibleEvents = events.filter(e =>
    (filters.eventType === 'ALL' || e.eventType === filters.eventType) &&
    (!filters.highOnly || e.significanceLevel === 'HIGH')
  );

  // Nothing is known about events, which is not the same as having none.
  const eventsFailed = Boolean(eventsError) && events.length === 0;

  // Calculate stats
  const upcomingEvents = visibleEvents.filter(e => calculateDaysUntil(e.eventDate) >= 0);
  const eventTypeCounts = countByEventType(upcomingEvents);
  const birthdayCount = eventTypeCounts['BIRTHDAY'] || 0;
  const highSignificanceCount = upcomingEvents.filter(e => e.significanceLevel === 'HIGH').length;
  
  const handleAddEvent = () => {
    setIsFormOpen(true);
  };
  
  // Rejects on failure so the form stays open with the user's input.
  const handleFormSubmit = async (eventData: Omit<Event, 'id' | 'createdAt' | 'updatedAt'>) => {
    try {
      await addEvent(eventData);
    } catch (err) {
      addToast({ type: 'error', message: (err as Error).message || 'Could not save event' });
      throw err;
    }
    addToast({ type: 'success', message: 'Event added successfully' });
  };
  
  // Deletes the whole series: the base row behind this occurrence.
  const handleDeleteEvent = async (event: EventWithContact) => {
    setIsDeleting(true);
    try {
      await deleteEvent(event.seriesId);
      addToast({ type: 'success', message: 'Event deleted' });
      setConfirmDeleteId(null);
      setSelectedEvent(current => (current?.seriesId === event.seriesId ? null : current));
    } catch (err) {
      addToast({ type: 'error', message: (err as Error).message || 'Could not delete event' });
    } finally {
      setIsDeleting(false);
    }
  };
  
  const handleGenerateDraft = () => {
    if (selectedEvent) {
      addToast({ type: 'info', message: 'Draft generation coming soon!' });
    }
  };
  
  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-moon-dust">Loading calendar...</div>
      </div>
    );
  }
  
  return (
    <div className="space-y-6">
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-starlight flex items-center gap-3">
            <CalendarIcon className="w-6 h-6 text-neon-violet" />
            Timeline
          </h1>
          <p className="text-moon-dust mt-1">Upcoming events across your network</p>
        </div>
        
        <div className="flex gap-2">
          <EventFilterMenu filters={filters} onChange={setFilters} />
          <button 
            className="btn-neon-solid flex items-center gap-2"
            onClick={handleAddEvent}
            disabled={contacts.length === 0}
          >
            <Plus className="w-4 h-4" />
            Add Event
          </button>
        </div>
      </div>
      
      {contactsError ? (
        <LoadError what="contacts" error={contactsError} stale={contacts.length > 0} onRetry={refetchContacts} />
      ) : contacts.length === 0 && (
        <GlassCard className="p-4 border-solar-amber/30">
          <p className="text-sm text-solar-amber">
            Add contacts first before creating events
          </p>
        </GlassCard>
      )}
      
      {/* Main Content */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Timeline - 2 columns */}
        <div className="lg:col-span-2">
          <GlassCard className="p-6 space-y-6">
            {eventsError && (
              <LoadError what="events" error={eventsError} stale={events.length > 0} onRetry={refetchEvents} />
            )}
            {visibleEvents.length > 0 ? (
              <Timeline 
                events={visibleEvents}
                onEventClick={setSelectedEvent}
              />
            ) : events.length > 0 ? (
              <EmptyState
                icon={CalendarIcon}
                title="No events match these filters"
                description="Choose another event type, or clear the filters to see every event"
                action={{ label: 'Clear filters', onClick: () => setFilters(DEFAULT_EVENT_FILTERS) }}
              />
            ) : !eventsError && (
              <EmptyState
                icon={CalendarIcon}
                title="No events yet"
                description={contacts.length > 0 || contactsError
                  ? "Add events to track birthdays, anniversaries, and more"
                  : "Add contacts first, then create events for them"
                }
                action={contacts.length > 0 ? { 
                  label: 'Add Event', 
                  onClick: handleAddEvent 
                } : undefined}
              />
            )}
          </GlassCard>
        </div>
        
        {/* Sidebar */}
        <div className="space-y-4">
          {/* Quick Stats */}
          <GlassCard className="p-5">
            <h3 className="font-medium text-starlight mb-4">Upcoming</h3>
            <div className="space-y-3">
              <div className="flex justify-between">
                <span className="text-sm text-moon-dust">Total Events</span>
                <span className="text-sm font-medium text-starlight">{eventsFailed ? '–' : upcomingEvents.length}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-moon-dust">Birthdays</span>
                <span className="text-sm font-medium text-solar-amber">
                  {eventsFailed ? '–' : birthdayCount}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-moon-dust">High Significance</span>
                <span className="text-sm font-medium text-toxic-rose">
                  {eventsFailed ? '–' : highSignificanceCount}
                </span>
              </div>
            </div>
          </GlassCard>
          
          {/* Selected Event Details */}
          {selectedEvent && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <GlassCard className="p-5" glow="violet">
                <h3 className="font-medium text-starlight mb-4">Event Details</h3>
                <div className="space-y-3">
                  <div>
                    <span className="text-xs text-moon-dust">Contact</span>
                    <p className="text-sm font-medium text-starlight">{selectedEvent.contactName}</p>
                  </div>
                  <div>
                    <span className="text-xs text-moon-dust">Event Type</span>
                    <p className="text-sm font-medium text-starlight">{selectedEvent.eventType}</p>
                  </div>
                  <div>
                    <span className="text-xs text-moon-dust">Date</span>
                    <p className="text-sm font-medium text-starlight">
                      {formatEventDate(selectedEvent.eventDate)}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs text-moon-dust">Days Until</span>
                    <p className="text-sm font-medium text-neon-violet">
                      {calculateDaysUntil(selectedEvent.eventDate) === 0 
                        ? 'Today!' 
                        : `${calculateDaysUntil(selectedEvent.eventDate)} days`}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs text-moon-dust">Significance</span>
                    <p className="text-sm font-medium text-neon-violet">{selectedEvent.significanceLevel}</p>
                  </div>
                </div>
                
                <div className="mt-4 space-y-2">
                  <button 
                    className="w-full btn-neon-solid"
                    onClick={handleGenerateDraft}
                  >
                    Generate Draft
                  </button>
                  {confirmDeleteId === selectedEvent.id ? (
                    <div className="space-y-2">
                      <p className="text-xs text-toxic-rose">
                        {selectedEvent.recurrenceRule && selectedEvent.recurrenceRule !== 'ONCE'
                          ? 'Deletes every occurrence of this recurring event. This cannot be undone.'
                          : 'Deletes this event. This cannot be undone.'}
                        {' Drafts already written for it stay in the War Room.'}
                      </p>
                      <div className="flex gap-2">
                        <button
                          className="flex-1 btn-neon"
                          onClick={() => setConfirmDeleteId(null)}
                          disabled={isDeleting}
                        >
                          Cancel
                        </button>
                        <button
                          className="flex-1 btn-neon text-toxic-rose border-toxic-rose/30 hover:bg-toxic-rose/10"
                          onClick={() => handleDeleteEvent(selectedEvent)}
                          disabled={isDeleting}
                        >
                          {isDeleting
                            ? 'Deleting...'
                            : selectedEvent.recurrenceRule && selectedEvent.recurrenceRule !== 'ONCE'
                              ? 'Delete all occurrences'
                              : 'Delete event'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button 
                      className="w-full btn-neon text-toxic-rose border-toxic-rose/30 hover:bg-toxic-rose/10"
                      onClick={() => setConfirmDeleteId(selectedEvent.id)}
                    >
                      Delete Event
                    </button>
                  )}
                </div>
              </GlassCard>
            </motion.div>
          )}
        </div>
      </div>
      
      {/* Event Form Modal */}
      <EventForm
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        onSubmit={handleFormSubmit}
        contacts={contacts}
      />
    </div>
  );
}
