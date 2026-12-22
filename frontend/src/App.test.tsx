import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { ensureSession, onSessionChange } from '@/services/supabase.service';

vi.mock('@/services/supabase.service', () => ({
  isSupabaseConfigured: () => true,
  ensureSession: vi.fn(),
  onSessionChange: vi.fn(),
}));
vi.mock('@/hooks/useReminders', () => ({ useReminders: vi.fn() }));
vi.mock('./layouts/dashboard-layout', async () => {
  const { Outlet } = await import('react-router-dom');
  return { DashboardLayout: () => <Outlet /> };
});
vi.mock('./pages/dashboard', () => ({ Dashboard: () => <input aria-label="Name" /> }));

const ok = (userId: string) => ({ success: true as const, data: userId });
const failed = (code: string, message = 'details') => ({ success: false as const, error: { code, message } });

let sessionChanged: (userId: string | null) => void;
const stopFollowing = vi.fn();

async function renderApp() {
  const view = render(<MemoryRouter><App /></MemoryRouter>);
  await act(async () => {});
  return view;
}

const click = async (name: RegExp) => {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name })); });
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(ensureSession).mockResolvedValue(ok('user-1'));
  vi.mocked(onSessionChange).mockImplementation(callback => {
    sessionChanged = callback;
    return stopFollowing;
  });
});

describe('App session', () => {
  it('keeps a half-typed form when the token is refreshed', async () => {
    await renderApp();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Al' } });
    const input = screen.getByLabelText('Name');
    act(() => sessionChanged('user-1'));
    expect(screen.getByLabelText('Name')).toBe(input);
    expect(input).toHaveValue('Al');
  });

  it('says so when the session is lost while the app is open', async () => {
    await renderApp();
    act(() => sessionChanged(null));
    expect(screen.getByRole('heading', { name: /saved sign-in is no longer valid/i })).toBeInTheDocument();
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
  });

  it('starts over with nothing on screen when another tab changes the account', async () => {
    await renderApp();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Al' } });
    act(() => sessionChanged('user-2'));
    expect(screen.getByLabelText('Name')).toHaveValue('');
  });

  it('opens the app when the session comes back by itself', async () => {
    vi.mocked(ensureSession).mockResolvedValue(failed('AUTH_ERROR'));
    await renderApp();
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
    act(() => sessionChanged('user-1'));
    expect(screen.getByLabelText('Name')).toBeInTheDocument();
  });

  it('stops following the session when it unmounts', async () => {
    (await renderApp()).unmount();
    expect(stopFollowing).toHaveBeenCalledOnce();
  });
});

describe('sign-in failures', () => {
  it('creates a new account after a lost session only on "Start fresh"', async () => {
    vi.mocked(ensureSession).mockResolvedValue(failed('SESSION_LOST'));
    await renderApp();
    expect(screen.getByRole('heading', { name: /saved sign-in is no longer valid/i })).toBeInTheDocument();

    await click(/^retry$/i);
    expect(screen.getByRole('heading', { name: /saved sign-in is no longer valid/i })).toBeInTheDocument();
    expect(vi.mocked(ensureSession).mock.calls.some(([options]) => options?.startFresh)).toBe(false);

    vi.mocked(ensureSession).mockResolvedValue(ok('user-2'));
    await click(/start fresh/i);
    expect(ensureSession).toHaveBeenLastCalledWith({ startFresh: true });
    expect(screen.getByLabelText('Name')).toBeInTheDocument();
  });

  it('gives the anonymous sign-in advice only when they are disabled', async () => {
    vi.mocked(ensureSession).mockResolvedValue(failed('ANONYMOUS_DISABLED'));
    await renderApp();
    expect(screen.getByText('Anonymous sign-ins')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^retry$/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /start fresh/i })).not.toBeInTheDocument();
  });

  // auth-js can stay stuck after a failed start (a lock another tab held), so
  // only a new page load is sure to try again.
  it('otherwise says the service could not be reached, and Retry reloads the page', async () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    vi.mocked(ensureSession).mockResolvedValue(failed('AUTH_ERROR', 'Failed to fetch'));
    await renderApp();
    expect(screen.getByText(/sign-in service could not be reached/i)).toBeInTheDocument();
    expect(screen.getByText('Failed to fetch')).toBeInTheDocument();
    expect(screen.queryByText('Anonymous sign-ins')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /start fresh/i })).not.toBeInTheDocument();

    await click(/^retry$/i);
    expect(reload).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });
});
