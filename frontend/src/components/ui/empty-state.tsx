import { LucideIcon } from 'lucide-react';
import { GlassCard } from './glass-card';
import { cn } from '@/lib/utils';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: {
    label: string;
    onClick: () => void;
  };
  className?: string;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <GlassCard className={cn('p-12 text-center', className)}>
      <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-void-slate/50 flex items-center justify-center">
        <Icon className="w-8 h-8 text-moon-dust/50" />
      </div>
      
      <h3 className="text-lg font-display font-medium text-starlight mb-2">
        {title}
      </h3>
      
      <p className="text-sm text-moon-dust/70 max-w-sm mx-auto">
        {description}
      </p>
      
      {action && (
        <button
          onClick={action.onClick}
          className="mt-6 btn-neon-solid"
        >
          {action.label}
        </button>
      )}
    </GlassCard>
  );
}
