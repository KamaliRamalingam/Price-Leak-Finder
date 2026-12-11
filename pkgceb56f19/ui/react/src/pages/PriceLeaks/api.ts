import { c3Call } from '@/c3Action';
import {
  LeakCriteria,
  LeakFileKind,
  LeakFilterOptions,
  LeakImportResult,
  LeakResult,
  PricingBranch,
  PricingInvoiceLine,
} from '@/Interfaces';
import {
  localAnalyze,
  localBranches,
  localFilterOptions,
  localFlaggedLines,
  localImportCsv,
  localSetCustomerReviewed,
  localSetCustomerStatus,
} from '@/local/store';

/**
 * Standalone local mode (VITE_LOCAL_MODE=true): every call is served by the
 * in-browser engine in src/local/, with no C3 backend or auth token needed.
 * With the flag off, calls go to the C3 backend exactly as before.
 */
const LOCAL_MODE = import.meta.env.VITE_LOCAL_MODE === 'true';

/** Summary, ranked customers and chart totals for the current threshold + filters. */
export function analyzeLeaks(criteria: LeakCriteria): Promise<LeakResult> {
  return LOCAL_MODE ? localAnalyze(criteria) : c3Call('PriceLeakAnalysis', 'analyze', null, [criteria]);
}

/** One customer's flagged lines (largest leak first). */
export async function fetchFlaggedLines(customerId: string, criteria: LeakCriteria): Promise<PricingInvoiceLine[]> {
  if (LOCAL_MODE) {
    return localFlaggedLines(customerId, criteria);
  }
  const lines: PricingInvoiceLine[] | null = await c3Call('PriceLeakAnalysis', 'flaggedLines', null, [
    customerId,
    criteria,
  ]);
  return lines ?? [];
}

/** Dropdown values and loaded-data counts. */
export function fetchFilterOptions(): Promise<LeakFilterOptions> {
  return LOCAL_MODE ? localFilterOptions() : c3Call('PriceLeakAnalysis', 'filterOptions', null, []);
}

/** Marks or un-marks a customer as reviewed. */
export function setCustomerReviewed(customerId: string, reviewed: boolean): Promise<unknown> {
  return LOCAL_MODE
    ? localSetCustomerReviewed(customerId, reviewed)
    : c3Call('PricingCustomer', 'markReviewed', { id: customerId }, [reviewed]);
}

/** Sets a customer's review status (new, in_review, recovered or accepted). */
export async function setCustomerStatus(customerId: string, status: string): Promise<void> {
  if (LOCAL_MODE) {
    return localSetCustomerStatus(customerId, status);
  }
  await c3Call('PricingCustomer', 'setStatus', { id: customerId }, [status]);
}

/** Uploads one CSV file; the backend recomputes expected prices afterwards. */
export function importCsv(kind: LeakFileKind, csvText: string, append: boolean): Promise<LeakImportResult> {
  return LOCAL_MODE ? localImportCsv(kind, csvText, append) : c3Call('PriceLeakData', 'importCsv', null, [kind, csvText, append]);
}

/** Branch locations for the map (small reference table). */
export async function fetchBranches(): Promise<PricingBranch[]> {
  if (LOCAL_MODE) {
    return localBranches();
  }
  const res = await c3Call('PricingBranch', 'fetch', null, [
    { include: 'id, latitude, longitude, region', limit: 500, offset: 0 },
  ]);
  return res?.objs ?? [];
}
