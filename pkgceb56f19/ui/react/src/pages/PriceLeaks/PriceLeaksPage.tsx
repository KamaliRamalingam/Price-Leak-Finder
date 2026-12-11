import { ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  ChevronsUpDown,
  Coins,
  Download,
  CalendarClock,
  LayoutDashboard,
  ListChecks,
  LucideIcon,
  Package,
  Trophy,
  UserRound,
  MapPinned,
  Percent,
  PiggyBank,
  PieChart,
  RotateCcw,
  SearchX,
  Users,
} from 'lucide-react';

import { Alert, AlertAppearanceIcon, AlertContent, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { Input } from '@/components/ui/input';
import { InputSearch } from '@/components/ui/input-search';
import { Pagination } from '@/components/ui/pagination';
import { useErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { CardFooter, Insight, SectionHeading } from '@/components/Dashboard/Dashboard';
import { monthLong } from '@/components/TrendChart/TrendChart';
import BranchMap, { BranchTotal } from '@/components/BranchMap/BranchMap';
import LeakBarChart from '@/components/LeakBarChart/LeakBarChart';
import { Avatar, ProgressRing, ShareBar } from '@/components/MiniViz/MiniViz';
import ThresholdSlider from '@/components/ThresholdSlider/ThresholdSlider';
import { usePublishTopBar } from '@/contexts/TopBarContext';
import {
  LeakCriteria,
  LeakCustomerRow,
  LeakFilterOptions,
  LeakGroupTotal,
  LeakResult,
  PricingBranch,
} from '@/Interfaces';
import { cn } from '@/lib/utils';
import { analyzeLeaks, fetchBranches, fetchFilterOptions, setCustomerStatus } from './api';
import CustomerDrillDown from './CustomerDrillDown';
import { downloadCustomersCsv } from './exportCsv';
import FormulaCard from './FormulaCard';
import GapBadge from './GapBadge';
import HeroBanner from './HeroBanner';
import { formatCount, formatDay, formatPct, formatSek } from './format';

const PAGE_SIZE_OPTIONS = [10, 25, 50];
const DEFAULT_THRESHOLD_PCT = 2;
const ALL = '__all__';
const EMPTY_MESSAGE = 'No leaks match these filters';

interface Filters {
  rep: string;
  branch: string;
  segment: string;
  productGroup: string;
  /** YYYY-MM-DD or '' */
  startDay: string;
  /** YYYY-MM-DD or '' */
  endDay: string;
}

const EMPTY_FILTERS: Filters = {
  rep: '',
  branch: '',
  segment: '',
  productGroup: '',
  startDay: '',
  endDay: '',
};

type SortKey =
  'rank' | 'customerId' | 'segment' | 'branch' | 'rep' | 'flaggedLines' | 'totalLeakSek' | 'avgGapPct' | 'reviewed' | 'status';
interface Sort {
  key: SortKey;
  dir: 'asc' | 'desc';
}
interface RankedRow {
  rank: number;
  row: LeakCustomerRow;
}

/**
 * The table header sticks below the sticky filter bar (whose height is measured into --plf-sticky-top). On narrow
 * containers the table scrolls sideways instead, and a sideways-scrolling box cannot have a page-sticky header.
 */
const TH =
  'plf-th z-10 h-10 @min-[760px]:sticky @min-[760px]:top-[var(--plf-sticky-top,0px)] whitespace-nowrap bg-[var(--plf-header-bg)] px-2 align-middle shadow-[inset_0_-1px_0_var(--plf-border),inset_0_1px_0_var(--plf-border)] first:pl-6 last:pr-6';
const TD = 'h-12 border-b border-[var(--plf-border)] px-2 align-middle first:pl-6 last:pr-6';

function Skeleton({ className }: { className?: string }) {
  return <div className={cn('plf-skeleton', className)} aria-hidden />;
}

interface FilterSelectProps {
  id: string;
  label: string;
  values: string[] | undefined;
  value: string;
  onChange: (value: string) => void;
}

function FilterSelect({ id, label, values, value, onChange }: FilterSelectProps) {
  const options = useMemo(
    () => [{ value: ALL, label: 'All' }, ...(values ?? []).map((v) => ({ value: v, label: v }))],
    [values]
  );
  return (
    <div className="flex w-[112px] min-w-0 flex-col gap-1">
      <label htmlFor={id} className="plf-field-label">
        {label}
      </label>
      <Combobox
        id={id}
        size="sm"
        options={options}
        value={value || ALL}
        onValueChange={(v) => onChange(v && v !== ALL ? v : '')}
        placeholder="All"
      />
    </div>
  );
}

type KpiDelta = { text: string; direction: 'up' | 'down' | 'flat' | 'none' };

function parseDateValue(value: string | undefined): Date | null {
  if (!value) return null;
  // Accept both "2026-10-31" and ISO datetimes like "2026-10-31T00:00:00Z".
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  if (!year || !month || !day) return null;
  return new Date(Date.UTC(year, month - 1, day));
}

function formatDateValue(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function minusMonths(date: Date, months: number): Date {
  const next = new Date(date);
  next.setUTCMonth(next.getUTCMonth() - months);
  return next;
}

function monthStart(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function addMonths(date: Date, months: number): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
}

function deltaPeriods(criteria: LeakCriteria, filters: Filters, options: LeakFilterOptions | null): { current: LeakCriteria; previous: LeakCriteria } | null {
  const first = parseDateValue(options?.firstDate);
  const last = parseDateValue(options?.lastDate);
  if (!first || !last) return null;
  let currentStart: Date;
  let currentEnd: Date;
  let previousStart: Date;
  let previousEnd: Date;
  if (filters.startDay || filters.endDay) {
    currentStart = parseDateValue(filters.startDay) ?? first;
    currentEnd = parseDateValue(filters.endDay) ?? last;
    const lengthDays = Math.round((currentEnd.getTime() - currentStart.getTime()) / 86400000) + 1;
    if (lengthDays <= 0) return null;
    previousEnd = addDays(currentStart, -1);
    previousStart = addDays(previousEnd, -(lengthDays - 1));
  } else {
    currentStart = monthStart(last);
    currentEnd = last;
    previousStart = addMonths(last, -1);
    previousEnd = addDays(currentStart, -1);
  }
  return {
    current: { ...criteria, startDate: formatDateValue(currentStart), endDate: formatDateValue(currentEnd) },
    previous: { ...criteria, startDate: formatDateValue(previousStart), endDate: formatDateValue(previousEnd) },
  };
}

function kpiMetrics(result: LeakResult | null) {
  if (!result || result.linesInScope <= 0) return null;
  const flaggedLines = result.customers.reduce((sum, customer) => sum + customer.flaggedLines, 0);
  const avgGap = flaggedLines > 0 ? result.customers.reduce((sum, customer) => sum + customer.avgGapPct * customer.flaggedLines, 0) / flaggedLines : 0;
  return {
    leakPct: result.totalInvoicedSek > 0 ? result.totalLeakSek / result.totalInvoicedSek : 0,
    flaggedLines: result.flaggedLineCount,
    affectedCustomers: result.affectedCustomerCount,
    avgGap,
  };
}

function kpiDelta(current: number | undefined, previous: number | undefined): KpiDelta {
  if (current === undefined || previous === undefined || previous === 0) return { text: '— vs previous period', direction: 'none' };
  const change = ((current - previous) / previous) * 100;
  const rounded = Math.round(Math.abs(change));
  if (rounded === 0) return { text: '— 0% vs previous period', direction: 'flat' };
  return { text: `${change > 0 ? '▲' : '▼'} ${rounded}% vs previous period`, direction: change > 0 ? 'up' : 'down' };
}

type KpiTone = 'primary' | 'warning' | 'neutral' | 'danger';

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'new', label: 'New' },
  { value: 'in_review', label: 'In review' },
  { value: 'recovered', label: 'Recovered' },
  { value: 'accepted', label: 'Accepted' },
];

function statusOf(row: { status?: string }): string {
  return row.status ?? 'new';
}

interface KpiCardProps {
  icon: LucideIcon;
  label: string;
  value: string | null;
  unit?: string;
  detail: string;
  primary?: boolean;
  tone?: KpiTone;
  visual?: ReactNode;
  aside?: ReactNode;
  delta?: KpiDelta;
}

function KpiCard({ icon: Icon, label, value, unit, detail, visual, aside, delta }: KpiCardProps) {
  const deltaColor = delta?.direction === 'down' ? 'var(--plf-success, #2e7d32)' : delta?.direction === 'up' ? 'var(--plf-danger, #b42318)' : 'var(--plf-text-muted)';
  return (
    <section className="plf-card flex min-h-[156px] flex-col gap-3 p-4">
      <div className="flex items-center gap-2">
        <span className="flex size-8 items-center justify-center rounded-md bg-[var(--plf-primary-tint)] text-[var(--plf-primary)]">
          <Icon className="size-5" strokeWidth={2} aria-hidden />
        </span>
        <span className="plf-label">{label}</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        {value == null ? (
          <Skeleton className="h-10 w-40" />
        ) : (
          <span className="plf-kpi-value text-[var(--plf-text)]">
            {value}
            {unit && <span className="ml-1 text-[16px] font-semibold opacity-80">{unit}</span>}
          </span>
        )}
        {value != null && aside}
      </div>
      <div className="mt-auto flex flex-col gap-2">
        {value != null && visual}
        <span className="plf-caption">{detail}</span>
        {delta && (
          <span className="text-xs font-medium" style={{ color: deltaColor }}>
            {delta.text}
          </span>
        )}
      </div>
    </section>
  );
}

interface ChartCardProps {
  title: string;
  caption: string;
  kind: 'rep' | 'product group';
  data: LeakGroupTotal[];
  total: number;
  loading: boolean;
  ariaLabel: string;
}

function ChartCard({ title, caption, kind, data, total, loading, ariaLabel }: ChartCardProps) {
  const top = data[0];
  return (
    <section className="plf-card flex min-w-0 flex-col gap-4 p-6">
      <div className="flex flex-col gap-1">
        <h2 className="plf-section-title">{title}</h2>
        <p className="plf-caption">{caption}</p>
      </div>
      {loading ? (
        <Skeleton className="h-72 w-full" />
      ) : data.length > 0 ? (
        <LeakBarChart data={data} total={total} ariaLabel={ariaLabel} className="h-72" />
      ) : (
        <p className="plf-caption">No possible leaks for these filters.</p>
      )}
      {top && (
        <CardFooter label={`${kind === 'rep' ? 'Top rep' : 'Top product group'}: ${top.label}`} value={`${formatSek(top.leakSek)} · ${formatPct(total > 0 ? top.leakSek / total : 0, 0)}`} />
      )}
    </section>
  );
}

interface SortHeaderProps {
  label: string;
  sortKey: SortKey;
  sort: Sort;
  onSort: (key: SortKey) => void;
  align?: 'left' | 'right' | 'center';
  className?: string;
}

function SortHeader({ label, sortKey, sort, onSort, align = 'left', className }: SortHeaderProps) {
  const active = sort.key === sortKey;
  const Icon = !active ? ChevronsUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown;
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={cn(TH, className)}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={cn(
          'plf-focus group inline-flex w-full items-center gap-1 rounded-[4px] hover:text-[var(--plf-text)]',
          align === 'right' && 'justify-end',
          align === 'center' && 'justify-center',
          active && 'text-[var(--plf-text)]'
        )}
      >
        {label}
        <Icon
          className={cn(
            'size-3 shrink-0',
            !active && 'opacity-0 group-hover:opacity-60 group-focus-visible:opacity-60'
          )}
          aria-hidden
        />
      </button>
    </th>
  );
}

function compareRows(a: RankedRow, b: RankedRow, key: SortKey): number {
  if (key === 'rank') return a.rank - b.rank;
  if (key === 'status') return statusOf(a.row).localeCompare(statusOf(b.row));
  if (key === 'reviewed') return Number(a.row.reviewed === true) - Number(b.row.reviewed === true);
  const av = a.row[key];
  const bv = b.row[key];
  if (typeof av === 'number' && typeof bv === 'number') return av - bv;
  return String(av ?? '').localeCompare(String(bv ?? ''));
}

function EmptyState({ message, action }: { message: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 px-6 py-16 text-center">
      <span className="inline-flex size-12 items-center justify-center rounded-full bg-[var(--plf-sev-low-bg)] text-[var(--plf-text-muted)]">
        <SearchX className="size-6" aria-hidden />
      </span>
      <p className="plf-body max-w-[360px] font-medium">{message}</p>
      {action}
    </div>
  );
}

/** Overview: sticky filter bar, KPI cards, ranked customer table + charts, "How it works" and the drawer. */
export default function PriceLeaksPage() {
  const { reportError } = useErrorBoundary();
  const [options, setOptions] = useState<LeakFilterOptions | null>(null);
  const [branches, setBranches] = useState<PricingBranch[]>([]);
  const [thresholdPct, setThresholdPct] = useState(DEFAULT_THRESHOLD_PCT);
  const [committedPct, setCommittedPct] = useState(DEFAULT_THRESHOLD_PCT);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [result, setResult] = useState<LeakResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE_OPTIONS[0]);
  const [sort, setSort] = useState<Sort>({ key: 'rank', dir: 'asc' });
  const [statusFilter, setStatusFilter] = useState('');
  const [customDates, setCustomDates] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reviewSavingId, setReviewSavingId] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  /** Same analysis without the branch filter, so the map keeps showing every branch while one is selected. */
  const [mapResult, setMapResult] = useState<LeakResult | null>(null);
  const requestSeq = useRef(0);
  const mapSeq = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const filterBarRef = useRef<HTMLDivElement>(null);

  usePublishTopBar(formatDay(options?.lastDate) || undefined, thresholdPct);

  // Keep the sticky table header just below the sticky filter bar, whatever height the bar wraps to.
  useLayoutEffect(() => {
    const bar = filterBarRef.current;
    const root = rootRef.current;
    if (!bar || !root) return undefined;
    // The bar is only sticky on large screens; when it scrolls away the table header sticks to the very top.
    const update = () => {
      const sticky = getComputedStyle(bar).position === 'sticky';
      root.style.setProperty('--plf-sticky-top', sticky ? `${bar.offsetHeight}px` : '0px');
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(bar);
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchFilterOptions()
      .then((o) => {
        if (!cancelled) setOptions(o);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        reportError(err);
        setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [reportError]);

  useEffect(() => {
    let cancelled = false;
    fetchBranches()
      .then((b) => {
        if (!cancelled) setBranches(b);
      })
      .catch((err: unknown) => {
        if (!cancelled) reportError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [reportError]);

  const criteria = useMemo<LeakCriteria>(() => {
    const c: LeakCriteria = { threshold: committedPct / 100 };
    if (filters.rep) c.rep = filters.rep;
    if (filters.branch) c.branch = filters.branch;
    if (filters.segment) c.segment = filters.segment;
    if (filters.productGroup) c.productGroup = filters.productGroup;
    if (filters.startDay) c.startDate = `${filters.startDay}T00:00:00Z`;
    if (filters.endDay) c.endDate = `${filters.endDay}T00:00:00Z`;
    return c;
  }, [committedPct, filters]);

  useEffect(() => {
    let cancelled = false;
    const seq = ++requestSeq.current;
    setLoading(true);
    setError(null);
    analyzeLeaks(criteria)
      .then((r) => {
        if (cancelled || seq !== requestSeq.current) return;
        setResult(r);
        setPage(1);
      })
      .catch((err: unknown) => {
        if (cancelled || seq !== requestSeq.current) return;
        reportError(err);
        setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled && seq === requestSeq.current) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [criteria, reportError]);

    useEffect(() => {
    if (!criteria.branch) {
      setMapResult(null);
      return undefined;
    }
    let cancelled = false;
    const seq = ++mapSeq.current;
    const { branch: _branch, ...withoutBranch } = criteria;
    analyzeLeaks(withoutBranch)
      .then((r) => {
        if (!cancelled && seq === mapSeq.current) setMapResult(r);
      })
      .catch((err: unknown) => {
        if (!cancelled) reportError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [criteria, reportError]);

  const setFilter = useCallback((key: keyof Filters, value: string) => {
    setFilters((f) => ({ ...f, [key]: value }));
  }, []);

    const firstDay = formatDay(options?.firstDate);
  const lastDay = formatDay(options?.lastDate);
  const datePresets = useMemo(() => {
    const last = parseDateValue(lastDay);
    if (!last) return [];
    return [
      { id: 'ytd', label: 'YTD', start: formatDateValue(new Date(Date.UTC(last.getUTCFullYear(), 0, 1))), end: lastDay },
      { id: 'last3', label: 'Last 3 months', start: formatDateValue(minusMonths(last, 3)), end: lastDay },
      { id: 'last1', label: 'Last month', start: formatDateValue(addMonths(last, -1)), end: formatDateValue(addDays(monthStart(last), -1)) },
      { id: 'custom', label: 'Custom', start: '', end: '' },
    ];
  }, [lastDay]);
  const activeDatePreset = customDates ? 'custom' : (datePresets.find((p) => p.id !== 'custom' && p.start === filters.startDay && p.end === filters.endDay)?.id ?? (filters.startDay || filters.endDay ? 'custom' : ''));
  const applyDatePreset = (id: string) => {
    if (id === 'custom') { setCustomDates(true); return; }
    const preset = datePresets.find((p) => p.id === id);
    if (!preset) return;
    setCustomDates(false);
    setFilters((prev) => ({ ...prev, startDay: preset.start, endDay: preset.end }));
    setPage(1);
  };
  const clearDates = () => { setCustomDates(false); setFilters((prev) => ({ ...prev, startDay: '', endDay: '' })); setPage(1); };

  const resetFilters = () => {
    setFilters(EMPTY_FILTERS);
    setThresholdPct(DEFAULT_THRESHOLD_PCT);
    setCommittedPct(DEFAULT_THRESHOLD_PCT);
    setStatusFilter('');
    setCustomDates(false);
  };

  const handleStatusChange = useCallback(async (customerId: string, status: string) => {
    setReviewSavingId(customerId);
    setReviewError(null);
    try {
      await setCustomerStatus(customerId, status);
      setResult((prev) => {
        if (!prev) return prev;
        const customers = prev.customers.map((c) => (c.customerId === customerId ? { ...c, status, reviewed: status !== 'new' } : c));
        return { ...prev, customers, reviewedCustomerCount: customers.filter((c) => statusOf(c) !== 'new').length };
      });
    } catch {
      setReviewError('Could not save the status. Please try again.');
    } finally {
      setReviewSavingId(null);
    }
  }, []);

    const onSort = (key: SortKey) => {
    setSort((s) =>
      s.key === key
        ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' }
        : {
            key,
            dir:
              key === 'rank' || key === 'customerId' || key === 'segment' || key === 'branch' || key === 'rep'
                ? 'asc'
                : 'desc',
          }
    );
    setPage(1);
  };

  /** Rank = position by possible leak (the backend's order); it stays with the customer when the table is re-sorted. */
  const rows = useMemo<RankedRow[]>(() => {
    const query = search.trim().toLowerCase();
    const ranked = (result?.customers ?? []).map((row, i) => ({
      rank: i + 1,
      row,
    }));
    const filtered = ranked.filter(
      ({ row }) => (statusFilter === '' || statusOf(row) === statusFilter) && (!query || row.customerId.toLowerCase().includes(query))
    );
    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => dir * compareRows(a, b, sort.key) || a.rank - b.rank);
  }, [result, statusFilter, search, sort]);

  const maxLeak = useMemo(() => Math.max(0, ...(result?.customers ?? []).map((c) => c.totalLeakSek)), [result]);

  /** Mean gap over all flagged lines (each customer's average weighted by its number of flagged lines). */
  const avgGapFlagged = useMemo(() => {
    const list = result?.customers ?? [];
    const n = list.reduce((s, c) => s + c.flaggedLines, 0);
    return n > 0 ? list.reduce((s, c) => s + c.avgGapPct * c.flaggedLines, 0) / n : null;
  }, [result]);

  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const pageRows = useMemo(() => rows.slice((page - 1) * pageSize, page * pageSize), [rows, page, pageSize]);
  const selectedCustomer = useMemo(
    () => (result?.customers ?? []).find((c) => c.customerId === selectedId) ?? null,
    [result, selectedId]
  );

  /** possible leak per branch, summed from the ranked customers (unfiltered by branch while one is selected). */
  const branchTotals = useMemo<BranchTotal[]>(() => {
    const source = (criteria.branch ? mapResult : result)?.customers ?? [];
    const acc = new Map<string, BranchTotal>();
    source.forEach((c) => {
      const key = c.branch || '(none)';
      const t = acc.get(key) ?? { branch: key, leakSek: 0, flaggedLines: 0, customers: 0 };
      t.leakSek += c.totalLeakSek;
      t.flaggedLines += c.flaggedLines;
      t.customers += 1;
      acc.set(key, t);
    });
    return [...acc.values()].sort((a, b) => b.leakSek - a.leakSek);
  }, [criteria.branch, mapResult, result]);
  const mapTotal = useMemo(() => branchTotals.reduce((s, t) => s + t.leakSek, 0), [branchTotals]);

  const segmentTotals = useMemo<LeakGroupTotal[]>(() => {
    const acc = new Map<string, LeakGroupTotal>();
    (result?.customers ?? []).forEach((c) => {
      const key = c.segment || '(none)';
      const t = acc.get(key) ?? { label: key, leakSek: 0, flaggedLines: 0 };
      t.leakSek += c.totalLeakSek;
      t.flaggedLines += c.flaggedLines;
      acc.set(key, t);
    });
    return [...acc.values()];
  }, [result]);

  /** Customers by severity of their average gap (same bands as the badge). */
  const severityMix = useMemo(() => {
    const list = result?.customers ?? [];
    return {
      high: list.filter((c) => c.avgGapPct > 0.08).length,
      medium: list.filter((c) => c.avgGapPct >= 0.04 && c.avgGapPct <= 0.08).length,
      low: list.filter((c) => c.avgGapPct < 0.04).length,
    };
  }, [result]);

  const topSegment = useMemo(
    () => [...segmentTotals].sort((a, b) => b.leakSek - a.leakSek)[0] ?? null,
    [segmentTotals]
  );

  /** Short plain-language findings for the INSIGHT panel (derived from the analysis result only). */
  const [deltaResults, setDeltaResults] = useState<{ current: LeakResult | null; previous: LeakResult | null }>({ current: null, previous: null });

  useEffect(() => {
    const periods = deltaPeriods(criteria, filters, options);
    if (!periods) {
      setDeltaResults({ current: null, previous: null });
      return;
    }
    let cancelled = false;
    Promise.all([analyzeLeaks(periods.current), analyzeLeaks(periods.previous)])
      .then(([current, previous]) => {
        if (!cancelled) setDeltaResults({ current, previous });
      })
      .catch(() => {
        if (!cancelled) setDeltaResults({ current: null, previous: null });
      });
    return () => {
      cancelled = true;
    };
  }, [criteria, filters, options]);

    const leakPctFraction = result && result.totalInvoicedSek > 0 ? result.totalLeakSek / result.totalInvoicedSek : 0;
  const customersInScope = result?.customersInScope && result.customersInScope > 0 ? result.customersInScope : (options?.customerCount ?? result?.affectedCustomerCount ?? 0);
  const linesShareFraction = result && result.linesInScope > 0 ? result.flaggedLineCount / result.linesInScope : 0;
  const reviewedCount = result?.reviewedCustomerCount ?? 0;
  const reviewedFraction = result && result.affectedCustomerCount > 0 ? reviewedCount / result.affectedCustomerCount : 0;
  const recoveredCustomers = (result?.customers ?? []).filter((c) => statusOf(c) === 'recovered');
  const recoveredSek = recoveredCustomers.reduce((sum, c) => sum + c.totalLeakSek, 0);
  const currentMetrics = kpiMetrics(deltaResults.current);
  const previousMetrics = kpiMetrics(deltaResults.previous);
  const leakDelta = kpiDelta(currentMetrics?.leakPct, previousMetrics?.leakPct);
  const linesDelta = kpiDelta(currentMetrics?.flaggedLines, previousMetrics?.flaggedLines);
  const customersDelta = kpiDelta(currentMetrics?.affectedCustomers, previousMetrics?.affectedCustomers);
  const gapDelta = kpiDelta(currentMetrics?.avgGap, previousMetrics?.avgGap);
  const keyFindingLabels = ['Biggest customer', 'Peak month', 'Biggest product group', 'Most lines to review'];

  const insights = useMemo<Insight[]>(() => {
    if (!result || (result.customers?.length ?? 0) === 0) return [];
    const total = result.totalLeakSek;
    const list: Insight[] = [];
    const first = result.customers?.[0];
    if (first) {
      list.push({
        icon: Trophy,
        text: (
          <>
            <strong>{first.customerId}</strong> alone is {formatPct(total > 0 ? first.totalLeakSek / total : 0, 0)} of
            all possible leaks ({formatSek(first.totalLeakSek)}). Start the review there.
          </>
        ),
      });
    }
    const months = result.byMonth ?? [];
    if (months.length > 1) {
      const peak = [...months].sort((a, b) => b.leakSek - a.leakSek)[0];
      const avg = months.reduce((sum, m) => sum + m.leakSek, 0) / months.length;
      list.push({
        icon: CalendarClock,
        text: (
          <>
            <strong>{monthLong(peak.label)}</strong> peaked at {formatSek(peak.leakSek)},{' '}
            {(peak.leakSek / avg).toFixed(1)}× the monthly average.
          </>
        ),
      });
    }
    const group = [...(result.byProductGroup ?? [])].sort((a, b) => b.leakSek - a.leakSek)[0];
    if (group) {
      list.push({
        icon: Package,
        text: (
          <>
            <strong>{group.label}</strong> is the biggest product group with{' '}
            {formatPct(total > 0 ? group.leakSek / total : 0, 0)} of the possible leak.
          </>
        ),
      });
    }
    const busiestRep = [...(result.byRep ?? [])].sort((a, b) => b.flaggedLines - a.flaggedLines)[0];
    if (busiestRep) {
      list.push({
        icon: UserRound,
        text: (
          <>
            <strong>{busiestRep.label}</strong>&apos;s customers have the most lines that need review (
            {formatCount(busiestRep.flaggedLines)}).
          </>
        ),
      });
    }
    return list;
  }, [result]);

  const nextCase = useMemo(() => (result?.customers ?? []).find((c) => !c.reviewed) ?? null, [result]);

  const openHowItWorks = () => {
    const el = document.getElementById('how-it-works') as HTMLDetailsElement | null;
    if (!el) return;
    el.open = true;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const initialLoad = loading && result == null;
  const noData = options != null && options.invoiceLineCount === 0;
  const threshold = committedPct / 100;
const totalLeak = result?.totalLeakSek ?? 0;
  const noLeaks = !loading && result != null && (result.customers?.length ?? 0) === 0;
  const rangeStart = rows.length === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = Math.min(page * pageSize, rows.length);

  return (
    <div ref={rootRef} className="plf-root plf-body min-h-full">
      {/* Sticky filter bar, directly under the top bar */}
      <div
        ref={filterBarRef}
        className="relative z-30 border-b lg:sticky lg:top-0 border-[var(--plf-border)] bg-[var(--plf-card)]"
        role="search"
        aria-label="Threshold and filters"
      >
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-end gap-x-4 gap-y-2 px-4 py-2 md:px-8">
          <div className="flex w-40 flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="plf-field-label">Threshold</span>
              <span className="text-[12px] font-semibold leading-4 text-[var(--plf-primary)]">
                {thresholdPct.toFixed(1)}%
              </span>
            </div>
            <div className="flex h-7 items-center">
              <ThresholdSlider value={thresholdPct} onChange={setThresholdPct} onCommit={setCommittedPct} ticks={[]} />
            </div>
          </div>
          <FilterSelect
            id="filter-rep"
            label="Rep"
            values={options?.reps}
            value={filters.rep}
            onChange={(v) => setFilter('rep', v)}
          />
          <FilterSelect
            id="filter-branch"
            label="Branch"
            values={options?.branches}
            value={filters.branch}
            onChange={(v) => setFilter('branch', v)}
          />
          <FilterSelect
            id="filter-segment"
            label="Segment"
            values={options?.segments}
            value={filters.segment}
            onChange={(v) => setFilter('segment', v)}
          />
          <FilterSelect
            id="filter-group"
            label="Product group"
            values={options?.productGroups}
            value={filters.productGroup}
            onChange={(v) => setFilter('productGroup', v)}
          />
          <div className="flex flex-col gap-1">
              <span className="plf-field-label">Invoice date</span>
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Date range presets">
                {datePresets.map((preset) => (
                  <Button key={preset.id} variant={activeDatePreset === preset.id ? 'solid' : 'outline'} size="sm" onClick={() => applyDatePreset(preset.id)} aria-pressed={activeDatePreset === preset.id}>
                    {preset.label}
                  </Button>
                ))}
                {(filters.startDay || filters.endDay) && (
                  <>
                    <span className="plf-caption">{filters.startDay || firstDay} – {filters.endDay || lastDay}</span>
                    <Button variant="ghost" size="sm" onClick={clearDates}>Clear</Button>
                  </>
                )}
              </div>
              {customDates && (
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1 text-sm text-[var(--plf-text-muted)]">From<Input type="date" size="sm" className="w-[136px]" value={filters.startDay} min={firstDay} max={filters.endDay || lastDay} onChange={(e) => setFilter('startDay', e.target.value)} id="filter-from" aria-label="From date" /></label>
                  <label className="flex items-center gap-1 text-sm text-[var(--plf-text-muted)]">To<Input type="date" size="sm" className="w-[136px]" value={filters.endDay} min={filters.startDay || firstDay} max={lastDay} onChange={(e) => setFilter('endDay', e.target.value)} id="filter-to" aria-label="To date" /></label>
                </div>
              )}
            </div>
          <Button variant="ghost" appearance="secondary" size="sm" leadingIcon={<RotateCcw />} onClick={resetFilters}>
            Reset
          </Button>
        </div>
      </div>

      <div className="mx-auto flex max-w-[1440px] flex-col gap-6 px-4 py-8 md:px-8">
        {/* Hero */}
        <div className="@container flex flex-col gap-2">
          <HeroBanner
            result={result}
            loading={loading}
            period={firstDay ? `${firstDay} to ${lastDay}` : ''}
            nextCase={nextCase}
            topBranch={branchTotals[0] ? { branch: branchTotals[0].branch, leakSek: branchTotals[0].leakSek } : null}
            onReviewNext={() => nextCase && setSelectedId(nextCase.customerId)}
            onHowItWorks={openHowItWorks}
          />
          <p className="plf-caption px-2">{options && <>{formatCount(options.customerCount)} customers · {formatCount(options.invoiceLineCount)} invoice lines loaded</>}</p>
        </div>

        {noData && (
          <Alert variant="soft" appearance="info">
            <AlertAppearanceIcon appearance="info" />
            <AlertContent>
              <AlertTitle>No invoice data loaded yet</AlertTitle>
              <AlertDescription>
                Upload the four CSV files (or load the synthetic demo files) on the{' '}
                <Link to="/upload" className="plf-focus underline">
                  Upload data
                </Link>{' '}
                page.
              </AlertDescription>
            </AlertContent>
          </Alert>
        )}

        {error && (
          <Alert variant="soft" appearance="destructive">
            <AlertAppearanceIcon appearance="destructive" />
            <AlertContent>
              <AlertTitle>Something went wrong</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </AlertContent>
          </Alert>
        )}

        {/* KPI cards */}
        <SectionHeading
          icon={LayoutDashboard}
          title="Leak highlights"
          hint="Totals for the current threshold and filters"
        />
        <section aria-label="Leak highlights" className="grid grid-cols-1 gap-6 min-[1100px]:grid-cols-3 min-[1440px]:grid-cols-5">
          <KpiCard
            icon={Coins}
            label="Possible leak as % of invoiced value"
            value={loading ? null : formatPct(leakPctFraction, 1)}
            detail={`of ${formatSek(result?.totalInvoicedSek ?? 0)} invoiced value checked`}
            delta={leakDelta}
            visual={
              <ShareBar
                segments={[
                  { label: 'Leak share', value: leakPctFraction, fillClass: 'fill-[var(--plf-primary)]' },
                  { label: 'Rest of invoiced value', value: Math.max(1 - leakPctFraction, 0), fillClass: 'fill-[var(--plf-track)]' },
                ]}
                caption="Share of invoiced value"
              />
            }
          />
          <KpiCard
            icon={ListChecks}
            label="Lines to review"
            value={loading ? null : formatCount(result?.flaggedLineCount)}
            detail={`${formatPct(linesShareFraction, 1)} of ${formatCount(result?.linesInScope)} lines checked`}
            delta={linesDelta}
            visual={
              <ShareBar
                segments={[
                  { label: 'Lines to review', value: linesShareFraction, fillClass: 'fill-[var(--plf-primary)]' },
                  { label: 'Other checked lines', value: Math.max(1 - linesShareFraction, 0), fillClass: 'fill-[var(--plf-track)]' },
                ]}
                caption="Share of checked lines"
              />
            }
          />
          <KpiCard
            icon={Users}
            label="Customers affected"
            value={loading ? null : `${formatCount(result?.affectedCustomerCount)} of ${formatCount(customersInScope)}`}
            detail={`${formatCount(reviewedCount)} with a status set`}
            delta={customersDelta}
            aside={result ? <ProgressRing value={reviewedFraction} label="of affected customers with a status" /> : undefined}
          />
          <KpiCard
            icon={Percent}
            label="Average gap on flagged lines"
            value={loading ? null : avgGapFlagged == null ? '-' : (avgGapFlagged * 100).toFixed(1)}
            unit={avgGapFlagged == null ? undefined : '%'}
            detail={`Below the expected price · threshold ${formatPct(threshold)}`}
            delta={gapDelta}
            visual={
              <div className="flex flex-col gap-2">
                <ShareBar
                  segments={[
                    { value: severityMix.high, fillClass: 'fill-[var(--plf-sev-high-fg)]', label: 'High (over 8%)' },
                    { value: severityMix.medium, fillClass: 'fill-[var(--plf-sev-medium-fg)]', label: 'Medium (4-8%)' },
                    { value: severityMix.low, fillClass: 'fill-[var(--plf-sev-low-fg)]', label: 'Low (under 4%)' },
                  ]}
                  caption="Severity mix"
                />
                <span className="plf-caption flex flex-wrap gap-x-4 gap-y-1">
                  <span className="inline-flex items-center gap-1"><span className="plf-dot bg-[var(--plf-sev-high-fg)]" aria-hidden />{severityMix.high} high</span>
                  <span className="inline-flex items-center gap-1"><span className="plf-dot bg-[var(--plf-sev-medium-fg)]" aria-hidden />{severityMix.medium} medium</span>
                  <span className="inline-flex items-center gap-1"><span className="plf-dot bg-[var(--plf-sev-low-fg)]" aria-hidden />{severityMix.low} low</span>
                </span>
              </div>
            }
          />
                  <KpiCard
            icon={PiggyBank}
            label="SEK recovered"
            value={loading ? null : formatSek(recoveredSek)}
            detail={`${formatCount(recoveredCustomers.length)} customers recovered`}
            delta={{ text: '— vs previous period', direction: 'none' }}
            visual={
              <ShareBar
                segments={[
                  { label: 'Recovered', value: totalLeak > 0 ? recoveredSek / totalLeak : 0, fillClass: 'fill-[var(--plf-primary)]' },
                  { label: 'Still open', value: totalLeak > 0 ? Math.max(1 - recoveredSek / totalLeak, 0) : 1, fillClass: 'fill-[var(--plf-track)]' },
                ]}
                caption="Share of possible leak recovered"
              />
            }
          />
</section>

        <SectionHeading icon={MapPinned} title="Where & who" hint="Click a branch or bar to filter the whole page" />
        <div className="@container">
        <div className="grid grid-cols-1 items-stretch gap-6 @min-[1100px]:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
          <section className="plf-card @container flex min-w-0 flex-col gap-4 p-6" aria-labelledby="branch-title">
            <div className="flex flex-col gap-1">
              <h2 id="branch-title" className="plf-section-title flex items-center gap-2">
                <MapPinned className="size-4 text-[var(--plf-primary)]" aria-hidden />
                Possible leak by branch
              </h2>
              <p className="plf-caption">Possible leak by branch. Bigger bubble = more SEK lost. Click a bubble or branch to filter; click it again to clear.</p>
            </div>
            {loading ? (
              <Skeleton className="h-[340px] w-full" />
            ) : branchTotals.length > 0 ? (
              <BranchMap
                branches={branches}
                totals={branchTotals}
                total={mapTotal}
                selected={filters.branch}
                onSelect={(b) => setFilter('branch', b)}
              />
            ) : (
              <p className="plf-caption">No possible leaks for these filters.</p>
            )}
            {branchTotals[0] && (
              <CardFooter label={`Hotspot branch: ${branchTotals[0].branch}`} value={`${formatSek(branchTotals[0].leakSek)} · ${formatPct(mapTotal > 0 ? branchTotals[0].leakSek / mapTotal : 0, 0)}`} />
            )}
          </section>
          <section className="plf-card flex min-w-0 flex-col gap-4 p-6" aria-labelledby="segment-title">
            <div className="flex flex-col gap-1">
              <h2 id="segment-title" className="plf-section-title flex items-center gap-2">
                <PieChart className="size-4 text-[var(--plf-primary)]" aria-hidden />
                Possible leak by segment
              </h2>
              <p className="plf-caption">Possible leak by customer segment. Click a bar to filter; click it again to clear.</p>
            </div>
            {loading ? (
              <Skeleton className="h-72 w-full" />
            ) : segmentTotals.length > 0 ? (
              <LeakBarChart data={segmentTotals} total={totalLeak} onBarClick={(label) => setFilter('segment', filters.segment === label ? '' : label)} activeLabel={filters.segment} ariaLabel="Bar chart of possible leak by segment" className="h-72" />
            ) : (
              <p className="plf-caption">No possible leaks for these filters.</p>
            )}
            {topSegment && (
              <CardFooter label={`Biggest segment: ${topSegment.label}`} value={formatPct(totalLeak > 0 ? topSegment.leakSek / totalLeak : 0, 0)} />
            )}
          </section>
        </div>
        </div>

        {/* Customers: key findings, table, then rep and product-group charts */}
        <SectionHeading
          icon={Users}
          title="Customers to review"
          hint="Ranked by possible leak · click a customer for the lines"
        />
        <div className="space-y-6">
          <section aria-label="Key findings">
            <h3 className="mb-3 text-base font-semibold text-[var(--plf-text)]">Key findings</h3>
            {insights.length > 0 ? (
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 min-[1100px]:grid-cols-4">
                {insights.map((finding, index) => {
                  const Icon = finding.icon;
                  return (
                    <article key={keyFindingLabels[index] ?? index} className="plf-card flex flex-col gap-2 p-4">
                      <div className="flex items-center gap-2">
                        <span className="flex size-8 items-center justify-center rounded-md bg-[var(--plf-primary-tint)] text-[var(--plf-primary)]">
                          <Icon className="size-5" strokeWidth={2} aria-hidden />
                        </span>
                        <span className="text-xs font-semibold uppercase tracking-wide text-[var(--plf-text-muted)]">{keyFindingLabels[index] ?? 'Finding'}</span>
                      </div>
                      <p className="text-sm leading-6 text-[var(--plf-text)]">{finding.text}</p>
                    </article>
                  );
                })}
              </div>
            ) : (
              <p className="plf-card p-4 text-sm text-[var(--plf-text-muted)]">No findings in this selection.</p>
            )}
          </section>
            <section className="plf-card @container min-w-0" aria-labelledby="customers-title" aria-busy={loading}>
              {/* Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4">
                <div className="flex flex-col">
                  <h2 id="customers-title" className="plf-section-title">
                    Customers
                  </h2>
                  <p className="plf-caption">Ranked by possible leak. Click a customer to see the lines that need review.</p>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2">
                    <span className="plf-field-label">Status</span>
                    <select className="plf-select" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} aria-label="Filter by status">
                      {STATUS_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </select>
                  </label>
                  <InputSearch
                    size="sm"
                    className="w-44"
                    placeholder="Search customer ID"
                    aria-label="Search customer ID"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    onClear={() => {
                      setSearch('');
                      setPage(1);
                    }}
                  />
                  <Button
                    variant="outline"
                    appearance="secondary"
                    size="sm"
                    leadingIcon={<Download />}
                    disabled={rows.length === 0}
                    onClick={() => downloadCustomersCsv(rows, committedPct)}
                  >
                    Export CSV
                  </Button>
                </div>
              </div>

              {noLeaks ? (
                <EmptyState
                  message={EMPTY_MESSAGE}
                  action={
                    <Button
                      variant="outline"
                      appearance="secondary"
                      size="sm"
                      leadingIcon={<RotateCcw />}
                      onClick={resetFilters}
                    >
                      Clear filters
                    </Button>
                  }
                />
              ) : (
                <>
                  {reviewError && (
            <p role="alert" className="mb-3 rounded-lg border px-3 py-2 text-sm" style={{ color: 'var(--plf-danger)', borderColor: 'var(--plf-danger)' }}>
              {reviewError}
            </p>
          )}
          <div className="overflow-x-auto @min-[760px]:overflow-visible">
                    <table className="w-full min-w-[1120px] table-fixed border-collapse">
                      <caption className="sr-only">Customers ranked by possible leak</caption>
                      <colgroup>
                        <col className="w-12" />
                        <col className="w-[96px]" />
                        <col />
                        <col className="w-[11%]" />
                        <col className="w-[176px]" />
                        <col className="w-[80px]" />
                        <col className="w-[112px] @min-[1000px]:w-[168px]" />
                        <col className="w-[96px]" />
                        <col className="w-[132px]" />
                      </colgroup>
                      <thead>
                        <tr>
                          <SortHeader label="#" sortKey="rank" sort={sort} onSort={onSort} />
                          <SortHeader label="Customer ID" sortKey="customerId" sort={sort} onSort={onSort} />
                          <SortHeader label="Segment" sortKey="segment" sort={sort} onSort={onSort} />
                          <SortHeader label="Branch" sortKey="branch" sort={sort} onSort={onSort} />
                          <SortHeader label="Rep" sortKey="rep" sort={sort} onSort={onSort} />
                          <SortHeader
                            label="Lines to review"
                            sortKey="flaggedLines"
                            sort={sort}
                            onSort={onSort}
                            align="right"
                          />
                          <SortHeader
                            label="Possible leak (SEK)"
                            sortKey="totalLeakSek"
                            sort={sort}
                            onSort={onSort}
                            align="right"
                          />
                          <SortHeader
                            label="Average gap"
                            sortKey="avgGapPct"
                            sort={sort}
                            onSort={onSort}
                            align="right"
                          />
                          <SortHeader label="Status" sortKey="status" sort={sort} onSort={onSort} align="center" />
                        </tr>
                      </thead>
                      <tbody className={cn(loading && !initialLoad && 'opacity-60 transition-opacity')}>
                        {initialLoad &&
                          Array.from({ length: pageSize }, (_, i) => (
                            <tr key={`sk-${i}`} aria-hidden>
                              {Array.from({ length: 9 }, (__, j) => (
                                <td key={j} className={TD}>
                                  <Skeleton className="h-4 w-full" />
                                </td>
                              ))}
                            </tr>
                          ))}
                        {!initialLoad &&
                          pageRows.map(({ rank, row: c }) => (
                            <tr
                              key={c.customerId}
                              onClick={() => setSelectedId(c.customerId)}
                              className={cn(
                                'cursor-pointer transition-colors hover:bg-[var(--plf-row-hover)]',
                                selectedId === c.customerId && 'bg-[var(--plf-row-selected)]'
                              )}
                            >
                              <td className={cn(TD, 'text-[var(--plf-text-muted)]')}>{rank}</td>
                              <td className={TD}>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedId(c.customerId);
                                  }}
                                  className="plf-focus rounded-[4px] font-medium text-[var(--plf-primary)] underline-offset-2 hover:underline"
                                >
                                  {c.customerId}
                                </button>
                                {c.reviewed && <span className="sr-only"> (reviewed)</span>}
                              </td>
                              <td className={cn(TD, 'whitespace-nowrap')} title={c.segment}>
                                {c.segment}
                              </td>
                              <td className={cn(TD, 'whitespace-nowrap')} title={c.branch}>
                                {c.branch}
                              </td>
                              <td className={TD} title={c.rep}>
                                <span className="flex min-w-0 items-center gap-2">
                                  <Avatar name={c.rep} />
                                  <span className="whitespace-nowrap">{c.rep}</span>
                                </span>
                              </td>
                              <td className={cn(TD, 'text-right')}>{formatCount(c.flaggedLines)}</td>
                              <td className={TD}>
                                {/* Bar next to the value on wide tables, under it on narrower ones. */}
                                <div className="flex flex-col items-end gap-1 @min-[1000px]:flex-row @min-[1000px]:items-center @min-[1000px]:justify-end @min-[1000px]:gap-2">
                                  <progress
                                    className="plf-bar order-2 shrink-0 @min-[1000px]:order-none"
                                    max={maxLeak || 1}
                                    value={c.totalLeakSek}
                                    aria-hidden
                                  />
                                  <span className="shrink-0 whitespace-nowrap text-right font-medium @min-[1000px]:w-[88px]">
                                    {formatSek(c.totalLeakSek)}
                                  </span>
                                </div>
                              </td>
                              <td className={cn(TD, 'text-right')}>
                                <GapBadge gap={c.avgGapPct} />
                              </td>
                              {/* The checkbox cell does not open the drawer. */}
                              <td className="px-3 py-3">
                        <select className="plf-select" value={statusOf(c)} onChange={(e) => void handleStatusChange(c.customerId, e.target.value)} onClick={(e) => e.stopPropagation()} disabled={reviewSavingId === c.customerId} aria-label={`Status for customer ${c.customerId}`}>
                          {STATUS_OPTIONS.filter((option) => option.value !== '').map((option) => (
                            <option key={option.value} value={option.value}>{option.label}</option>
                          ))}
                        </select>
                      </td>
                            </tr>
                          ))}
                        {!initialLoad && pageRows.length === 0 && (
                          <tr>
                            <td colSpan={9} className="p-0">
                              <EmptyState
                                message={
                                  search.trim()
                                    ? `No affected customer matches "${search.trim()}".`
                                    : 'No leaks match these filters'
                                }
                              />
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Footer: rows per page + range + pager */}
                  <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4">
                    <div className="flex items-center gap-2">
                      <label htmlFor="rows-per-page" className="plf-caption">
                        Rows per page
                      </label>
                      <select
                        id="rows-per-page"
                        className="plf-select plf-focus"
                        value={pageSize}
                        onChange={(e) => {
                          setPageSize(Number(e.target.value));
                          setPage(1);
                        }}
                      >
                        {PAGE_SIZE_OPTIONS.map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="plf-caption">
                        {formatCount(rangeStart)}–{formatCount(rangeEnd)} of {formatCount(rows.length)} customers
                      </span>
                      {pageCount > 1 && <Pagination page={page} pageCount={pageCount} onPageChange={setPage} />}
                    </div>
                  </div>
                </>
              )}
            </section>

            <div className="grid grid-cols-1 gap-6 min-[1100px]:grid-cols-2">
              <ChartCard
                title="Possible leak by rep"
                caption="Possible leak for the customers each rep handles"
                kind="rep"
                data={result?.byRep ?? []}
                total={totalLeak}
                loading={loading}
                ariaLabel="Bar chart of Possible leak by rep"
              />
              <ChartCard
                title="Possible leak by product group"
                caption="Possible leak per product group"
                kind="product group"
                data={result?.byProductGroup ?? []}
                total={totalLeak}
                loading={loading}
                ariaLabel="Bar chart of Possible leak by product group"
              />
            </div>
        </div>

        <FormulaCard threshold={threshold} />
      </div>

      <CustomerDrillDown
        customer={selectedCustomer}
        criteria={criteria}
        onClose={() => setSelectedId(null)}
        onStatusChange={handleStatusChange}
      />
    </div>
  );
}
