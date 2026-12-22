import { act, fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { LoadError } from './load-error';

it('shows that a retry is running, and stops when it is done', async () => {
  let finish!: () => void;
  const onRetry = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
  render(<LoadError what="contacts" error="offline" onRetry={onRetry} />);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retry' })); });
  expect(screen.getByRole('button', { name: 'Retrying...' })).toBeDisabled();
  await act(async () => finish());
  expect(screen.getByRole('button', { name: 'Retry' })).toBeEnabled();
});

// React holds a page change back while a transition is running.
it('does not hold up moving to another page while a retry is running', async () => {
  render(
    <MemoryRouter>
      <Link to="/settings">Settings</Link>
      <Routes>
        <Route path="/" element={<LoadError what="events" error="offline" onRetry={() => new Promise(() => {})} />} />
        <Route path="/settings" element={<h1>Settings page</h1>} />
      </Routes>
    </MemoryRouter>
  );
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retry' })); });
  await act(async () => { fireEvent.click(screen.getByRole('link', { name: 'Settings' })); });
  expect(screen.getByRole('heading', { name: 'Settings page' })).toBeInTheDocument();
});
