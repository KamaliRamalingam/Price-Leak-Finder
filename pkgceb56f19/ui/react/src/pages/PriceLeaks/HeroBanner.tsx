import { ArrowRight, Building2, CalendarClock, Info, Trophy, UserRound } from 'lucide-react';
import { ReactNode } from 'react';

import TrendChart, { monthLong } from '@/components/TrendChart/TrendChart';
import { LeakCustomerRow, LeakGroupTotal, LeakResult } from '@/Interfaces';
import { formatCount, formatPct, formatSek } from './format';

interface HeroBannerProps {
  result: LeakResult | null;
  loading: boolean;
  /** "2026-01-01 to 2026-10-31" */
  period: string;
  /** Biggest customer not yet marked as reviewed (the suggested next case). */
  nextCase: LeakCustomerRow | null;
  topBranch: { branch: string; leakSek: number } | null;
  onReviewNext: () => void;
  onHowItWorks: () => void;
}

const top = (rows: LeakGroupTotal[] | undefined): LeakGroupTotal | null =>
  [...(rows ?? [])].sort((a, b) => b.leakSek - a.leakSek)[0] ?? null;

function Chip({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="plf-glass flex min-w-0 items-center gap-2 rounded-full px-4 py-2">
      <span className="shrink-0 text-[var(--plf-hero-muted)]">{icon}</span>
      <span className="text-[12px] leading-4 text-[var(--plf-hero-muted)]">{label}</span>
      <span className="truncate text-[13px] font-semibold leading-4">{value}</span>
    </div>
  );
}

/** Gradient hero: plain-language headline, quick insights, the next case to review and the monthly trend. */
export default function HeroBanner({
  result,
  loading,
  period,
  nextCase,
  topBranch,
  onReviewNext,
  onHowItWorks,
}: HeroBannerProps) {
  const total = result?.totalLeakSek ?? 0;
  const topRep = top(result?.byRep);
  const peak = top(result?.byMonth);
  const showSkeleton = loading && result == null;

  return (
    <section
      className="plf-hero grid grid-cols-1 gap-8 p-6 md:p-8 @min-[960px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"
      aria-label="Summary"
    >
      <div className="flex min-w-0 flex-col gap-4">
        <span className="text-[12px] font-medium uppercase leading-4 tracking-[0.08em] text-[var(--plf-hero-muted)]">
          Pricing control · {period || 'all dates'}
        </span>
        {showSkeleton ? (
          <div className="flex flex-col gap-2" aria-hidden>
            <div className="h-10 w-3/4 rounded-lg bg-[var(--plf-glass)]" />
            <div className="h-4 w-2/3 rounded bg-[var(--plf-glass)]" />
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <h1 className="text-[32px] font-semibold leading-10 tracking-[-0.02em]">
              {formatSek(total)} <span className="font-normal text-[var(--plf-hero-muted)]">in possible leaks</span>
            </h1>
            <p className="max-w-[560px] text-[14px] leading-5 text-[var(--plf-hero-muted)]">
              {formatCount(result?.flaggedLineCount)} invoice lines across {formatCount(result?.affectedCustomerCount)}{' '}
              customers were billed below their agreed terms. Start with the biggest open case.
            </p>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {nextCase && (
            <Chip
              icon={<Trophy className="size-4" aria-hidden />}
              label="Biggest open case"
              value={`${nextCase.customerId} · ${formatSek(nextCase.totalLeakSek)}`}
            />
          )}
          {topRep && (
            <Chip
              icon={<UserRound className="size-4" aria-hidden />}
              label="Top rep"
              value={`${topRep.label} · ${formatPct(total > 0 ? topRep.leakSek / total : 0, 0)}`}
            />
          )}
          {topBranch && (
            <Chip
              icon={<Building2 className="size-4" aria-hidden />}
              label="Hotspot"
              value={`${topBranch.branch} · ${formatSek(topBranch.leakSek)}`}
            />
          )}
          {peak && (
            <Chip
              icon={<CalendarClock className="size-4" aria-hidden />}
              label="Peak month"
              value={monthLong(peak.label)}
            />
          )}
        </div>

        <div className="mt-auto flex flex-wrap items-center gap-4 pt-2">
          <button
            type="button"
            onClick={onReviewNext}
            disabled={!nextCase}
            className="inline-flex h-10 items-center gap-2 rounded-[var(--plf-radius-sm)] bg-[var(--plf-hero-cta-bg)] px-4 text-[14px] font-semibold text-[var(--plf-hero-cta-fg)] shadow-sm transition hover:bg-[var(--plf-hero-cta-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--plf-hero-text)] disabled:opacity-60"
          >
            {nextCase ? `Review ${nextCase.customerId} now` : 'All cases reviewed'}
            <ArrowRight className="size-4" aria-hidden />
          </button>
          <button
            type="button"
            onClick={onHowItWorks}
            className="inline-flex h-10 items-center gap-2 rounded-[var(--plf-radius-sm)] px-2 text-[14px] font-medium text-[var(--plf-hero-text)] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--plf-hero-text)]"
          >
            <Info className="size-4" aria-hidden />
            How the numbers are calculated
          </button>
        </div>
      </div>

      <div className="plf-glass flex min-w-0 flex-col gap-2 rounded-[var(--plf-radius)] p-4">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[13px] font-semibold">Possible leak per month</span>
          {peak && (
            <span className="text-[12px] text-[var(--plf-hero-muted)]">
              peak {monthLong(peak.label)} · {formatSek(peak.leakSek)}
            </span>
          )}
        </div>
        {showSkeleton ? (
          <div className="h-44 rounded-lg bg-[var(--plf-glass)]" aria-hidden />
        ) : (
          <TrendChart
            data={result?.byMonth ?? []}
            onDark
            className="h-44"
            ariaLabel="Area chart of possible leak per month"
          />
        )}
      </div>
    </section>
  );
}
