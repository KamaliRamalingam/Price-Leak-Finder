import { cn } from '@/lib/utils';

interface ProgressRingProps {
  /** 0..1 */
  value: number;
  size?: number;
  label: string;
}

/** Small circular progress (SVG attributes only, no inline styles). */
export function ProgressRing({ value, size = 48, label }: ProgressRingProps) {
  const stroke = 6;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} className="shrink-0">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={stroke}
        className="stroke-[var(--plf-track)]"
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${circumference * v} ${circumference}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        className="stroke-[var(--plf-primary)] transition-[stroke-dasharray] duration-500"
      />
      <text
        x="50%"
        y="50%"
        dominantBaseline="central"
        textAnchor="middle"
        className="fill-[var(--plf-text)] text-[11px] font-semibold"
      >
        {Math.round(v * 100)}%
      </text>
    </svg>
  );
}

export interface ShareSegment {
  value: number;
  /** Tailwind fill class, e.g. "fill-[var(--plf-primary)]". */
  fillClass: string;
  label: string;
}

/** Thin horizontal stacked bar of shares (SVG, scales to its container). */
export function ShareBar({ segments, caption, className }: { segments: ShareSegment[]; caption?: string; className?: string }) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  let x = 0;
  return (
    <div className="space-y-1">
      <svg
        viewBox="0 0 100 8"
        preserveAspectRatio="none"
        className={cn('h-2 w-full overflow-hidden rounded-full', className)}
        role="img"
        aria-label={segments.map((segment) => `${segment.label}: ${segment.value}`).join(', ')}
      >
        <rect x="0" y="0" width="100" height="8" className="fill-[var(--plf-track)]" />
        {total > 0 &&
          segments.map((segment) => {
            const width = (segment.value / total) * 100;
            const rect = <rect key={segment.label} x={x} y="0" width={width} height="8" className={segment.fillClass} />;
            x += width;
            return rect;
          })}
      </svg>
      {caption && <p className="text-xs text-[var(--plf-text-muted)]">{caption}</p>}
    </div>
  );
}

const AVATAR_CLASSES = [
  'plf-avatar--1',
  'plf-avatar--2',
  'plf-avatar--3',
  'plf-avatar--4',
  'plf-avatar--5',
  'plf-avatar--6',
];

/** Initials avatar with a stable colour per name. */
export function Avatar({ name }: { name?: string }) {
  const text = (name ?? '?').trim();
  const initials = text
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return (
    <span className={cn('plf-avatar', AVATAR_CLASSES[hash % AVATAR_CLASSES.length])} aria-hidden>
      {initials || '?'}
    </span>
  );
}
