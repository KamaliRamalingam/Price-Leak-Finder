/**
 * Unit tests for the standalone local engine. The small fixtures are
 * hand-computed; the sample-data test cross-checks the full synthetic set
 * (45 customers, 126 products, 6 campaigns, 5,200 lines) against totals
 * computed independently from the CSVs.
 */

import * as fs from 'fs';
import * as path from 'path';
import { analyze, emptyStore, filterOptions, flaggedLines, importCsv, parseCsv, setStatus } from './engine';

const CUSTOMERS = [
  'customer_id,segment,branch,rep,agreed_discount',
  'C1,Plumbing Contractor,Linköping,Emma Forsberg,0.20',
  'C2,General Builder,Göteborg,Lars Dahl,10', // percent form = 10%
  'C3,HVAC Contractor,Malmö,Sara Nyberg,0.15',
].join('\n');

const PRODUCTS = [
  'product_id,product_group,list_price',
  'P1,Pipes & Fittings,1000',
  'P2,Valves,500',
].join('\n');

const CAMPAIGNS = [
  'product_group,start_date,end_date,extra_discount',
  'Pipes & Fittings,2026-03-01,2026-03-31,0.05',
  'Pipes & Fittings,2026-03-15,2026-04-15,0.08', // overlaps; largest applies
].join('\n');

const LINES = [
  'line_id,date,customer_id,product_id,quantity,invoiced_price',
  // C1/P1 outside campaign: expected 1000*0.8=800, invoiced 700 -> gap 12.5%, leak 100*2=200
  'L1,2026-02-10,C1,P1,2,700',
  // C1/P1 in both campaigns: extra 8% -> expected 720, invoiced 720 -> no gap
  'L2,2026-03-20,C1,P1,1,720',
  // C2/P2: expected 500*0.9=450, invoiced 445 -> gap 1.11% (below 2% threshold)
  'L3,2026-02-11,C2,P2,4,445',
  // C2/P2: expected 450, invoiced 400 -> gap 11.11%, leak 50*3=150
  'L4,2026-05-01,C2,P2,3,400',
  // Unknown customer -> unmatched
  'L5,2026-05-02,C9,P1,1,100',
].join('\n');

function loadedStore() {
  const store = emptyStore();
  importCsv(store, 'customers', CUSTOMERS, false);
  importCsv(store, 'products', PRODUCTS, false);
  importCsv(store, 'campaigns', CAMPAIGNS, false);
  importCsv(store, 'invoice_lines', LINES, false);
  return store;
}

describe('parseCsv', () => {
  it('handles semicolon delimiter with decimal commas and quoted fields', () => {
    const { rows, decimalComma } = parseCsv('a;b\n"x;y";1,5\n');
    expect(decimalComma).toBe(true);
    expect(rows).toEqual([
      ['a', 'b'],
      ['x;y', '1,5'],
    ]);
  });

  it('strips a UTF-8 BOM and handles CRLF', () => {
    const { rows } = parseCsv('﻿a,b\r\n1,2\r\n');
    expect(rows).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });
});

describe('importCsv', () => {
  it('loads rows, reads percent discounts and reports counts', () => {
    const store = emptyStore();
    const result = importCsv(store, 'customers', CUSTOMERS, false);
    expect(result.rowsRead).toBe(3);
    expect(result.rowsLoaded).toBe(3);
    expect(result.rowsRejected).toBe(0);
    expect(store.customers.get('C2')?.agreedDiscount).toBe(0.1);
  });

  it('rejects invalid rows with line errors and keeps valid ones', () => {
    const store = emptyStore();
    const csv = ['customer_id,segment,branch,rep,agreed_discount', 'C1,S,B,R,0.2', 'C2,S,B,R,150'].join('\n');
    const result = importCsv(store, 'customers', csv, false);
    expect(result.rowsLoaded).toBe(1);
    expect(result.rowsRejected).toBe(1);
    expect(result.errors?.[0]).toContain('Line 3');
  });

  it('throws on missing columns and on zero valid rows, leaving data unchanged', () => {
    const store = loadedStore();
    expect(() => importCsv(store, 'customers', 'customer_id,segment\nC1,S', false)).toThrow(/Missing column/);
    expect(() =>
      importCsv(store, 'customers', 'customer_id,segment,branch,rep,agreed_discount\nC1,S,B,R,abc', false)
    ).toThrow(/No valid rows/);
    expect(store.customers.size).toBe(3);
  });

  it('append upserts by id instead of replacing', () => {
    const store = loadedStore();
    importCsv(store, 'customers', 'customer_id,segment,branch,rep,agreed_discount\nC1,New Segment,Uppsala,Emma Forsberg,0.25', true);
    expect(store.customers.size).toBe(3);
    expect(store.customers.get('C1')?.agreedDiscount).toBe(0.25);
  });
});

describe('recompute + analyze', () => {
  it('flags lines above the threshold and ranks customers by SEK lost', () => {
    const store = loadedStore();
    const result = analyze(store, { threshold: 0.02 });
    expect(result.flaggedLineCount).toBe(2);
    expect(result.affectedCustomerCount).toBe(2);
    expect(result.totalLeakSek).toBe(350);
    expect(result.customers?.map((c) => c.customerId)).toEqual(['C1', 'C2']);
    expect(result.customers?.[0].totalLeakSek).toBe(200);
    expect(result.customers?.[0].avgGapPct).toBeCloseTo(0.125, 10);
  });

  it('computes invoiced value over all checked lines in scope, flagged or not', () => {
    const store = loadedStore();
    const result = analyze(store, { threshold: 0.02 });
    // L1 1400 + L2 720 + L3 1780 + L4 1200 = 5100 (L5 unmatched, excluded)
    expect(result.totalInvoicedSek).toBe(5100);
    expect(result.linesInScope).toBe(4);
    expect(result.customersInScope).toBe(2);
  });

  it('applies the largest overlapping campaign discount', () => {
    const store = loadedStore();
    const lines = flaggedLines(store, 'C1', { threshold: 0 });
    const l2 = lines.find((l) => l.id === 'L2');
    expect(l2?.extraDiscount).toBe(0.08);
    expect(l2?.expectedPrice).toBeCloseTo(720, 10);
    expect(l2?.gapPct).toBeCloseTo(0, 10);
  });

  it('counts unmatched lines and excludes them from scope', () => {
    const store = loadedStore();
    const options = filterOptions(store);
    expect(options.invoiceLineCount).toBe(5);
    expect(options.unmatchedLineCount).toBe(1);
    expect(options.branches).toEqual(['Göteborg', 'Linköping', 'Malmö']);
  });

  it('respects date filters with an inclusive end day', () => {
    const store = loadedStore();
    const result = analyze(store, {
      threshold: 0.02,
      startDate: '2026-02-01T00:00:00Z',
      endDate: '2026-02-28T00:00:00Z',
    });
    expect(result.flaggedLineCount).toBe(1);
    expect(result.totalLeakSek).toBe(200);
  });

  it('tracks review status in analysis', () => {
    const store = loadedStore();
    setStatus(store, 'C1', 'recovered');
    setStatus(store, 'C2', 'bogus'); // invalid -> new
    const result = analyze(store, { threshold: 0.02 });
    expect(result.customers?.find((c) => c.customerId === 'C1')?.status).toBe('recovered');
    expect(result.customers?.find((c) => c.customerId === 'C1')?.reviewed).toBe(true);
    expect(result.customers?.find((c) => c.customerId === 'C2')?.status).toBe('new');
    expect(result.reviewedCustomerCount).toBe(1);
  });
});

describe('sample data', () => {
  it('matches independently computed totals at the 2% threshold', () => {
    const store = emptyStore();
    const dir = path.join(__dirname, '../../public/sample-data');
    (['customers', 'products', 'campaigns', 'invoice_lines'] as const).forEach((kind) => {
      importCsv(store, kind, fs.readFileSync(path.join(dir, `${kind}.csv`), 'utf-8'), false);
    });
    const options = filterOptions(store);
    expect(options.customerCount).toBe(45);
    expect(options.productCount).toBe(126);
    expect(options.campaignCount).toBe(6);
    expect(options.invoiceLineCount).toBe(5200);
    expect(options.unmatchedLineCount).toBe(0);

    const result = analyze(store, { threshold: 0.02 });
    expect(result.flaggedLineCount).toBe(374);
    expect(result.affectedCustomerCount).toBe(38);
    expect(result.totalLeakSek).toBeCloseTo(319589.76, 0);
    expect(result.totalInvoicedSek).toBeCloseTo(63890365.42, 0);
    expect(result.customers?.[0].customerId).toBe('C1017');
    expect(result.customers?.[0].totalLeakSek).toBeCloseTo(55163.39, 0);
    expect(result.byMonth?.[0].label).toBe('2026-01');
    expect(result.byMonth?.[result.byMonth.length - 1].label).toBe('2026-10');
  });
});
