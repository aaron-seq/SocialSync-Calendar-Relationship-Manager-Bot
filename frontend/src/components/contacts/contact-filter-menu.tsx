/**
 * Filter menu for the Contacts page: relation type, tag and due status.
 */
import { useRef, useState } from 'react';
import { Filter } from 'lucide-react';
import { cn } from '@/lib/utils';
import { countActiveFilters, DEFAULT_CONTACT_FILTERS } from '@/utils/contact-filters';
import type { ContactFilters, DueFilter } from '@/utils/contact-filters';
import type { RelationType } from '@/types';

const RELATION_OPTIONS: { value: RelationType | 'ALL'; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'FAMILY', label: 'Family' },
  { value: 'FRIEND', label: 'Friend' },
  { value: 'PARTNER', label: 'Partner' },
  { value: 'WORK', label: 'Work' },
  { value: 'NETWORK', label: 'Network' },
];

const DUE_OPTIONS: { value: DueFilter; label: string }[] = [
  { value: 'all', label: 'Any' },
  { value: 'reach_out', label: 'Overdue or due soon' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'due_soon', label: 'Due soon' },
  { value: 'on_track', label: 'On track' },
  { value: 'never_contacted', label: 'No contact logged yet' },
];

const selectClass =
  'w-full px-3 py-2 rounded-lg bg-void-slate/50 border border-white/10 text-sm text-starlight focus:outline-none focus:border-neon-violet/50';

interface ContactFilterMenuProps {
  filters: ContactFilters;
  onChange: (filters: ContactFilters) => void;
  /** Tags in use across contacts. */
  tags: string[];
}

export function ContactFilterMenu({ filters, onChange, tags }: ContactFilterMenuProps) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const active = countActiveFilters(filters);

  return (
    <div
      className="relative"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return;
        setOpen(false);
        buttonRef.current?.focus();
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls="contact-filter-menu"
        onClick={() => setOpen(o => !o)}
        className={cn('btn-neon flex items-center gap-2 h-full', active > 0 && 'border-neon-violet/60')}
      >
        <Filter className="w-4 h-4" />
        {active > 0 ? `Filter (${active} on)` : 'Filter'}
      </button>

      {open && (
        <div id="contact-filter-menu" className="absolute right-0 top-full mt-2 z-20 w-64 glass-card rounded-xl p-4 space-y-3">
          <div>
            <label htmlFor="filter-relation" className="block text-xs text-moon-dust mb-1">Relationship</label>
            <select
              id="filter-relation"
              value={filters.relationType}
              onChange={(e) => onChange({ ...filters, relationType: e.target.value as ContactFilters['relationType'] })}
              className={selectClass}
            >
              {RELATION_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>

          {tags.length > 0 && (
            <div>
              <label htmlFor="filter-tag" className="block text-xs text-moon-dust mb-1">Tag</label>
              <select
                id="filter-tag"
                value={filters.tag ?? ''}
                onChange={(e) => onChange({ ...filters, tag: e.target.value || null })}
                className={selectClass}
              >
                <option value="">All tags</option>
                {tags.map(tag => <option key={tag} value={tag}>{tag}</option>)}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="filter-due" className="block text-xs text-moon-dust mb-1">Due</label>
            <select
              id="filter-due"
              value={filters.due}
              onChange={(e) => onChange({ ...filters, due: e.target.value as DueFilter })}
              className={selectClass}
            >
              {DUE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>

          {active > 0 && (
            <button
              type="button"
              className="w-full text-sm text-neon-violet hover:underline"
              onClick={() => {
                onChange(DEFAULT_CONTACT_FILTERS);
                // This button is about to disappear; don't drop keyboard focus.
                buttonRef.current?.focus();
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      )}
    </div>
  );
}
