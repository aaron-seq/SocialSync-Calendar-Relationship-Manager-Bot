import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DueChip } from '@/components/contacts/due-chip';

describe('DueChip', () => {
  it.each([
    [{ status: 'overdue', daysUntilDue: -4, dueDate: new Date(), cadenceDays: 32 }, 'Overdue by 4 days', 'text-toxic-rose'],
    [{ status: 'due_soon', daysUntilDue: 2, dueDate: new Date(), cadenceDays: 32 }, 'Due in 2 days', 'text-solar-amber'],
    [{ status: 'due_soon', daysUntilDue: 0, dueDate: new Date(), cadenceDays: 32 }, 'Due today', 'text-solar-amber'],
    [{ status: 'on_track', daysUntilDue: 20, dueDate: new Date(), cadenceDays: 32 }, 'Due in 20 days', 'text-cyber-emerald'],
    [{ status: 'never_contacted', daysUntilDue: null, dueDate: null, cadenceDays: 32 }, 'No contact logged yet', 'text-moon-dust'],
  ] as const)('shows %#', (cadence, label, colour) => {
    render(<DueChip cadence={cadence} />);
    const chip = screen.getByText(label);
    expect(chip).toHaveClass(colour);
    expect(chip).toHaveAttribute('data-status', cadence.status);
  });
});
