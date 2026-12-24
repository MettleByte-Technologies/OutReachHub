import { Badge } from '@/shared/components/ui/badge';
import { cn } from '@/shared/lib/utils';

export type StatusTone = 'ok' | 'warn' | 'bad' | 'neutral' | 'brand';

const TONE_CLASSES: Record<StatusTone, string> = {
  ok: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  warn: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25',
  bad: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/25',
  neutral: 'bg-muted text-muted-foreground border-border',
  brand: 'bg-primary/15 text-primary border-primary/25',
};

interface StatusBadgeProps {
  label: string;
  tone?: StatusTone;
  className?: string;
}

export function StatusBadge({ label, tone = 'neutral', className }: StatusBadgeProps) {
  return (
    <Badge variant="outline" className={cn(TONE_CLASSES[tone], className)}>
      {label}
    </Badge>
  );
}
