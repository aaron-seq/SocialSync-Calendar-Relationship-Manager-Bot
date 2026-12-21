import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LogContactButton } from '@/components/contacts/log-contact-button';
import { LogContactPanel } from '@/components/contacts/log-contact-panel';

describe('LogContactButton', () => {
  it('logs in one tap without selecting the row', () => {
    const onLog = vi.fn();
    const onRowClick = vi.fn();
    render(
      <div onClick={onRowClick}>
        <LogContactButton contactName="Alex Kim" onLog={onLog} />
      </div>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Log contact with Alex Kim' }));
    expect(onLog).toHaveBeenCalledOnce();
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it('is disabled while a log is being saved', () => {
    render(<LogContactButton contactName="Alex Kim" onLog={vi.fn()} isLogging />);
    expect(screen.getByRole('button', { name: 'Log contact with Alex Kim' })).toBeDisabled();
  });
});

describe('LogContactPanel', () => {
  it('logs the default in one tap', () => {
    const onLog = vi.fn();
    render(<LogContactPanel defaultLabel="Message sent via SMS" onLog={onLog} />);
    expect(screen.getByText('Message sent via SMS, today')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Log contact' }));
    expect(onLog).toHaveBeenCalledWith();
  });

  it('logs a chosen type with a note, then resets', () => {
    const onLog = vi.fn();
    render(<LogContactPanel defaultLabel="Message sent via SMS" onLog={onLog} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add type or note' }));
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'CALL' } });
    fireEvent.change(screen.getByLabelText('Note (optional)'), { target: { value: 'Talked about the trip' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save log' }));
    expect(onLog).toHaveBeenCalledWith({ interactionType: 'CALL', summary: 'Talked about the trip' });
    expect(screen.queryByLabelText('Type')).not.toBeInTheDocument();
  });

  it('disables actions while saving', () => {
    render(<LogContactPanel defaultLabel="Message sent" onLog={vi.fn()} isLogging />);
    expect(screen.getByRole('button', { name: /Logging/ })).toBeDisabled();
  });
});
