import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { TagsInput } from '@/components/forms/tags-input';

function Harness({ initial = [] as string[], onChange = vi.fn(), suggestions = [] as string[] }) {
  const [tags, setTags] = useState(initial);
  return (
    <>
      <label htmlFor="tags">Tags</label>
      <TagsInput id="tags" value={tags} suggestions={suggestions} onChange={(t) => { setTags(t); onChange(t); }} />
    </>
  );
}

describe('TagsInput', () => {
  it('adds a normalised tag on Enter without submitting a surrounding form', () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    const onChange = vi.fn();
    render(<form onSubmit={onSubmit}><Harness onChange={onChange} /></form>);
    const input = screen.getByLabelText('Tags');
    fireEvent.change(input, { target: { value: '  Climbing ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenLastCalledWith(['climbing']);
    expect(screen.getByText('climbing')).toBeInTheDocument();
    expect(input).toHaveValue('');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('adds tags when a comma is typed or pasted, and on blur', () => {
    const onChange = vi.fn();
    render(<Harness initial={['work']} onChange={onChange} />);
    const input = screen.getByLabelText('Tags');
    fireEvent.change(input, { target: { value: 'Family, WORK, book club,' } });
    expect(onChange).toHaveBeenLastCalledWith(['work', 'family', 'book club']);
    fireEvent.change(input, { target: { value: 'gym' } });
    fireEvent.blur(input);
    expect(onChange).toHaveBeenLastCalledWith(['work', 'family', 'book club', 'gym']);
  });

  it('removes a tag with its button or Backspace on an empty field', () => {
    const onChange = vi.fn();
    render(<Harness initial={['work', 'family']} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove tag work' }));
    expect(onChange).toHaveBeenLastCalledWith(['family']);
    fireEvent.keyDown(screen.getByLabelText('Tags'), { key: 'Backspace' });
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it('ignores Enter on an empty or blank draft and clears it', () => {
    const onChange = vi.fn();
    render(<Harness initial={['work']} onChange={onChange} />);
    const input = screen.getByLabelText('Tags');
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).not.toHaveBeenCalled();
    expect(input).toHaveValue('');
    expect(screen.getByText('work')).toBeInTheDocument();
  });

  it('removes the last tag with Backspace only when the field is empty', () => {
    const onChange = vi.fn();
    render(<Harness initial={['work', 'family', 'gym']} onChange={onChange} />);
    const input = screen.getByLabelText('Tags');
    fireEvent.change(input, { target: { value: 'g' } });
    fireEvent.keyDown(input, { key: 'Backspace' });
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: '' } });
    fireEvent.keyDown(input, { key: 'Backspace' });
    expect(onChange).toHaveBeenLastCalledWith(['work', 'family']);
    expect(screen.queryByText('gym')).not.toBeInTheDocument();
  });

  it('commits the draft on blur and does nothing for a blank one', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const input = screen.getByLabelText('Tags');
    fireEvent.change(input, { target: { value: '  ' } });
    fireEvent.blur(input);
    expect(onChange).not.toHaveBeenCalled();
    expect(input).toHaveValue('');

    fireEvent.change(input, { target: { value: ' Book Club ' } });
    fireEvent.blur(input);
    expect(onChange).toHaveBeenLastCalledWith(['book club']);
    expect(input).toHaveValue('');
  });

  it('explains refused tags', () => {
    const initial = Array.from({ length: 20 }, (_, i) => `t${i}`);
    render(<Harness initial={initial} />);
    const input = screen.getByLabelText('Tags');
    fireEvent.change(input, { target: { value: 'one-more,' } });
    expect(screen.getByText('Up to 20 tags.')).toBeInTheDocument();
    fireEvent.change(input, { target: { value: `${'x'.repeat(33)},` } });
    expect(screen.getByText('Tags can be up to 32 characters.')).toBeInTheDocument();
  });

  it('suggests tags already in use that are not chosen yet', () => {
    const { container } = render(<Harness initial={['work']} suggestions={['work', 'family']} />);
    const options = [...container.querySelectorAll('datalist option')].map(o => o.getAttribute('value'));
    expect(options).toEqual(['family']);
  });
});
