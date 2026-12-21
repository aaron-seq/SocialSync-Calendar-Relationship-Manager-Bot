/**
 * Dashboard "Reach out today" card: the few people who are overdue or due
 * soon, each with a one-tap log. Never shows more than REACH_OUT_MAX.
 */
import { HeartHandshake } from 'lucide-react';
import { GlassCard } from '@/components/ui/glass-card';
import { DueChip } from '@/components/contacts/due-chip';
import { LogContactButton } from '@/components/contacts/log-contact-button';
import { getCadence, REACH_OUT_MAX } from '@/utils/cadence';
import type { Contact } from '@/types';

interface ReachOutCardProps {
  items: Contact[];
  /** Everyone who is overdue or due soon, before the cap. */
  total: number;
  now?: Date;
  onLog: (contact: Contact) => void;
  onViewAll: () => void;
  /** True while a log for this contact is being saved. */
  isLogging?: (contactId: string) => boolean;
}

const notLogging = () => false;

export function ReachOutCard({ items, total, now = new Date(), onLog, onViewAll, isLogging = notLogging }: ReachOutCardProps) {
  const shown = items.slice(0, REACH_OUT_MAX);

  return (
    <GlassCard className="p-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-display font-semibold text-starlight flex items-center gap-2">
          <HeartHandshake className="w-4 h-4 text-neon-violet" />
          Reach out today
        </h3>
        {total > 0 && (
          <button onClick={onViewAll} className="text-sm text-neon-violet hover:underline">
            View all {total}
          </button>
        )}
      </div>

      {shown.length === 0 ? (
        <p className="text-sm text-moon-dust text-center py-4">
          Nobody is due. Log contacts as you talk to people to keep this list useful.
        </p>
      ) : (
        <ul className="space-y-2">
          {shown.map(contact => (
            <li key={contact.id} className="flex items-center gap-3 p-3 rounded-xl bg-void-slate/30">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-starlight truncate">{contact.fullName}</p>
                <DueChip cadence={getCadence(contact, now)} />
              </div>
              <LogContactButton
                contactName={contact.fullName}
                onLog={() => onLog(contact)}
                isLogging={isLogging(contact.id)}
              />
            </li>
          ))}
        </ul>
      )}
    </GlassCard>
  );
}
