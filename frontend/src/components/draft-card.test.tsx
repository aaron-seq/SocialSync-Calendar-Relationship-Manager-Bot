import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { DraftCard } from './draft-card';

describe('DraftCard', () => {
  const defaultProps = {
    id: '1',
    contactName: 'John Doe',
    eventType: 'BIRTHDAY' as const,
    generatedContent: 'Happy Birthday!',
    status: 'WAITING_FOR_REVIEW' as const,
  };

  it('renders content correctly', () => {
    render(<DraftCard {...defaultProps} />);
    expect(screen.getByText('John Doe')).toBeInTheDocument();
    expect(screen.getByText('Happy Birthday!')).toBeInTheDocument();
  });

  it('shows the event name when available and the type label otherwise', () => {
    const props = { ...defaultProps, eventType: 'NEW_JOB' as const, scheduledTime: 'Tomorrow' };
    const { rerender } = render(<DraftCard {...props} />);
    expect(screen.getByText('New Job • Tomorrow')).toBeInTheDocument();

    rerender(<DraftCard {...props} eventName="First day" />);
    expect(screen.getByText('First day • Tomorrow')).toBeInTheDocument();
  });

  it('shows AI rationale when provided', () => {
    render(<DraftCard {...defaultProps} aiRationale="AI Logic" />);
    // Since RationaleCard renders it in quotes
    expect(screen.getByText(/"AI Logic"/)).toBeInTheDocument();
  });

  it('calls action handlers', () => {
    const onApprove = vi.fn();
    const onEdit = vi.fn();
    const onReject = vi.fn();

    render(
      <DraftCard 
        {...defaultProps} 
        onApprove={onApprove}
        onEdit={onEdit}
        onReject={onReject}
      />
    );

    fireEvent.click(screen.getByText('Approve'));
    expect(onApprove).toHaveBeenCalled();

    fireEvent.click(screen.getByText('Edit'));
    expect(onEdit).toHaveBeenCalled();
  });

  it('lets an approved draft be edited or cancelled', () => {
    const onEdit = vi.fn();
    const onReject = vi.fn();
    render(<DraftCard {...defaultProps} status="APPROVED_WAITING" onEdit={onEdit} onReject={onReject} />);
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel draft' }));
    expect(onEdit).toHaveBeenCalledOnce();
    expect(onReject).toHaveBeenCalledOnce();
  });

  it('offers Mark as sent on approved drafts only', () => {
    const onMarkSent = vi.fn();
    const { rerender } = render(<DraftCard {...defaultProps} onMarkSent={onMarkSent} />);
    expect(screen.queryByRole('button', { name: 'Mark as sent' })).not.toBeInTheDocument();
    rerender(<DraftCard {...defaultProps} status="PENDING_GENERATION" onMarkSent={onMarkSent} />);
    expect(screen.queryByRole('button', { name: 'Mark as sent' })).not.toBeInTheDocument();
    rerender(<DraftCard {...defaultProps} status="APPROVED_WAITING" onMarkSent={onMarkSent} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mark as sent' }));
    expect(onMarkSent).toHaveBeenCalledOnce();
    rerender(<DraftCard {...defaultProps} status="APPROVED_WAITING" isBusy onMarkSent={onMarkSent} />);
    expect(screen.getByRole('button', { name: 'Mark as sent' })).toBeDisabled();
  });

  it('offers Copy on approved drafts only and disables it while busy', () => {
    const onCopy = vi.fn();
    const onClick = vi.fn();
    const { rerender } = render(<DraftCard {...defaultProps} onCopy={onCopy} onClick={onClick} />);
    expect(screen.queryByRole('button', { name: 'Copy' })).not.toBeInTheDocument();
    rerender(<DraftCard {...defaultProps} status="PENDING_GENERATION" onCopy={onCopy} onClick={onClick} />);
    expect(screen.queryByRole('button', { name: 'Copy' })).not.toBeInTheDocument();
    rerender(<DraftCard {...defaultProps} status="APPROVED_WAITING" onCopy={onCopy} onClick={onClick} />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    expect(onCopy).toHaveBeenCalledOnce();
    expect(onClick).not.toHaveBeenCalled();
    rerender(<DraftCard {...defaultProps} status="APPROVED_WAITING" isBusy onCopy={onCopy} onClick={onClick} />);
    const copy = screen.getByRole('button', { name: 'Copy' });
    expect(copy).toBeDisabled();
    fireEvent.click(copy);
    expect(onCopy).toHaveBeenCalledOnce();
  });

  it('disables actions while a change is pending', () => {
    const onApprove = vi.fn();
    render(<DraftCard {...defaultProps} isBusy onApprove={onApprove} />);
    const approve = screen.getByRole('button', { name: 'Approve' });
    expect(approve).toBeDisabled();
    fireEvent.click(approve);
    expect(onApprove).not.toHaveBeenCalled();
  });
});
