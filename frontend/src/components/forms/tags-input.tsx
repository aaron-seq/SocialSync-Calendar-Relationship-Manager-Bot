/**
 * Tags input: type a tag and press Enter or a comma. Tags are normalised
 * (trimmed, lowercased, deduped) and bounded; see utils/tags.ts.
 */
import { useState } from 'react';
import { X } from 'lucide-react';
import { addTags, MAX_TAGS, MAX_TAG_LENGTH } from '@/utils/tags';

interface TagsInputProps {
  id: string;
  value: string[];
  onChange: (tags: string[]) => void;
  /** Tags already used on other contacts. */
  suggestions?: string[];
}

export function TagsInput({ id, value, onChange, suggestions = [] }: TagsInputProps) {
  const [draft, setDraft] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  const commit = (text: string) => {
    const result = addTags(value, text);
    setMessage(
      result.tooLong.length > 0
        ? `Tags can be up to ${MAX_TAG_LENGTH} characters.`
        : result.overLimit
          ? `Up to ${MAX_TAGS} tags.`
          : null
    );
    if (result.tags.length !== value.length || result.tags.some((t, i) => t !== value[i])) {
      onChange(result.tags);
    }
  };

  const remove = (tag: string) => {
    setMessage(null);
    onChange(value.filter(t => t !== tag));
  };

  const listId = `${id}-suggestions`;
  const unused = suggestions.filter(s => !value.includes(s));

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl bg-void-slate/50 border border-white/10 focus-within:border-neon-violet/50 transition-colors">
        {value.map(tag => (
          <span key={tag} className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-neon-violet/15 text-neon-violet text-xs">
            {tag}
            <button type="button" aria-label={`Remove tag ${tag}`} onClick={() => remove(tag)} className="hover:text-starlight">
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
        <input
          id={id}
          type="text"
          value={draft}
          list={unused.length > 0 ? listId : undefined}
          placeholder={value.length === 0 ? 'climbing, book club' : ''}
          onChange={(e) => {
            const text = e.target.value;
            if (text.includes(',')) {
              const lastComma = text.lastIndexOf(',');
              commit(text.slice(0, lastComma));
              setDraft(text.slice(lastComma + 1));
            } else {
              setDraft(text);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (draft.trim()) commit(draft);
              setDraft('');
            } else if (e.key === 'Backspace' && draft === '' && value.length > 0) {
              remove(value[value.length - 1]);
            }
          }}
          onBlur={() => {
            if (draft.trim()) commit(draft);
            setDraft('');
          }}
          className="flex-1 min-w-24 bg-transparent text-starlight placeholder:text-moon-dust/50 focus:outline-none text-sm py-0.5"
        />
      </div>
      {unused.length > 0 && (
        <datalist id={listId}>
          {unused.map(s => <option key={s} value={s} />)}
        </datalist>
      )}
      {message && <p className="text-xs text-solar-amber mt-1">{message}</p>}
    </div>
  );
}
