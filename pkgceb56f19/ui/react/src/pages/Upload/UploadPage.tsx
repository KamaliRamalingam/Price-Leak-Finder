import { useCallback, useEffect, useState } from 'react';
import { Database, Download, FileSpreadsheet } from 'lucide-react';

import { Alert, AlertAppearanceIcon, AlertContent, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { InputFile } from '@/components/ui/input-file';
import { Spinner } from '@/components/ui/spinner';
import { useErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { LeakFileKind, LeakFilterOptions, LeakImportResult } from '@/Interfaces';
import { fetchFilterOptions, importCsv } from '@/pages/PriceLeaks/api';
import { formatCount, formatDay } from '@/pages/PriceLeaks/format';

interface FileSpec {
  kind: LeakFileKind;
  fileName: string;
  title: string;
  description: string;
  columns: string;
}

/** Upload order also used by "Load demo files". */
const FILES: FileSpec[] = [
  {
    kind: 'customers',
    fileName: 'customers.csv',
    title: 'Customers',
    description: 'Each contractor and its negotiated discount off list price.',
    columns: 'customer_id, segment, branch, rep, agreed_discount (0.20 = 20%)',
  },
  {
    kind: 'products',
    fileName: 'products.csv',
    title: 'Products',
    description: 'Catalogue products and list prices in SEK.',
    columns: 'product_id, product_group, list_price',
  },
  {
    kind: 'campaigns',
    fileName: 'campaigns.csv',
    title: 'Campaigns',
    description: 'Legitimate extra discounts per product group and period. These are not leaks.',
    columns: 'product_group, start_date, end_date, extra_discount',
  },
  {
    kind: 'invoice_lines',
    fileName: 'invoice_lines.csv',
    title: 'Invoice lines',
    description: 'What each customer was actually invoiced.',
    columns: 'line_id, date, customer_id, product_id, quantity, invoiced_price',
  },
];

type Status =
  | { state: 'idle' }
  | { state: 'busy' }
  | { state: 'done'; result: LeakImportResult }
  | { state: 'error'; message: string };

const sampleUrl = (fileName: string): string => `${import.meta.env.BASE_URL}sample-data/${fileName}`;

function ResultMessage({ status }: { status: Status }) {
  if (status.state === 'busy') {
    return (
      <span className="flex items-center gap-2 text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
        <Spinner size="sm" label="Uploading" /> Uploading and recalculating…
      </span>
    );
  }
  if (status.state === 'error') {
    return (
      <Alert variant="soft" appearance="destructive">
        <AlertAppearanceIcon appearance="destructive" />
        <AlertContent>
          <AlertTitle>Upload failed</AlertTitle>
          <AlertDescription>{status.message}</AlertDescription>
        </AlertContent>
      </Alert>
    );
  }
  if (status.state === 'done') {
    const r = status.result;
    const warn = r.rowsRejected > 0 || r.linesUnmatched > 0;
    return (
      <Alert variant="soft" appearance={warn ? 'warning' : 'success'}>
        <AlertAppearanceIcon appearance={warn ? 'warning' : 'success'} />
        <AlertContent>
          <AlertTitle>
            Loaded {formatCount(r.rowsLoaded)} of {formatCount(r.rowsRead)} rows
          </AlertTitle>
          <AlertDescription>
            {r.rowsRejected > 0 && <span className="block">{formatCount(r.rowsRejected)} rows were skipped.</span>}
            {(r.errors ?? []).slice(0, 5).map((e) => (
              <span key={e} className="block">
                {e}
              </span>
            ))}
            <span className="block">
              Expected prices recalculated for {formatCount(r.linesRecomputed)} invoice lines
              {r.linesUnmatched > 0 &&
                ` (${formatCount(r.linesUnmatched)} lines have a customer or product that is not uploaded yet)`}
              .
            </span>
          </AlertDescription>
        </AlertContent>
      </Alert>
    );
  }
  return null;
}

/** Upload the four CSV files (or the bundled synthetic demo files). */
export default function UploadPage() {
  const { reportError } = useErrorBoundary();
  const [append, setAppend] = useState(false);
  const [statuses, setStatuses] = useState<Record<LeakFileKind, Status>>({
    customers: { state: 'idle' },
    products: { state: 'idle' },
    campaigns: { state: 'idle' },
    invoice_lines: { state: 'idle' },
  });
  const [options, setOptions] = useState<LeakFilterOptions | null>(null);
  const [demoBusy, setDemoBusy] = useState(false);

  const refreshCounts = useCallback(async () => {
    try {
      setOptions(await fetchFilterOptions());
    } catch (err) {
      reportError(err);
    }
  }, [reportError]);

  useEffect(() => {
    let cancelled = false;
    fetchFilterOptions()
      .then((o) => {
        if (!cancelled) setOptions(o);
      })
      .catch((err: unknown) => {
        if (!cancelled) reportError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [reportError]);

  const setStatus = (kind: LeakFileKind, status: Status) => setStatuses((s) => ({ ...s, [kind]: status }));

  const upload = async (kind: LeakFileKind, text: string, appendRows: boolean): Promise<boolean> => {
    setStatus(kind, { state: 'busy' });
    try {
      const result = await importCsv(kind, text, appendRows);
      setStatus(kind, { state: 'done', result });
      return true;
    } catch (err) {
      reportError(err);
      setStatus(kind, { state: 'error', message: err instanceof Error ? err.message : String(err) });
      return false;
    }
  };

  const handleFile = async (kind: LeakFileKind, file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    await upload(kind, text, append);
    await refreshCounts();
  };

  const loadDemoFiles = async () => {
    setDemoBusy(true);
    try {
      for (const f of FILES) {
        const res = await fetch(sampleUrl(f.fileName));
        if (!res.ok) throw new Error(`Could not read the demo file ${f.fileName} (HTTP ${res.status})`);
        const ok = await upload(f.kind, await res.text(), false);
        if (!ok) break;
      }
    } catch (err) {
      reportError(err);
      setStatus('customers', { state: 'error', message: err instanceof Error ? err.message : String(err) });
    } finally {
      setDemoBusy(false);
      await refreshCounts();
    }
  };

  const counts: Record<LeakFileKind, number | undefined> = {
    customers: options?.customerCount,
    products: options?.productCount,
    campaigns: options?.campaignCount,
    invoice_lines: options?.invoiceLineCount,
  };

  return (
    <div className="flex flex-col gap-6 p-6 lg:p-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-c3-bold-heading-h3 text-[var(--c3-style-basic-fg-primary)]">Upload data</h1>
        <p className="max-w-[760px] text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-secondary)]">
          Upload the four CSV files in any order. After each upload the expected price of every invoice line is
          recalculated. Dates are YYYY-MM-DD; discounts can be fractions (0.20) or percentages (20). Comma- and
          semicolon-separated files both work.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Database className="size-4" aria-hidden /> Synthetic demo files
          </CardTitle>
          <CardDescription>
            Made-up data for trying the app. Download them to see the expected format, or load all four at once.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <Button variant="solid" appearance="accent" onClick={loadDemoFiles} disabled={demoBusy}>
            {demoBusy ? 'Loading demo files…' : 'Load all four demo files (replaces current data)'}
          </Button>
          {FILES.map((f) => (
            <a
              key={f.kind}
              href={sampleUrl(f.fileName)}
              download={f.fileName}
              className="flex items-center gap-1 text-c3-regular-label-l2 text-[var(--c3-style-basic-fg-accent)] hover:underline"
            >
              <Download className="size-4" aria-hidden /> {f.fileName}
            </a>
          ))}
        </CardContent>
      </Card>

      <Checkbox
        label="Add rows to the existing data instead of replacing it"
        subText="When off, uploading a file replaces all existing rows of that kind. Review marks are always kept."
        checked={append}
        onCheckedChange={(c) => setAppend(c === true)}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {FILES.map((f) => (
          <Card key={f.kind}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileSpreadsheet className="size-4" aria-hidden /> {f.title}{' '}
                <span className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
                  ({f.fileName})
                </span>
              </CardTitle>
              <CardDescription>{f.description}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <span className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
                Columns: <span className="font-mono">{f.columns}</span>
              </span>
              <span className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-primary)]">
                Currently loaded: {counts[f.kind] == null ? '…' : formatCount(counts[f.kind])} rows
                {f.kind === 'invoice_lines' && options?.firstDate
                  ? ` (${formatDay(options.firstDate)} to ${formatDay(options.lastDate)})`
                  : ''}
              </span>
              <InputFile
                accept=".csv,text/csv"
                buttonLabel="Choose CSV"
                placeholderText={`Upload ${f.fileName}`}
                disabled={statuses[f.kind].state === 'busy' || demoBusy}
                aria-label={`Upload ${f.fileName}`}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  handleFile(f.kind, file);
                }}
              />
              <ResultMessage status={statuses[f.kind]} />
            </CardContent>
          </Card>
        ))}
      </div>

      {options && options.unmatchedLineCount > 0 && (
        <Alert variant="soft" appearance="warning">
          <AlertAppearanceIcon appearance="warning" />
          <AlertContent>
            <AlertTitle>{formatCount(options.unmatchedLineCount)} invoice lines cannot be checked yet</AlertTitle>
            <AlertDescription>
              Their customer or product is missing from the uploaded files, so no expected price can be calculated.
            </AlertDescription>
          </AlertContent>
        </Alert>
      )}
    </div>
  );
}
