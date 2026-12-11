/*
 * Copyright 2009-2025 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

/** Threshold + filters sent to PriceLeakAnalysis.analyze / flaggedLines (PriceLeakAnalysis.Criteria). */
export interface LeakCriteria {
  /** Fraction, e.g. 0.02 = 2%. */
  threshold: number;
  rep?: string;
  branch?: string;
  segment?: string;
  productGroup?: string;
  /** ISO datetime, e.g. 2026-01-01T00:00:00Z (inclusive day). */
  startDate?: string;
  /** ISO datetime, e.g. 2026-10-31T00:00:00Z (inclusive day). */
  endDate?: string;
}

/** PriceLeakAnalysis.CustomerRow */
export interface LeakCustomerRow {
  customerId: string;
  segment?: string;
  branch?: string;
  rep?: string;
  agreedDiscount?: number;
  flaggedLines: number;
  totalLeakSek: number;
  avgGapPct: number;
  reviewed?: boolean;
  status?: string;
}

/** PriceLeakAnalysis.GroupTotal */
export interface LeakGroupTotal {
  label: string;
  leakSek: number;
  flaggedLines: number;
}

/** PriceLeakAnalysis.Result */
export interface LeakResult {
  threshold: number;
  totalLeakSek: number;
  flaggedLineCount: number;
  affectedCustomerCount: number;
  reviewedCustomerCount?: number;
  linesInScope: number;
  totalInvoicedSek: number;
  customersInScope: number;
  customers?: LeakCustomerRow[];
  byRep?: LeakGroupTotal[];
  byProductGroup?: LeakGroupTotal[];
  /** Per invoice month (label YYYY-MM), oldest first. */
  byMonth?: LeakGroupTotal[];
}

/** PriceLeakAnalysis.FilterOptions */
export interface LeakFilterOptions {
  reps?: string[];
  branches?: string[];
  segments?: string[];
  productGroups?: string[];
  firstDate?: string;
  lastDate?: string;
  customerCount: number;
  productCount: number;
  campaignCount: number;
  invoiceLineCount: number;
  unmatchedLineCount: number;
}

/** PricingInvoiceLine as returned by PriceLeakAnalysis.flaggedLines. */
export interface PricingInvoiceLine {
  id: string;
  invoiceDate: string;
  product: { id: string };
  campaign?: { id: string };
  productGroup?: string;
  quantity: number;
  listPrice: number;
  agreedDiscount: number;
  extraDiscount: number;
  expectedPrice: number;
  invoicedPrice: number;
  gapPct: number;
  leakSek: number;
}

/** PricingBranch: map location of a branch (id = branch name). */
export interface PricingBranch {
  id: string;
  latitude: number;
  longitude: number;
  region?: string;
}

/** PriceLeakData.FileKind values. */
export type LeakFileKind = 'customers' | 'products' | 'campaigns' | 'invoice_lines';

/** PriceLeakData.ImportResult */
export interface LeakImportResult {
  kind: LeakFileKind;
  rowsRead: number;
  rowsLoaded: number;
  rowsRejected: number;
  errors?: string[];
  linesRecomputed: number;
  linesUnmatched: number;
}
