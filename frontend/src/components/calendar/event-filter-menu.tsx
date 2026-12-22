/**
 * Filter menu for the Calendar timeline: event type and high significance.
 */
import { useRef, useState } from 'react';
import { Filter } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { EventType } from '@/types';

export interface EventFilters {
  eventType: EventType | 'ALL';
  highOnly: boolean;
}

export const DEFAULT_EVENT_FILTERS: EventFilters = { eventType: 'ALL', highOnly: false };

const TYPE_LABELS: Record<EventFilters['eventType'], string> = {
  ALL: 'All',
  BIRTHDAY: 'Birthday',
  ANNIVERSARY: 'Anniversary',
  PROMOTION: 'Promotion',
  WEDDING: 'Wedding',
  GRADUATION: 'Graduation',
  NEW_JOB: 'New Job',
  NEW_BABY: 'New Baby',
  HOUSE_WARMING: 'House Warming',
  NAME_DAY: 'Name Day',
  CUSTOM: 'Custom',
};

interface EventFilterMenuProps {
  filters: EventFilters;
  onChange: (filters: EventFilters) => void;
}

export function EventFilterMenu({ filters, onChange }: EventFilterMenuProps) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const active = (filters.eventType !== 'ALL' ? 1 : 0) + (filters.highOnly ? 1 : 0);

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
        aria-controls="event-filter-menu"
        onClick={() => setOpen(o => !o)}
        className={cn('btn-neon flex items-center gap-2 h-full', active > 0 && 'border-neon-violet/60')}
      >
        <Filter className="w-4 h-4" />
        {active > 0 ? `Filter (${active} on)` : 'Filter'}
      </button>

      {open && (
        // Opens rightwards on phones, where the button sits at the left edge.
        <div id="event-filter-menu" className="absolute left-0 sm:left-auto sm:right-0 top-full mt-2 z-20 w-64 glass-card rounded-xl p-4 space-y-3">
          <div>
            <label htmlFor="filter-event-type" className="block text-xs text-moon-dust mb-1">Event type</label>
            <select
              id="filter-event-type"
              value={filters.eventType}
              onChange={(e) => onChange({ ...filters, eventType: e.target.value as EventFilters['eventType'] })}
              className="w-full px-3 py-2 rounded-lg bg-void-slate/50 border border-white/10 text-sm text-starlight focus:outline-none focus:border-neon-violet/50"
            >
              {Object.entries(TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>

          <label className="flex items-center gap-2 text-sm text-starlight">
            <input
              type="checkbox"
              checked={filters.highOnly}
              onChange={(e) => onChange({ ...filters, highOnly: e.target.checked })}
            />
            High significance only
          </label>

          {active > 0 && (
            <button
              type="button"
              className="w-full text-sm text-neon-violet hover:underline"
              onClick={() => {
                onChange(DEFAULT_EVENT_FILTERS);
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
