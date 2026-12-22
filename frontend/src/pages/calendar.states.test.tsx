import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useContacts } from '@/bloc/contacts/contacts.bloc';
import { useEvents } from '@/bloc/events/events.bloc';
import type { Contact, EventWithContact } from '@/types';
import { Calendar } from './calendar';

vi.mock('@/bloc/contacts/contacts.bloc', async importOriginal => ({
  ...await importOriginal<typeof import('@/bloc/contacts/contacts.bloc')>(),
  useContacts: vi.fn(),
}));
vi.mock('@/bloc/events/events.bloc', async importOriginal => ({
  ...await importOriginal<typeof import('@/bloc/events/events.bloc')>(),
  useEvents: vi.fn(),
}));

const event = (over: Partial<EventWithContact>): EventWithContact => ({
  id: 'e1', seriesId: 'e1', contactId: 'c1', contactName: 'Alice', eventType: 'BIRTHDAY',
  eventDate: '2027-01-03', recurrenceRule: 'YEARLY', significanceLevel: 'MEDIUM',
  automationOverride: 'USE_CONTACT_DEFAULT', reminderDaysBefore: [], createdAt: '', updatedAt: '',
  contactHealthScore: 80, contactAutoPolicy: 'ALWAYS_REVIEW', ...over,
});

const refetchEvents = vi.fn();
const refetchContacts = vi.fn();

function renderCalendar(events: EventWithContact[], error: string | null = null) {
  vi.mocked(useEvents).mockReturnValue({
    events, isLoading: false, error, refetch: refetchEvents,
    addEvent: vi.fn(), updateEvent: vi.fn(), deleteEvent: vi.fn(),
  });
  return render(<Calendar />);
}

function mockContacts(contacts: Contact[], error: string | null = null) {
  vi.mocked(useContacts).mockReturnValue({
    contacts, isLoading: false, error, refetch: refetchContacts,
    addContact: vi.fn(), updateContact: vi.fn(), deleteContact: vi.fn(),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.setSystemTime(new Date(2026, 11, 28, 12));
  refetchEvents.mockResolvedValue(undefined);
  refetchContacts.mockResolvedValue(undefined);
  mockContacts([{ id: 'c1', fullName: 'Alice' } as Contact]);
});

afterEach(() => vi.useRealTimers());

describe('Calendar when events fail to load', () => {
  it('shows the error with Retry instead of the empty state', async () => {
    renderCalendar([], 'Network error');

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Could not load events: Network error');
    expect(screen.queryByText('No events yet')).not.toBeInTheDocument();
    // Only the page header's button; no call to action in place of the list.
    expect(screen.getAllByRole('button', { name: 'Add Event' })).toHaveLength(1);

    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(refetchEvents).toHaveBeenCalledTimes(1);
    expect(await within(alert).findByRole('button', { name: 'Retry' })).toBeEnabled();
  });

  it('keeps a loaded timeline below the error', () => {
    renderCalendar([event({})], 'Network error');

    expect(screen.getByRole('alert')).toHaveTextContent('Could not refresh events: Network error');
    expect(screen.getByRole('heading', { name: 'Alice' })).toBeInTheDocument();
  });

  it('still shows the empty state when there is no error', () => {
    renderCalendar([]);

    expect(screen.getByText('No events yet')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Add Event' })).toHaveLength(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
