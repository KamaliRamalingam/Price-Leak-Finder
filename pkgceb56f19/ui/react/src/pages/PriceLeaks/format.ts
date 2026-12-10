// Numbers use a space as thousands separator and a point as decimal mark, e.g. "319 590 SEK", "1 762.17 SEK",
// "7.4%". A non-breaking space keeps a value on one line.
const NBSP = '\u00a0';
const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const twoDecimals = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const spaced = (formatted: string): string => formatted.replace(/,/g, NBSP);

/** Totals, e.g. "319 590 SEK". */
export const formatSek = (value: number | null | undefined): string => `${spaced(whole.format(value ?? 0))}${NBSP}SEK`;

/** Unit prices, e.g. "1 762.17 SEK". */
export const formatPrice = (value: number | null | undefined): string =>
  value == null ? '–' : `${spaced(twoDecimals.format(value))}${NBSP}SEK`;

/** Unit prices without the currency, for tables whose header says "(SEK)", e.g. "1 762.17". */
export const formatAmount = (value: number | null | undefined): string =>
  value == null ? '–' : spaced(twoDecimals.format(value));

/** Fractions as percent, e.g. 0.0742 -> "7.4%". */
export const formatPct = (fraction: number | null | undefined, digits = 1): string =>
  fraction == null ? '–' : `${(fraction * 100).toFixed(digits)}%`;

/** Counts, e.g. "5 200". */
export const formatCount = (value: number | null | undefined): string => spaced(whole.format(value ?? 0));

/** "2026-03-15T00:00:00Z" -> "2026-03-15". */
export const formatDay = (iso: string | null | undefined): string => (iso ? iso.slice(0, 10) : '');
