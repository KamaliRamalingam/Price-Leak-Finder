/**
 * Local-mode store: keeps the engine's data in memory, persists it (and the
 * review statuses) in localStorage, and loads the synthetic sample data on
 * first run so the dashboard shows numbers immediately.
 */

import type {
  LeakCriteria,
  LeakFileKind,
  LeakFilterOptions,
  LeakImportResult,
  LeakResult,
  PricingBranch,
  PricingInvoiceLine,
} from '@/Interfaces';
import {
  BRANCH_SEED,
  LocalCampaign,
  LocalCustomer,
  LocalInvoiceLine,
  LocalProduct,
  LocalStore,
  analyze,
  emptyStore,
  filterOptions,
  flaggedLines,
  importCsv,
  recompute,
  setStatus,
} from './engine';

const DATA_KEY = 'plf-local-data-v1';
const STATUS_KEY = 'plf-local-statuses-v1';
const SAMPLE_FILES: LeakFileKind[] = ['customers', 'products', 'campaigns', 'invoice_lines'];

const store: LocalStore = emptyStore();
let loadPromise: Promise<void> | null = null;

interface PersistedData {
  customers: LocalCustomer[];
  products: LocalProduct[];
  campaigns: LocalCampaign[];
  lines: LocalInvoiceLine[];
}

function persistData(): void {
  try {
    const data: PersistedData = {
      customers: Array.from(store.customers.values()),
      products: Array.from(store.products.values()),
      campaigns: Array.from(store.campaigns.values()),
      lines: Array.from(store.lines.values()),
    };
    window.localStorage.setItem(DATA_KEY, JSON.stringify(data));
  } catch {
    // Storage full or unavailable: the in-memory store still works for the session.
  }
}

function persistStatuses(): void {
  try {
    window.localStorage.setItem(STATUS_KEY, JSON.stringify(Array.from(store.statuses.entries())));
  } catch {
    // Ignore: statuses still apply for the session.
  }
}

function restore(): boolean {
  try {
    const rawStatuses = window.localStorage.getItem(STATUS_KEY);
    if (rawStatuses) {
      (JSON.parse(rawStatuses) as Array<[string, string]>).forEach(([id, status]) => store.statuses.set(id, status));
    }
    const raw = window.localStorage.getItem(DATA_KEY);
    if (!raw) {
      return false;
    }
    const data = JSON.parse(raw) as PersistedData;
    data.customers.forEach((c) => store.customers.set(c.id, c));
    data.products.forEach((p) => store.products.set(p.id, p));
    data.campaigns.forEach((c) => store.campaigns.set(c.id, c));
    data.lines.forEach((l) => store.lines.set(l.id, l));
    recompute(store);
    return store.lines.size > 0;
  } catch {
    return false;
  }
}

async function loadSampleData(): Promise<void> {
  const base = import.meta.env.BASE_URL || '/';
  for (const kind of SAMPLE_FILES) {
    const res = await fetch(`${base}sample-data/${kind}.csv`);
    if (!res.ok) {
      throw new Error(`Could not load sample data file ${kind}.csv (HTTP ${res.status})`);
    }
    importCsv(store, kind, await res.text(), false);
  }
  persistData();
}

function ensureLoaded(): Promise<void> {
  if (!loadPromise) {
    loadPromise = (async () => {
      if (!restore()) {
        await loadSampleData();
      }
    })();
  }
  return loadPromise;
}

/* API-shaped wrappers used by pages/PriceLeaks/api.ts in local mode. */

export async function localAnalyze(criteria: LeakCriteria): Promise<LeakResult> {
  await ensureLoaded();
  return analyze(store, criteria);
}

export async function localFlaggedLines(customerId: string, criteria: LeakCriteria): Promise<PricingInvoiceLine[]> {
  await ensureLoaded();
  return flaggedLines(store, customerId, criteria);
}

export async function localFilterOptions(): Promise<LeakFilterOptions> {
  await ensureLoaded();
  return filterOptions(store);
}

export async function localSetCustomerStatus(customerId: string, status: string): Promise<void> {
  await ensureLoaded();
  setStatus(store, customerId, status);
  persistStatuses();
}

export async function localSetCustomerReviewed(customerId: string, reviewed: boolean): Promise<void> {
  await localSetCustomerStatus(customerId, reviewed ? 'in_review' : 'new');
}

export async function localImportCsv(kind: LeakFileKind, csvText: string, append: boolean): Promise<LeakImportResult> {
  await ensureLoaded();
  const result = importCsv(store, kind, csvText, append);
  persistData();
  return result;
}

export async function localBranches(): Promise<PricingBranch[]> {
  await ensureLoaded();
  return BRANCH_SEED;
}
