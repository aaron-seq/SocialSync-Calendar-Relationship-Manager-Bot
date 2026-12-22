import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ContactFilterMenu } from '@/components/contacts/contact-filter-menu';
import { DEFAULT_CONTACT_FILTERS } from '@/utils/contact-filters';

describe('ContactFilterMenu', () => {
  it('opens and closes the menu from the Filter button', () => {
    render(<ContactFilterMenu filters={DEFAULT_CONTACT_FILTERS} onChange={vi.fn()} tags={[]} />);
    const button = screen.getByRole('button', { name: 'Filter' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('Relationship')).toBeInTheDocument();
    fireEvent.click(button);
    expect(screen.queryByLabelText('Relationship')).not.toBeInTheDocument();
  });

  it('changes relation type, tag and due status', () => {
    const onChange = vi.fn();
    render(<ContactFilterMenu filters={DEFAULT_CONTACT_FILTERS} onChange={onChange} tags={['climbing', 'work']} />);
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));

    fireEvent.change(screen.getByLabelText('Relationship'), { target: { value: 'WORK' } });
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_CONTACT_FILTERS, relationType: 'WORK' });

    fireEvent.change(screen.getByLabelText('Tag'), { target: { value: 'climbing' } });
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_CONTACT_FILTERS, tag: 'climbing' });

    fireEvent.change(screen.getByLabelText('Due'), { target: { value: 'overdue' } });
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_CONTACT_FILTERS, due: 'overdue' });
  });

  it('hides the tag choice when no tags exist', () => {
    render(<ContactFilterMenu filters={DEFAULT_CONTACT_FILTERS} onChange={vi.fn()} tags={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    expect(screen.queryByLabelText('Tag')).not.toBeInTheDocument();
  });

  it('shows how many filters are on and clears them', () => {
    const onChange = vi.fn();
    render(
      <ContactFilterMenu filters={{ relationType: 'WORK', tag: null, due: 'reach_out' }} onChange={onChange} tags={['work']} />
    );
    const button = screen.getByRole('button', { name: 'Filter (2 on)' });
    fireEvent.click(button);
    expect(screen.getByLabelText('Due')).toHaveValue('reach_out');
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(onChange).toHaveBeenLastCalledWith(DEFAULT_CONTACT_FILTERS);
    expect(button).toHaveFocus();
  });
});

describe('ContactFilterMenu keyboard', () => {
  it('closes on Escape and gives focus back to the Filter button', () => {
    render(<ContactFilterMenu filters={DEFAULT_CONTACT_FILTERS} onChange={vi.fn()} tags={[]} />);
    const button = screen.getByRole('button', { name: 'Filter' });
    fireEvent.click(button);
    const relation = screen.getByLabelText('Relationship');
    relation.focus();
    fireEvent.keyDown(relation, { key: 'Escape' });
    expect(screen.queryByLabelText('Relationship')).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });
});
