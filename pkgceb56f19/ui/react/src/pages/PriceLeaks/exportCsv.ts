import { LeakCustomerRow } from '@/Interfaces';

const cell = (value: string | number | boolean | undefined | null): string => {
  const text = value == null ? '' : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** Downloads the given customer rows (in their current order) as a CSV file. */
export function downloadCustomersCsv(rows: { rank: number; row: LeakCustomerRow }[], thresholdPct: number): void {
  const header = [
    'rank',
    'customer_id',
    'segment',
    'branch',
    'rep',
    'lines_to_review',
    'sek_lost',
    'average_gap_pct',
    'reviewed',
  ];
  const lines = rows.map(({ rank, row }) =>
    [
      rank,
      row.customerId,
      row.segment,
      row.branch,
      row.rep,
      row.flaggedLines,
      row.totalLeakSek.toFixed(2),
      (row.avgGapPct * 100).toFixed(2),
      row.reviewed ? 'yes' : 'no',
    ]
      .map(cell)
      .join(',')
  );
  const csv = [header.join(','), ...lines].join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `possible-leaks-by-customer_threshold-${thresholdPct.toFixed(1)}pct.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
