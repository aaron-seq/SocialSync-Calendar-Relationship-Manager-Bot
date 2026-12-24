import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { InteractionTimeline } from '@/components/contacts/interaction-timeline';
import type { InteractionLog } from '@/types';

// Local-time fixtures (no Z): the timeline formats in local time, so a UTC
// noon would read as the next day at UTC+12 and later.
const logs: InteractionLog[] = [
  { id: 'l2', contactId: 'c1', interactionType: 'CALL', platform: 'PHONE', summary: 'Planned the trip',
    interactionDate: '2026-06-15T12:00:00', createdAt: '' },
  { id: 'l1', contactId: 'c1', interactionType: 'MESSAGE_SENT', platform: 'WHATSAPP',
    interactionDate: '2026-06-01T12:00:00', createdAt: '' },
];

describe('InteractionTimeline', () => {
  it('lists entries newest first with type, channel, date and note', () => {
    render(<InteractionTimeline logs={logs} onRetry={vi.fn()} onDelete={vi.fn()} />);
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText('Call')).toBeInTheDocument();
    expect(within(items[0]).getByText(/Phone/)).toBeInTheDocument();
    expect(within(items[0]).getByText(/15 Jun 2026/)).toBeInTheDocument();
    expect(within(items[0]).getByText('Planned the trip')).toBeInTheDocument();
    expect(within(items[1]).getByText('Message sent')).toBeInTheDocument();
  });

  it('deletes one entry', async () => {
    const onDelete = vi.fn();
    render(<InteractionTimeline logs={logs} onRetry={vi.fn()} onDelete={onDelete} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Delete Call on 15 Jun 2026' })); });
    expect(onDelete).toHaveBeenCalledWith('l2');
  });

  it('shows an empty state', () => {
    render(<InteractionTimeline logs={[]} onRetry={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByText('No contact logged yet')).toBeInTheDocument();
  });

  it('shows loading and error states', async () => {
    const { rerender } = render(<InteractionTimeline logs={[]} isLoading onRetry={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    const onRetry = vi.fn().mockResolvedValue(undefined);
    rerender(<InteractionTimeline logs={[]} error="offline" onRetry={onRetry} onDelete={vi.fn()} />);
    expect(screen.getByRole('alert')).toHaveTextContent('offline');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retry' })); });
    expect(onRetry).toHaveBeenCalledOnce();
  });
});

describe('InteractionTimeline while deleting', () => {
  it('disables the trash buttons until the delete settles, so a second click does nothing', async () => {
    let finish!: () => void;
    const onDelete = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    render(<InteractionTimeline logs={logs} onRetry={vi.fn()} onDelete={onDelete} />);
    const trash = screen.getByRole('button', { name: 'Delete Call on 15 Jun 2026' });
    fireEvent.click(trash);
    expect(trash).toBeDisabled();
    fireEvent.click(trash);
    expect(onDelete).toHaveBeenCalledOnce();
    await act(async () => { finish(); });
    expect(trash).toBeEnabled();
  });
});
