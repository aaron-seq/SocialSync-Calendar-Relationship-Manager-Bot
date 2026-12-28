import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { subDays } from 'date-fns';
import { Dashboard } from '@/pages/dashboard';
import { useContacts } from '@/bloc/contacts/contacts.bloc';
import { useEvents } from '@/bloc/events/events.bloc';
import { useDrafts } from '@/bloc/messages/messages.bloc';
import { useInteractions } from '@/bloc/interactions/interactions.bloc';
import type { Contact, EventWithContact } from '@/types';

vi.mock('@/bloc/contacts/contacts.bloc', async importOriginal => ({
  ...await importOriginal<typeof import('@/bloc/contacts/contacts.bloc')>(),
  useContacts: vi.fn(),
}));
vi.mock('@/bloc/interactions/interactions.bloc', async importOriginal => ({
  ...await importOriginal<typeof import('@/bloc/interactions/interactions.bloc')>(),
  useInteractions: vi.fn(),
}));
vi.mock('@/bloc/events/events.bloc', async importOriginal => ({
  ...await importOriginal<typeof import('@/bloc/events/events.bloc')>(),
  useEvents: vi.fn(),
}));
vi.mock('@/bloc/messages/messages.bloc', () => ({
  useDrafts: vi.fn(),
}));
vi.mock('@/components/orbit-view/orbit-view', () => ({ OrbitView: () => null }));

const person = (i: number, daysAgo: number | null): Contact => ({
  id: `c${i}`, userId: 'u1', fullName: `Person ${i}`, relationType: 'FRIEND', intimacyLevel: 5,
  defaultChannel: 'SMS', defaultAutoPolicy: 'ALWAYS_REVIEW', healthScore: 50, ghostingRiskScore: 0,
  lastInteractionDate: daysAgo === null ? undefined : subDays(new Date(), daysAgo).toISOString(),
  createdAt: '', updatedAt: '',
});

const quickLog = vi.fn();
const undo = vi.fn();
const refetch = vi.fn();
const refetchEvents = vi.fn();
const refetchDrafts = vi.fn();
const generateDraft = vi.fn();

function mockContacts(contacts: Contact[], error: string | null = null) {
  vi.mocked(useContacts).mockReturnValue({
    contacts, isLoading: false, error, refetch,
    addContact: vi.fn(), updateContact: vi.fn(), deleteContact: vi.fn(),
  });
}

function mockDrafts(error: string | null = null, isLoading = false) {
  vi.mocked(useDrafts).mockReturnValue({
    drafts: [], isLoading, isGenerating: false, error, refetch: refetchDrafts, generateDraft,
    approveDraft: vi.fn(), updateDraft: vi.fn(), rejectDraft: vi.fn(), markSent: vi.fn(), undoMarkSent: vi.fn(),
  });
}

function mockEvents(events: EventWithContact[], error: string | null = null) {
  vi.mocked(useEvents).mockReturnValue({
    events, isLoading: false, error, refetch: refetchEvents,
    addEvent: vi.fn(), updateEvent: vi.fn(), deleteEvent: vi.fn(),
  });
}

const event = (over: Partial<EventWithContact>): EventWithContact => ({
  id: 'e1', seriesId: 'e1', contactId: 'c1', contactName: 'Alice', eventType: 'BIRTHDAY',
  eventDate: new Date().toISOString(), recurrenceRule: 'YEARLY', significanceLevel: 'MEDIUM',
  automationOverride: 'USE_CONTACT_DEFAULT', reminderDaysBefore: [], createdAt: '', updatedAt: '',
  contactHealthScore: 80, contactAutoPolicy: 'ALWAYS_REVIEW', ...over,
});

function Where() {
  const location = useLocation();
  return <p>at {location.pathname}{location.search}</p>;
}

function renderDashboard() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/contacts" element={<Where />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  const contacts = [
    ...Array.from({ length: 7 }, (_, i) => person(i, 40 + i)),
    person(20, null),
    person(21, 1),
  ];
  mockContacts(contacts);
  mockDrafts();
  refetch.mockResolvedValue(undefined);
  refetchDrafts.mockResolvedValue(undefined);
  mockEvents([]);
  refetchEvents.mockResolvedValue(undefined);
  quickLog.mockResolvedValue({ id: 'log-1' });
  undo.mockResolvedValue(undefined);
  vi.mocked(useInteractions).mockReturnValue({
    logs: [], isLoading: false, error: null, isLogging: () => false,
    refetch: vi.fn(), quickLog, remove: undo, undo,
  });
});

describe('Dashboard when contacts or drafts fail to load', () => {
  it('shows the contacts error with Retry and no good news about contacts', async () => {
    mockContacts([], 'Network error');
    renderDashboard();

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Could not load contacts: Network error');
    expect(screen.queryAllByText('N/A')).toHaveLength(0);
    expect(screen.getAllByText('–').length).toBeGreaterThanOrEqual(3);
    for (const goodNews of [
      'All relationships healthy', 'Add contacts to start', 'Add contacts to track', 'No contacts yet', '0 contacts', /Nobody is due/,
    ]) {
      expect(screen.queryByText(goodNews)).not.toBeInTheDocument();
    }

    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(await within(alert).findByRole('button', { name: 'Retry' })).toBeEnabled();
  });

  it('keeps loaded contacts when a refresh fails', () => {
    mockContacts([person(6, 46)], 'Network error');
    renderDashboard();

    expect(screen.getByRole('alert')).toHaveTextContent('Could not refresh contacts: Network error');
    expect(screen.getByText('Person 6')).toBeInTheDocument();
    expect(screen.getByText('1 in network')).toBeInTheDocument();
  });

  it('shows the drafts error with Retry instead of "No pending drafts"', async () => {
    mockDrafts('Network error');
    renderDashboard();

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Could not load drafts: Network error');
    expect(screen.queryByText('No pending drafts')).not.toBeInTheDocument();

    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(refetchDrafts).toHaveBeenCalledTimes(1);
    expect(await within(alert).findByRole('button', { name: 'Retry' })).toBeEnabled();
  });

  it('does not say there are no drafts before they have loaded', () => {
    mockDrafts(null, true);
    renderDashboard();
    expect(screen.queryByText('No pending drafts')).not.toBeInTheDocument();
  });

  it('still shows the empty states when nothing failed', () => {
    mockContacts([]);
    renderDashboard();

    expect(screen.getByText('No contacts yet')).toBeInTheDocument();
    expect(screen.getByText('All relationships healthy')).toBeInTheDocument();
    expect(screen.getByText('No pending drafts')).toBeInTheDocument();
    expect(screen.getByText(/Nobody is due/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('Dashboard: Generate Draft', () => {
  it('shows the error and keeps the dialog open when generating fails', async () => {
    generateDraft.mockRejectedValue(new Error('Contact not found'));
    renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: 'Generate Draft' }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'c6' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));

    expect(await screen.findByText('Contact not found')).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveValue('c6');
  });

  it('keeps the dialog open and disables close controls while generating', () => {
    vi.mocked(useDrafts).mockReturnValue({
      drafts: [], isLoading: false, isGenerating: true, error: null, refetch: refetchDrafts, generateDraft,
      approveDraft: vi.fn(), updateDraft: vi.fn(), rejectDraft: vi.fn(), markSent: vi.fn(), undoMarkSent: vi.fn(),
    });
    renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: 'Generate Draft' }));
    const closeBtn = screen.getByRole('button', { name: 'Close modal' });
    const cancelBtn = screen.getByRole('button', { name: 'Cancel' });
    expect(closeBtn).toBeDisabled();
    expect(cancelBtn).toBeDisabled();
    fireEvent.click(closeBtn);
    fireEvent.click(cancelBtn);
    expect(screen.getByRole('combobox')).toBeInTheDocument();
  });
});

describe('Dashboard: Upcoming list', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('shows Turns N only for birthdays with a known birth year, and the same countdowns', () => {
    vi.setSystemTime(new Date(2026, 11, 28, 12));
    mockEvents([
      event({ id: 'e1', contactName: 'Alice', eventDate: '2026-12-28' }),
      event({ id: 'e2', contactName: 'Bob', eventDate: '2026-12-29', eventType: 'ANNIVERSARY', originalYear: 2010 }),
      event({ id: 'e3', contactName: 'Cara', eventDate: '2027-01-03', originalYear: 1990 }),
    ]);
    renderDashboard();

    const row = (name: string) => screen.getByText(name).parentElement!.parentElement;
    expect(row('Alice')).toHaveTextContent('AliceBIRTHDAYToday');
    expect(row('Bob')).toHaveTextContent('BobANNIVERSARY1d');
    expect(row('Cara')).toHaveTextContent('CaraBIRTHDAY · Turns 376d');
  });
});

describe('Dashboard: Upcoming when events fail to load', () => {
  it('shows the error with Retry instead of the empty state', async () => {
    mockEvents([], 'Network error');
    renderDashboard();

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Could not load events: Network error');
    expect(screen.queryByText('No upcoming events')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add Event' })).not.toBeInTheDocument();

    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(refetchEvents).toHaveBeenCalledTimes(1);
    expect(await within(alert).findByRole('button', { name: 'Retry' })).toBeEnabled();
  });

  it('keeps the loaded events below the error', () => {
    mockEvents([event({})], 'Network error');
    renderDashboard();

    expect(screen.getByRole('alert')).toHaveTextContent('Could not refresh events: Network error');
    expect(screen.getByText('Alice')).toBeInTheDocument();
  });

  it('still shows the empty state when there is no error', () => {
    renderDashboard();
    expect(screen.getByText('No upcoming events')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('Dashboard: Reach out today', () => {
  it('shows the 5 most overdue, never the never-contacted, and links to all', () => {
    renderDashboard();
    expect(useInteractions).toHaveBeenCalledWith(null, { onChange: refetch });
    const card = screen.getByText('Reach out today').closest('div')!.parentElement!;
    expect(card.querySelectorAll('li')).toHaveLength(5);
    expect(screen.getByText('Person 6')).toBeInTheDocument();
    expect(screen.queryByText('Person 1')).not.toBeInTheDocument();
    expect(screen.queryByText('Person 20')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'View all 7' }));
    expect(screen.getByText('at /contacts?due=reach_out')).toBeInTheDocument();
  });

  it('quick-logs from the card with undo', async () => {
    renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: 'Log contact with Person 6' }));
    expect(quickLog).toHaveBeenCalledWith(expect.objectContaining({ id: 'c6' }));
    expect(await screen.findByText('Logged contact with Person 6')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(undo).toHaveBeenCalledWith('log-1');
    expect(await screen.findByText('Contact log removed')).toBeInTheDocument();
  });

  it('reports a failed quick log', async () => {
    quickLog.mockRejectedValue(new Error('Offline'));
    renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: 'Log contact with Person 6' }));
    expect(await screen.findByText('Offline')).toBeInTheDocument();
  });
});
