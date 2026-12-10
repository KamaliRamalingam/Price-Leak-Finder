import { ChevronDown, Info } from 'lucide-react';

import { cn } from '@/lib/utils';
import { formatPct } from './format';

interface FormulaCardProps {
  /** Threshold as a fraction. */
  threshold: number;
}

/** Collapsible "How it works" section (closed by default) with the exact formulas. */
export default function FormulaCard({ threshold }: FormulaCardProps) {
  const rows: { term: string; formula: string; mono?: boolean }[] = [
    {
      term: 'Expected price',
      formula: 'list_price × (1 − agreed_discount − extra_discount)',
      mono: true,
    },
    {
      term: 'Extra discount',
      formula: 'the campaign discount if the invoice date is inside a campaign for that product group, otherwise 0',
    },
    {
      term: 'Gap %',
      formula: '1 − invoiced_price ÷ expected_price',
      mono: true,
    },
    {
      term: 'SEK lost',
      formula: 'max(0, expected_price − invoiced_price) × quantity',
      mono: true,
    },
    {
      term: 'Needs review',
      formula: `gap % is above the threshold (now ${formatPct(threshold)}), so small rounding differences are ignored`,
    },
  ];
  return (
    <details id="how-it-works" className="plf-card group scroll-mt-24">
      <summary className="plf-focus flex cursor-pointer list-none items-center gap-2 rounded-[var(--plf-radius)] px-6 py-4 [&::-webkit-details-marker]:hidden">
        <Info className="size-4 text-[var(--plf-primary)]" aria-hidden />
        <span className="plf-section-title">How it works</span>
        <span className="plf-caption hidden sm:inline">How expected price, gap and SEK lost are calculated</span>
        <ChevronDown
          className="ml-auto size-4 text-[var(--plf-text-muted)] transition-transform group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="flex flex-col gap-4 border-t border-[var(--plf-border)] px-6 py-4">
        <dl className="plf-body grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-[max-content_1fr]">
          {rows.map((r) => (
            <div key={r.term} className="contents">
              <dt className="font-semibold">{r.term}</dt>
              <dd className={cn(r.mono && 'font-mono text-[13px]')}>{r.mono ? `= ${r.formula}` : r.formula}</dd>
            </div>
          ))}
        </dl>
        <p className="plf-caption">
          A flagged line is a possible leak that needs review, not an error: some lower prices are approved deals.
        </p>
      </div>
    </details>
  );
}
