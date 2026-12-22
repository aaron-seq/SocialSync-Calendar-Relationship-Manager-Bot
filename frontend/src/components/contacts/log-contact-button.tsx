/**
 * One-tap "Log contact" button for a contact row. Logs today with the
 * contact's default type; the row itself is not selected by the tap.
 */
import { CheckCircle2, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

interface LogContactButtonProps {
  contactName: string;
  onLog: () => void;
  isLogging?: boolean;
  className?: string;
}

export function LogContactButton({ contactName, onLog, isLogging = false, className }: LogContactButtonProps) {
  return (
    <button
      type="button"
      aria-label={`Log contact with ${contactName}`}
      title="Log contact today"
      disabled={isLogging}
      onClick={(e) => {
        e.stopPropagation();
        onLog();
      }}
      className={cn(
        'p-2 rounded-lg text-moon-dust hover:text-cyber-emerald hover:bg-white/5 transition-colors disabled:opacity-50',
        className
      )}
    >
      {isLogging ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
    </button>
  );
}
