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

describe('Calendar filter', () => {
  const alice = event({});
  const bob = event({ id: 'e2', seriesId: 'e2', contactName: 'Bob', eventType: 'ANNIVERSARY', significanceLevel: 'HIGH' });
  const cara = event({ id: 'e3', seriesId: 'e3', contactName: 'Cara', eventDate: '2027-02-01', significanceLevel: 'HIGH' });

  const shown = () => ['Alice', 'Bob', 'Cara'].filter(name => screen.queryByRole('heading', { name }));
  const counts = () => ['Total Events', 'Birthdays', 'High Significance']
    .map(label => Number(screen.getByText(label).nextElementSibling?.textContent));
  const chooseType = (value: string) =>
    fireEvent.change(screen.getByLabelText('Event type'), { target: { value } });

  it('narrows the timeline and every count, and clearing restores all events', () => {
    renderCalendar([alice, bob, cara]);
    const button = screen.getByRole('button', { name: 'Filter' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(counts()).toEqual([3, 2, 2]);
    expect(screen.getByText('2 events')).toBeInTheDocument();

    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    chooseType('BIRTHDAY');
    expect(shown()).toEqual(['Alice', 'Cara']);
    expect(counts()).toEqual([2, 2, 1]);
    expect(screen.queryByText('2 events')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox', { name: 'High significance only' }));
    expect(shown()).toEqual(['Cara']);
    expect(counts()).toEqual([1, 1, 1]);
    expect(button).toHaveTextContent('Filter (2 on)');

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(shown()).toEqual(['Alice', 'Bob', 'Cara']);
    expect(counts()).toEqual([3, 2, 2]);
    expect(button).toHaveTextContent(/^Filter$/);
    expect(button).toHaveFocus();
  });

  it('closes on Escape, returns focus to the button and keeps the filter', () => {
    renderCalendar([alice, bob]);
    const button = screen.getByRole('button', { name: 'Filter' });
    fireEvent.click(button);
    chooseType('ANNIVERSARY');

    const select = screen.getByLabelText('Event type');
    select.focus();
    fireEvent.keyDown(select, { key: 'Escape' });

    expect(screen.queryByLabelText('Event type')).not.toBeInTheDocument();
    expect(button).toHaveFocus();
    expect(shown()).toEqual(['Bob']);
  });

  it('says nothing matches, rather than that there are no events, and offers to clear', () => {
    renderCalendar([alice]);
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    chooseType('WEDDING');
    fireEvent.keyDown(screen.getByLabelText('Event type'), { key: 'Escape' });

    expect(screen.getByText('No events match these filters')).toBeInTheDocument();
    expect(screen.queryByText('No events yet')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(shown()).toEqual(['Alice']);
  });
});

describe('Calendar when contacts fail to load', () => {
  it('shows the error with Retry instead of asking to add contacts', async () => {
    mockContacts([], 'Network error');
    renderCalendar([]);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Could not load contacts: Network error');
    expect(screen.queryByText(/Add contacts first/)).not.toBeInTheDocument();

    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(refetchContacts).toHaveBeenCalledTimes(1);
    expect(await within(alert).findByRole('button', { name: 'Retry' })).toBeEnabled();
  });

  it('still asks to add contacts when there are none', () => {
    mockContacts([]);
    renderCalendar([]);

    expect(screen.getByText('Add contacts first before creating events')).toBeInTheDocument();
    expect(screen.getByText('Add contacts first, then create events for them')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('Calendar timeline rows', () => {
  const row = (name: string) => screen.getByRole('heading', { name }).parentElement;

  it('shows the same type label on the timeline and in event details', () => {
    renderCalendar([event({ eventType: 'HOUSE_WARMING' })]);

    fireEvent.click(screen.getByText('House Warming'));
    expect(screen.getByText('Event Type').nextElementSibling).toHaveTextContent('House Warming');
  });

  it('keeps the event name on the timeline when one is set', () => {
    renderCalendar([event({ eventType: 'CUSTOM', eventName: 'First marathon' })]);
    expect(row('Alice')).toHaveTextContent('First marathon');
  });

  it('shows the countdown, and Turns N when the birth year is known', () => {
    renderCalendar([
      event({ originalYear: 1990 }),
      event({ id: 'e2', contactName: 'Bob' }),
      event({ id: 'e3', contactName: 'Cara', eventType: 'ANNIVERSARY', originalYear: 2010 }),
      event({ id: 'e4', contactName: 'Dana', eventDate: '2026-12-23', originalYear: 1990 }),
    ]);

    expect(row('Alice')).toHaveTextContent(/in 6 days · Turns 37$/);
    expect(row('Bob')).toHaveTextContent(/in 6 days$/);
    expect(row('Dana')).toHaveTextContent(/5 days ago · Turned 36$/);
    expect(row('Cara')).toHaveTextContent(/in 6 days$/);
    expect(screen.getAllByText(/Turns/)).toHaveLength(1);
  });

  it.each([
    ['2026-12-28', 'Today'],
    ['2026-12-29', 'in 1 day'],
    ['2026-12-23', '5 days ago'],
  ])('counts %s as "%s"', (eventDate, countdown) => {
    renderCalendar([event({ eventDate })]);
    expect(within(row('Alice')!).getByText(countdown)).toBeInTheDocument();
  });
});

it('labels the counts Upcoming, because they are not limited to this month', () => {
  renderCalendar([event({ eventDate: '2027-09-01' })]);

  expect(screen.queryByRole('heading', { name: 'This Month' })).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Upcoming' })).toBeInTheDocument();
  expect(screen.getByText('Total Events').nextElementSibling).toHaveTextContent('1');
});

describe('Calendar when events fail to load', () => {
  it('shows the error with Retry instead of the empty state', async () => {
    renderCalendar([], 'Network error');

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Could not load events: Network error');
    expect(screen.queryByText('No events yet')).not.toBeInTheDocument();
    expect(screen.getByText('Total Events').nextElementSibling).toHaveTextContent('–');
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
