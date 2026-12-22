import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { subDays } from 'date-fns';
import { ReachOutCard } from '@/components/contacts/reach-out-card';
import type { Contact } from '@/types';

const NOW = new Date('2026-06-15T12:00:00Z');
const person = (i: number, daysAgo: number): Contact => ({
  id: `c${i}`, userId: 'u1', fullName: `Person ${i}`, relationType: 'FRIEND', intimacyLevel: 5,
  defaultChannel: 'SMS', defaultAutoPolicy: 'ALWAYS_REVIEW', healthScore: 50, ghostingRiskScore: 0,
  lastInteractionDate: subDays(NOW, daysAgo).toISOString(), createdAt: '', updatedAt: '',
});

describe('ReachOutCard', () => {
  it('shows at most 5 people with their due chip, and links to all of them', () => {
    const items = Array.from({ length: 7 }, (_, i) => person(i, 40 + i));
    const onViewAll = vi.fn();
    render(<ReachOutCard items={items} total={9} now={NOW} onLog={vi.fn()} onViewAll={onViewAll} />);
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(5);
    expect(within(rows[0]).getByText('Person 0')).toBeInTheDocument();
    expect(within(rows[0]).getByText('Overdue by 8 days')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'View all 9' }));
    expect(onViewAll).toHaveBeenCalledOnce();
  });

  it('quick-logs one person', () => {
    const onLog = vi.fn();
    const p = person(1, 40);
    render(<ReachOutCard items={[p]} total={1} now={NOW} onLog={onLog} onViewAll={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Log contact with Person 1' }));
    expect(onLog).toHaveBeenCalledWith(p);
  });

  it('shows the busy state only for the people being logged', () => {
    const items = [person(1, 40), person(2, 41)];
    render(<ReachOutCard items={items} total={2} now={NOW} onLog={vi.fn()} onViewAll={vi.fn()} isLogging={id => id === 'c1'} />);
    expect(screen.getByRole('button', { name: 'Log contact with Person 1' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Log contact with Person 2' })).toBeEnabled();
  });

  it('has a calm empty state with no link', () => {
    render(<ReachOutCard items={[]} total={0} now={NOW} onLog={vi.fn()} onViewAll={vi.fn()} />);
    expect(screen.getByText(/Nobody is due/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /View all/ })).not.toBeInTheDocument();
  });
});
