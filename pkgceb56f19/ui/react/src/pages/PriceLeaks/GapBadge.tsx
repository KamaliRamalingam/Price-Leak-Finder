import { cn } from '@/lib/utils';
import { formatPct } from './format';

interface GapBadgeProps {
  /** Gap as a fraction, e.g. 0.074. */
  gap: number;
}

/** Gap % with a severity colour: high (red) above 8%, medium (amber) 4-8%, low (grey) below 4%. */
export default function GapBadge({ gap }: GapBadgeProps) {
  const severity = gap > 0.08 ? 'high' : gap >= 0.04 ? 'medium' : 'low';
  return (
    <span className={cn('plf-sev', `plf-sev--${severity}`)} title={`${severity} severity`}>
      {formatPct(gap)}
      <span className="sr-only">, {severity} severity</span>
    </span>
  );
}
