import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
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
    const onLog = vi.fn().mockResolvedValue(true);
    render(<LogContactPanel defaultLabel="Message sent via SMS" onLog={onLog} />);
    expect(screen.getByText('Message sent via SMS, today')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Log contact' }));
    expect(onLog).toHaveBeenCalledWith();
  });

  it('logs a chosen type with a note, then resets once the save succeeds', async () => {
    let finish!: (saved: boolean) => void;
    const onLog = vi.fn(() => new Promise<boolean>(resolve => { finish = resolve; }));
    render(<LogContactPanel defaultLabel="Message sent via SMS" onLog={onLog} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add type or note' }));
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'CALL' } });
    fireEvent.change(screen.getByLabelText('Note (optional)'), { target: { value: 'Talked about the trip' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save log' }));
    expect(onLog).toHaveBeenCalledWith({ interactionType: 'CALL', summary: 'Talked about the trip' });

    // Not reset while the save is still in flight.
    expect(screen.getByLabelText('Note (optional)')).toHaveValue('Talked about the trip');

    await act(async () => { finish(true); });
    expect(screen.queryByLabelText('Type')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add type or note' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Add type or note' }));
    expect(screen.getByLabelText('Type')).toHaveValue('MESSAGE_SENT');
    expect(screen.getByLabelText('Note (optional)')).toHaveValue('');
  });

  it.each([
    ['reports it was not saved', () => Promise.resolve(false)],
    ['rejects', () => Promise.reject(new Error('offline'))],
  ])('keeps the draft open when the save %s', async (_label, impl) => {
    const onLog = vi.fn(impl);
    render(<LogContactPanel defaultLabel="Message sent via SMS" onLog={onLog} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add type or note' }));
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'MEETING' } });
    fireEvent.change(screen.getByLabelText('Note (optional)'), { target: { value: 'Coffee' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save log' }));
    await waitFor(() => expect(onLog).toHaveBeenCalledOnce());
    await act(async () => {});

    expect(screen.getByLabelText('Type')).toHaveValue('MEETING');
    expect(screen.getByLabelText('Note (optional)')).toHaveValue('Coffee');
  });

  it('disables actions while saving', () => {
    render(<LogContactPanel defaultLabel="Message sent" onLog={vi.fn()} isLogging />);
    expect(screen.getByRole('button', { name: /Logging/ })).toBeDisabled();
  });
});

describe('LogContactPanel details', () => {
  const open = (props: Partial<Parameters<typeof LogContactPanel>[0]> = {}) => {
    const onLog = vi.fn().mockResolvedValue(true);
    render(<LogContactPanel defaultLabel="Message sent via SMS" onLog={onLog} {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add type or note' }));
    return onLog;
  };

  it('closes on Escape and gives focus back to the button that opened it', () => {
    open();
    // The opening button is gone, so focus moves into the panel; Escape works from there.
    expect(screen.getByLabelText('Type')).toHaveFocus();
    fireEvent.keyDown(screen.getByLabelText('Type'), { key: 'Escape' });
    expect(screen.queryByLabelText('Type')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add type or note' })).toHaveFocus();
  });

  it('stays open on Escape while a log is being saved', () => {
    const { rerender } = render(<LogContactPanel defaultLabel="Message sent" onLog={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add type or note' }));
    rerender(<LogContactPanel defaultLabel="Message sent" onLog={vi.fn()} isLogging />);
    fireEvent.keyDown(screen.getByLabelText('Type'), { key: 'Escape' });
    expect(screen.getByLabelText('Type')).toBeInTheDocument();
  });

  it('hides the one-tap button while the details are open, so a typed note is not left out', () => {
    open();
    expect(screen.queryByRole('button', { name: 'Log contact' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Log contact' })).toBeInTheDocument();
  });

  it('tells the page when the details open and close', () => {
    const onOpenChange = vi.fn();
    open({ onOpenChange });
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });
});
