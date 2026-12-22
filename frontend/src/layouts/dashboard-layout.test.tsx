import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardLayout } from './dashboard-layout';
import { useContacts } from '@/bloc/contacts/contacts.bloc';
import { useMessages } from '@/bloc/messages/messages.bloc';

vi.mock('@/bloc/contacts/contacts.bloc', () => ({ useContacts: vi.fn() }));
vi.mock('@/bloc/messages/messages.bloc', () => ({ useMessages: vi.fn() }));

const refetchContacts = vi.fn();
const refetchDrafts = vi.fn();

function show({ contacts = {}, messages = {} }: { contacts?: object; messages?: object } = {}) {
  vi.mocked(useContacts).mockReturnValue({
    contacts: [], isLoading: false, error: null, refetch: refetchContacts, ...contacts,
  } as unknown as ReturnType<typeof useContacts>);
  vi.mocked(useMessages).mockReturnValue({
    drafts: [], isLoading: false, error: null, refetch: refetchDrafts, ...messages,
  } as unknown as ReturnType<typeof useMessages>);
  render(<MemoryRouter><DashboardLayout /></MemoryRouter>);
}

describe('DashboardLayout header', () => {
  beforeEach(() => vi.clearAllMocks());

  it('says everything is healthy only when both lists loaded', () => {
    show();
    expect(screen.getByText('Everything looks healthy today')).toBeInTheDocument();
  });

  it.each([
    ['contacts', { contacts: { error: 'offline' } }],
    ['drafts', { messages: { error: 'offline' } }],
  ])('says loading failed when %s could not be loaded, and retries both', (_name, state) => {
    show(state);
    expect(screen.queryByText(/looks healthy/i)).not.toBeInTheDocument();
    expect(screen.getByText(/could not load your latest data/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^retry$/i }));
    expect(refetchContacts).toHaveBeenCalledOnce();
    expect(refetchDrafts).toHaveBeenCalledOnce();
  });

  it('does not say in the notification list that nothing needs attention when loading failed', () => {
    show({ contacts: { error: 'offline' } });
    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    expect(screen.getByRole('menu')).toHaveTextContent('Could not load your latest data.');
    expect(screen.getByRole('menu')).not.toHaveTextContent('Nothing needs your attention');
  });

  it('makes no claim while the first load is running', () => {
    show({ contacts: { isLoading: true } });
    expect(screen.queryByText(/looks healthy/i)).not.toBeInTheDocument();
  });

  it('does not say in the notification list that nothing needs attention while drafts load', () => {
    show({ messages: { isLoading: true } });
    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    expect(screen.getByRole('menu')).toHaveTextContent('Loading');
    expect(screen.getByRole('menu')).not.toHaveTextContent('Nothing needs your attention');
  });

  it('asks for browser permission from its own button, not when the list opens', async () => {
    const requestPermission = vi.fn().mockResolvedValue('granted');
    vi.stubGlobal('Notification', { permission: 'default', requestPermission });
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    expect(requestPermission).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Enable browser notifications' }));
    expect(await screen.findByText('Browser notifications enabled')).toBeInTheDocument();
    expect(requestPermission).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });

  it('names the navigation links when only their icons show', () => {
    show();
    for (const link of screen.getAllByRole('link')) expect(link).toHaveAttribute('aria-label');
    expect(screen.getByRole('link', { name: 'Settings' })).toBeInTheDocument();
  });

  it("greets every user without someone else's name", () => {
    show();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Welcome back$/);
    expect(document.body).not.toHaveTextContent(/Aaron/);
    expect(screen.queryByText('A')).not.toBeInTheDocument();
  });
});
