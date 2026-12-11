/**
 * Standalone local engine: a faithful TypeScript port of the C3 backend
 * (src/PriceLeakData.js and src/PriceLeakAnalysis.js) so the dashboard can run
 * entirely in the browser with no C3 environment or auth token.
 *
 * Behaviour mirrors the backend exactly: CSV parsing (quotes, BOM, semicolon
 * delimiter with decimal commas, discounts given as fractions or percents),
 * expected-price recomputation (campaign windows, largest overlapping
 * discount, unmatched lines), threshold flagging, ranking and group totals.
 */

import type {
  LeakCriteria,
  LeakCustomerRow,
  LeakFileKind,
  LeakFilterOptions,
  LeakGroupTotal,
  LeakImportResult,
  LeakResult,
  PricingBranch,
  PricingInvoiceLine,
} from '@/Interfaces';

export interface LocalCustomer {
  id: string;
  segment: string;
  branch: string;
  rep: string;
  agreedDiscount: number;
}

export interface LocalProduct {
  id: string;
  productGroup: string;
  listPrice: number;
}

export interface LocalCampaign {
  id: string;
  productGroup: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  extraDiscount: number;
}

export interface LocalInvoiceLine {
  id: string;
  invoiceDate: string; // YYYY-MM-DD
  customerId: string;
  productId: string;
  quantity: number;
  invoicedPrice: number;
}

export interface ComputedLine extends LocalInvoiceLine {
  productGroup?: string;
  listPrice?: number;
  agreedDiscount?: number;
  extraDiscount?: number;
  campaignId?: string;
  expectedPrice?: number;
  gapPct?: number;
  leakSek?: number;
}

export interface LocalStore {
  customers: Map<string, LocalCustomer>;
  products: Map<string, LocalProduct>;
  campaigns: Map<string, LocalCampaign>;
  lines: Map<string, LocalInvoiceLine>;
  computed: ComputedLine[];
  statuses: Map<string, string>;
}

export const REVIEW_STATUSES = ['new', 'in_review', 'recovered', 'accepted'];

const MAX_ERRORS = 20;
const MAX_DRILL_DOWN_LINES = 1000;
const DEFAULT_THRESHOLD = 0.02;

export function emptyStore(): LocalStore {
  return {
    customers: new Map(),
    products: new Map(),
    campaigns: new Map(),
    lines: new Map(),
    computed: [],
    statuses: new Map(),
  };
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

/* ------------------------------------------------------------------ */
/* CSV parsing (port of parseCsv)                                      */
/* ------------------------------------------------------------------ */

export function parseCsv(text: string): { rows: string[][]; decimalComma: boolean } {
  let input = text;
  if (input.charCodeAt(0) === 0xfeff) {
    input = input.substring(1);
  }
  const firstNl = input.indexOf('\n');
  const firstLine = input.substring(0, firstNl < 0 ? input.length : firstNl);
  const delim = firstLine.indexOf(';') >= 0 && firstLine.indexOf(',') < 0 ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  const n = input.length;
  while (i < n) {
    let ch = input.charAt(i);
    if (inQuotes) {
      if (ch === '"') {
        if (input.charAt(i + 1) === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
      } else {
        field += ch;
      }
      i++;
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      i++;
      continue;
    }
    if (ch === delim || ch === '\n' || ch === '\r') {
      row.push(field);
      field = '';
      if (ch !== delim) {
        rows.push(row);
        row = [];
        if (ch === '\r' && input.charAt(i + 1) === '\n') {
          i++;
        }
      }
      i++;
      continue;
    }
    const start = i;
    while (i < n) {
      ch = input.charAt(i);
      if (ch === delim || ch === '\n' || ch === '\r' || ch === '"') {
        break;
      }
      i++;
    }
    field += input.substring(start, i);
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return { rows, decimalComma: delim === ';' };
}

function cleanText(value: string | undefined, column: string, required = false): string {
  const v = value == null ? '' : String(value).trim();
  if (required && v === '') {
    throw new Error(`${column} is empty`);
  }
  return v;
}

function parseNumber(value: string | undefined, column: string, decimalComma: boolean): number {
  let v = cleanText(value, column, true).replace(/\s/g, '');
  if (decimalComma) {
    v = v.replace(',', '.');
  }
  const num = Number(v);
  if (v === '' || Number.isNaN(num)) {
    throw new Error(`${column} "${value}" is not a number`);
  }
  return num;
}

/** Discounts may be given as fractions (0.20) or percentages (20); both mean 20%. */
function parseDiscount(value: string | undefined, column: string, decimalComma: boolean): number {
  let num = parseNumber(value, column, decimalComma);
  if (num > 1) {
    num = num / 100;
  }
  if (num < 0 || num >= 1) {
    throw new Error(`${column} "${value}" must be between 0 and 1 (or 0-100%)`);
  }
  return num;
}

function parseDate(value: string | undefined, column: string): string {
  const v = cleanText(value, column, true);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  const month = m ? Number(m[2]) : 0;
  const day = m ? Number(m[3]) : 0;
  if (!m || month < 1 || month > 12 || day < 1 || day > 31) {
    throw new Error(`${column} "${value}" is not a valid date (expected YYYY-MM-DD)`);
  }
  return `${m[1]}-${m[2]}-${m[3]}`;
}

type RowGetter = (col: string) => string | undefined;

interface Spec<T> {
  columns: string[];
  toObj: (get: RowGetter, decimalComma: boolean) => T;
}

const SPECS: Record<LeakFileKind, Spec<LocalCustomer | LocalProduct | LocalCampaign | LocalInvoiceLine>> = {
  customers: {
    columns: ['customer_id', 'segment', 'branch', 'rep', 'agreed_discount'],
    toObj: (get, dc) => ({
      id: cleanText(get('customer_id'), 'customer_id', true),
      segment: cleanText(get('segment'), 'segment'),
      branch: cleanText(get('branch'), 'branch'),
      rep: cleanText(get('rep'), 'rep'),
      agreedDiscount: parseDiscount(get('agreed_discount'), 'agreed_discount', dc),
    }),
  },
  products: {
    columns: ['product_id', 'product_group', 'list_price'],
    toObj: (get, dc) => {
      const price = parseNumber(get('list_price'), 'list_price', dc);
      if (price <= 0) {
        throw new Error('list_price must be greater than 0');
      }
      return {
        id: cleanText(get('product_id'), 'product_id', true),
        productGroup: cleanText(get('product_group'), 'product_group', true),
        listPrice: price,
      };
    },
  },
  campaigns: {
    columns: ['product_group', 'start_date', 'end_date', 'extra_discount'],
    toObj: (get, dc) => {
      const group = cleanText(get('product_group'), 'product_group', true);
      const startDate = parseDate(get('start_date'), 'start_date');
      const endDate = parseDate(get('end_date'), 'end_date');
      if (endDate < startDate) {
        throw new Error('end_date is before start_date');
      }
      const id = `${group}_${startDate.replace(/-/g, '')}_${endDate.replace(/-/g, '')}`.replace(/[^A-Za-z0-9_-]+/g, '-');
      return {
        id,
        productGroup: group,
        startDate,
        endDate,
        extraDiscount: parseDiscount(get('extra_discount'), 'extra_discount', dc),
      };
    },
  },
  invoice_lines: {
    columns: ['line_id', 'date', 'customer_id', 'product_id', 'quantity', 'invoiced_price'],
    toObj: (get, dc) => ({
      id: cleanText(get('line_id'), 'line_id', true),
      invoiceDate: parseDate(get('date'), 'date'),
      customerId: cleanText(get('customer_id'), 'customer_id', true),
      productId: cleanText(get('product_id'), 'product_id', true),
      quantity: parseNumber(get('quantity'), 'quantity', dc),
      invoicedPrice: parseNumber(get('invoiced_price'), 'invoiced_price', dc),
    }),
  },
};

function mapForKind(store: LocalStore, kind: LeakFileKind): Map<string, never> {
  switch (kind) {
    case 'customers':
      return store.customers as Map<string, never>;
    case 'products':
      return store.products as Map<string, never>;
    case 'campaigns':
      return store.campaigns as Map<string, never>;
    case 'invoice_lines':
      return store.lines as Map<string, never>;
  }
}

/* ------------------------------------------------------------------ */
/* Recompute (port of recompute)                                       */
/* ------------------------------------------------------------------ */

export function recompute(store: LocalStore): { linesRecomputed: number; linesUnmatched: number } {
  const campaignsByGroup = new Map<string, LocalCampaign[]>();
  store.campaigns.forEach((c) => {
    const list = campaignsByGroup.get(c.productGroup) ?? [];
    list.push(c);
    campaignsByGroup.set(c.productGroup, list);
  });

  let unmatched = 0;
  const computed: ComputedLine[] = [];
  store.lines.forEach((l) => {
    const customer = store.customers.get(l.customerId);
    const product = store.products.get(l.productId);
    const agreed = customer ? customer.agreedDiscount : null;
    const listPrice = product ? product.listPrice : null;
    const group = product ? product.productGroup : null;
    const line: ComputedLine = { ...l };
    if (agreed == null || listPrice == null || group == null) {
      unmatched++;
    } else {
      let extra = 0;
      let campaignId: string | undefined;
      (campaignsByGroup.get(group) ?? []).forEach((c) => {
        if (l.invoiceDate >= c.startDate && l.invoiceDate <= c.endDate && c.extraDiscount > extra) {
          extra = c.extraDiscount;
          campaignId = c.id;
        }
      });
      const expected = listPrice * (1 - agreed - extra);
      line.productGroup = group;
      line.listPrice = listPrice;
      line.agreedDiscount = agreed;
      line.extraDiscount = extra;
      line.campaignId = campaignId;
      if (expected > 0) {
        line.expectedPrice = expected;
        line.gapPct = 1 - l.invoicedPrice / expected;
        line.leakSek = round2(Math.max(0, expected - l.invoicedPrice) * (l.quantity || 0));
      }
    }
    computed.push(line);
  });
  store.computed = computed;
  return { linesRecomputed: computed.length, linesUnmatched: unmatched };
}

/* ------------------------------------------------------------------ */
/* CSV import (port of importCsv)                                      */
/* ------------------------------------------------------------------ */

export function importCsv(store: LocalStore, kind: LeakFileKind, csvText: string, append: boolean): LeakImportResult {
  const spec = SPECS[kind];
  if (!spec) {
    throw new Error(`Unknown file kind "${kind}". Use one of: ${Object.keys(SPECS).join(', ')}`);
  }
  const parsed = parseCsv(csvText || '');
  const table = parsed.rows;
  if (table.length === 0) {
    throw new Error('The file is empty.');
  }
  const header = table[0].map((h) => String(h).trim().toLowerCase());
  const missing = spec.columns.filter((c) => header.indexOf(c) < 0);
  if (missing.length > 0) {
    throw new Error(
      `Missing column(s) in ${kind}.csv: ${missing.join(', ')}. Expected columns: ${spec.columns.join(', ')}`
    );
  }

  const objs: Array<LocalCustomer | LocalProduct | LocalCampaign | LocalInvoiceLine> = [];
  const errors: string[] = [];
  let rowsRead = 0;
  let rejected = 0;
  for (let r = 1; r < table.length; r++) {
    const cells = table[r];
    if (cells.length === 1 && String(cells[0]).trim() === '') {
      continue; // blank line
    }
    rowsRead++;
    const get: RowGetter = (col) => cells[header.indexOf(col)];
    try {
      objs.push(spec.toObj(get, parsed.decimalComma));
    } catch (e) {
      rejected++;
      if (errors.length < MAX_ERRORS) {
        errors.push(`Line ${r + 1}: ${(e as Error).message}`);
      }
    }
  }
  if (objs.length === 0) {
    throw new Error(
      `No valid rows found in ${kind}.csv, existing data was left unchanged.${errors.length ? ` ${errors[0]}` : ''}`
    );
  }

  const map = mapForKind(store, kind);
  if (!append) {
    map.clear();
  }
  objs.forEach((o) => map.set(o.id, o as never));

  const counts = recompute(store);
  return {
    kind,
    rowsRead,
    rowsLoaded: objs.length,
    rowsRejected: rejected,
    errors,
    linesRecomputed: counts.linesRecomputed,
    linesUnmatched: counts.linesUnmatched,
  };
}

/* ------------------------------------------------------------------ */
/* Analysis (port of PriceLeakAnalysis)                                */
/* ------------------------------------------------------------------ */

function thresholdOf(criteria?: LeakCriteria): number {
  return criteria && criteria.threshold != null ? criteria.threshold : DEFAULT_THRESHOLD;
}

function dayOf(iso?: string): string | undefined {
  return iso ? iso.slice(0, 10) : undefined;
}

/** Lines that can be checked (they have an expected price) and match the filters. */
function inScope(store: LocalStore, line: ComputedLine, criteria?: LeakCriteria): boolean {
  if (line.expectedPrice == null) {
    return false;
  }
  if (!criteria) {
    return true;
  }
  const customer = store.customers.get(line.customerId);
  if (criteria.rep && customer?.rep !== criteria.rep) return false;
  if (criteria.branch && customer?.branch !== criteria.branch) return false;
  if (criteria.segment && customer?.segment !== criteria.segment) return false;
  if (criteria.productGroup && line.productGroup !== criteria.productGroup) return false;
  const start = dayOf(criteria.startDate);
  const end = dayOf(criteria.endDate);
  if (start && line.invoiceDate < start) return false;
  if (end && line.invoiceDate > end) return false; // end day is inclusive
  return true;
}

function isFlagged(store: LocalStore, line: ComputedLine, criteria?: LeakCriteria): boolean {
  return inScope(store, line, criteria) && (line.gapPct ?? 0) > thresholdOf(criteria);
}

interface GroupAcc {
  label: string;
  leakSek: number;
  flaggedLines: number;
}

function addTo(map: Map<string, GroupAcc>, key: string | undefined, leak: number): void {
  const k = key || '(none)';
  const g = map.get(k) ?? { label: k, leakSek: 0, flaggedLines: 0 };
  g.leakSek += leak;
  g.flaggedLines++;
  map.set(k, g);
}

function toGroupTotals(map: Map<string, GroupAcc>, byLabel = false): LeakGroupTotal[] {
  const rows = Array.from(map.values());
  rows.sort((a, b) => {
    if (byLabel) {
      return a.label < b.label ? -1 : a.label > b.label ? 1 : 0;
    }
    return b.leakSek - a.leakSek;
  });
  return rows.map((g) => ({ label: g.label, leakSek: round2(g.leakSek), flaggedLines: g.flaggedLines }));
}

export function statusOf(store: LocalStore, customerId: string): string {
  return store.statuses.get(customerId) ?? 'new';
}

export function analyze(store: LocalStore, criteria?: LeakCriteria): LeakResult {
  const byCustomer = new Map<
    string,
    {
      customerId: string;
      segment?: string;
      branch?: string;
      rep?: string;
      agreedDiscount?: number;
      flaggedLines: number;
      totalLeakSek: number;
      gapSum: number;
    }
  >();
  const byRep = new Map<string, GroupAcc>();
  const byGroup = new Map<string, GroupAcc>();
  const byMonth = new Map<string, GroupAcc>();
  let totalLeak = 0;
  let flaggedCount = 0;

  store.computed.forEach((l) => {
    if (!isFlagged(store, l, criteria)) {
      return;
    }
    const leak = l.leakSek || 0;
    const c = store.customers.get(l.customerId);
    const row = byCustomer.get(l.customerId) ?? {
      customerId: l.customerId,
      segment: c?.segment,
      branch: c?.branch,
      rep: c?.rep,
      agreedDiscount: l.agreedDiscount,
      flaggedLines: 0,
      totalLeakSek: 0,
      gapSum: 0,
    };
    row.flaggedLines++;
    row.totalLeakSek += leak;
    row.gapSum += l.gapPct ?? 0;
    byCustomer.set(l.customerId, row);
    addTo(byRep, c?.rep, leak);
    addTo(byGroup, l.productGroup, leak);
    addTo(byMonth, l.invoiceDate.substring(0, 7), leak);
    totalLeak += leak;
    flaggedCount++;
  });

  const rows = Array.from(byCustomer.values()).sort((a, b) => b.totalLeakSek - a.totalLeakSek);
  let reviewedCount = 0;
  const customers: LeakCustomerRow[] = rows.map((r) => {
    const status = statusOf(store, r.customerId);
    const reviewed = status !== 'new';
    if (reviewed) {
      reviewedCount++;
    }
    return {
      customerId: r.customerId,
      segment: r.segment,
      branch: r.branch,
      rep: r.rep,
      agreedDiscount: r.agreedDiscount,
      flaggedLines: r.flaggedLines,
      totalLeakSek: round2(r.totalLeakSek),
      avgGapPct: r.gapSum / r.flaggedLines,
      reviewed,
      status,
    };
  });

  let totalInvoicedSek = 0;
  let linesInScope = 0;
  const scopeCustomers = new Set<string>();
  store.computed.forEach((line) => {
    if (!inScope(store, line, criteria)) {
      return;
    }
    linesInScope++;
    totalInvoicedSek += (line.invoicedPrice || 0) * (line.quantity || 0);
    scopeCustomers.add(line.customerId);
  });

  return {
    threshold: thresholdOf(criteria),
    totalLeakSek: round2(totalLeak),
    flaggedLineCount: flaggedCount,
    affectedCustomerCount: byCustomer.size,
    reviewedCustomerCount: reviewedCount,
    linesInScope,
    totalInvoicedSek: round2(totalInvoicedSek),
    customersInScope: scopeCustomers.size,
    customers,
    byRep: toGroupTotals(byRep),
    byProductGroup: toGroupTotals(byGroup),
    byMonth: toGroupTotals(byMonth, true),
  };
}

export function flaggedLines(store: LocalStore, customerId: string, criteria?: LeakCriteria): PricingInvoiceLine[] {
  return store.computed
    .filter((l) => l.customerId === customerId && isFlagged(store, l, criteria))
    .sort((a, b) => (b.leakSek ?? 0) - (a.leakSek ?? 0))
    .slice(0, MAX_DRILL_DOWN_LINES)
    .map((l) => ({
      id: l.id,
      invoiceDate: `${l.invoiceDate}T00:00:00Z`,
      product: { id: l.productId },
      campaign: l.campaignId ? { id: l.campaignId } : undefined,
      productGroup: l.productGroup,
      quantity: l.quantity,
      listPrice: l.listPrice ?? 0,
      agreedDiscount: l.agreedDiscount ?? 0,
      extraDiscount: l.extraDiscount ?? 0,
      expectedPrice: l.expectedPrice ?? 0,
      invoicedPrice: l.invoicedPrice,
      gapPct: l.gapPct ?? 0,
      leakSek: l.leakSek ?? 0,
    }));
}

function sortedKeys(values: Iterable<string>): string[] {
  return Array.from(new Set(values)).sort();
}

export function filterOptions(store: LocalStore): LeakFilterOptions {
  const dates = Array.from(store.lines.values()).map((l) => l.invoiceDate);
  dates.sort();
  const checkable = store.computed.filter((l) => l.expectedPrice != null).length;
  return {
    reps: sortedKeys(Array.from(store.customers.values()).map((c) => c.rep).filter(Boolean)),
    branches: sortedKeys(Array.from(store.customers.values()).map((c) => c.branch).filter(Boolean)),
    segments: sortedKeys(Array.from(store.customers.values()).map((c) => c.segment).filter(Boolean)),
    productGroups: sortedKeys(Array.from(store.products.values()).map((p) => p.productGroup).filter(Boolean)),
    firstDate: dates.length ? `${dates[0]}T00:00:00Z` : undefined,
    lastDate: dates.length ? `${dates[dates.length - 1]}T00:00:00Z` : undefined,
    customerCount: store.customers.size,
    productCount: store.products.size,
    campaignCount: store.campaigns.size,
    invoiceLineCount: store.lines.size,
    unmatchedLineCount: store.lines.size - checkable,
  };
}

export function setStatus(store: LocalStore, customerId: string, status: string): string {
  const normalized = REVIEW_STATUSES.indexOf(status) >= 0 ? status : 'new';
  store.statuses.set(customerId, normalized);
  return normalized;
}

/** Branch seed locations (same content as data/PricingBranch/PricingBranch.json). */
export const BRANCH_SEED: PricingBranch[] = [
  { id: 'Stockholm', latitude: 59.3293, longitude: 18.0686, region: 'East' },
  { id: 'Uppsala', latitude: 59.8586, longitude: 17.6389, region: 'East' },
  { id: 'Linköping', latitude: 58.4108, longitude: 15.6214, region: 'East' },
  { id: 'Göteborg', latitude: 57.7089, longitude: 11.9746, region: 'West' },
  { id: 'Malmö', latitude: 55.605, longitude: 13.0038, region: 'South' },
];
