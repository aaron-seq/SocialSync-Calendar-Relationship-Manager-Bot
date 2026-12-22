import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ToastContainer } from '@/components/ui/toast';

describe('ToastContainer', () => {
  it('renders an action button that runs once and dismisses the toast', () => {
    const onClick = vi.fn();
    const onDismiss = vi.fn();
    render(
      <ToastContainer
        toasts={[{ id: 't1', type: 'success', message: 'Logged contact', action: { label: 'Undo', onClick } }]}
        onDismiss={onDismiss}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(onDismiss).toHaveBeenCalledWith('t1');
  });

  it('announces new toasts to screen readers', () => {
    const { rerender } = render(<ToastContainer toasts={[]} onDismiss={vi.fn()} />);
    const region = screen.getByRole('status');
    rerender(<ToastContainer toasts={[{ id: 't1', type: 'success', message: 'Marked as sent' }]} onDismiss={vi.fn()} />);
    expect(region).toHaveTextContent('Marked as sent');
  });

  it('has no action button by default', () => {
    render(<ToastContainer toasts={[{ id: 't1', type: 'info', message: 'Hello' }]} onDismiss={vi.fn()} />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });
});
