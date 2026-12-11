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

/** Summary, ranked customers and chart totals for the current threshold + filters. */
export function analyzeLeaks(criteria: LeakCriteria): Promise<LeakResult> {
  return c3Call('PriceLeakAnalysis', 'analyze', null, [criteria]);
}

/** One customer's flagged lines (largest leak first). */
export async function fetchFlaggedLines(customerId: string, criteria: LeakCriteria): Promise<PricingInvoiceLine[]> {
  const lines: PricingInvoiceLine[] | null = await c3Call('PriceLeakAnalysis', 'flaggedLines', null, [
    customerId,
    criteria,
  ]);
  return lines ?? [];
}

/** Dropdown values and loaded-data counts. */
export function fetchFilterOptions(): Promise<LeakFilterOptions> {
  return c3Call('PriceLeakAnalysis', 'filterOptions', null, []);
}

/** Marks or un-marks a customer as reviewed. */
export function setCustomerReviewed(customerId: string, reviewed: boolean): Promise<unknown> {
  return c3Call('PricingCustomer', 'markReviewed', { id: customerId }, [reviewed]);
}

/** Sets a customer's review status (new, in_review, recovered or accepted). */
export async function setCustomerStatus(customerId: string, status: string): Promise<void> {
  await c3Call('PricingCustomer', 'setStatus', { id: customerId }, [status]);
}

/** Uploads one CSV file; the backend recomputes expected prices afterwards. */
export function importCsv(kind: LeakFileKind, csvText: string, append: boolean): Promise<LeakImportResult> {
  return c3Call('PriceLeakData', 'importCsv', null, [kind, csvText, append]);
}

/** Branch locations for the map (small reference table). */
export async function fetchBranches(): Promise<PricingBranch[]> {
  const res = await c3Call('PricingBranch', 'fetch', null, [
    { include: 'id, latitude, longitude, region', limit: 500, offset: 0 },
  ]);
  return res?.objs ?? [];
}
