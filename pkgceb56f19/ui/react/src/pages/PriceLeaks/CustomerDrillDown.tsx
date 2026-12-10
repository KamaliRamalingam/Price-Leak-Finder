import { useEffect, useState } from 'react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { X } from 'lucide-react';

import { Alert, AlertAppearanceIcon, AlertContent, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { LeakCriteria, LeakCustomerRow, PricingInvoiceLine } from '@/Interfaces';
import { cn } from '@/lib/utils';
import { fetchFlaggedLines } from './api';
import { formatAmount, formatCount, formatDay, formatPct, formatSek } from './format';
import GapBadge from './GapBadge';

interface CustomerDrillDownProps {
  customer: LeakCustomerRow | null;
  criteria: LeakCriteria;
  onClose: () => void;
  onReviewedChange: (customerId: string, reviewed: boolean) => void;
}

const TH = 'plf-th px-2 py-2 align-bottom first:pl-6 last:pr-6 [&:last-child]:whitespace-nowrap';
const TD = 'h-12 border-t border-[var(--plf-border)] px-2 align-middle first:pl-6 last:pr-6';

/** 480px right-side drawer with one customer's invoice lines that need review. */
export default function CustomerDrillDown({ customer, criteria, onClose, onReviewedChange }: CustomerDrillDownProps) {
  const { reportError } = useErrorBoundary();
  const [lines, setLines] = useState<PricingInvoiceLine[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const customerId = customer?.customerId;
  useEffect(() => {
    if (!customerId) return undefined;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchFlaggedLines(customerId, criteria)
      .then((res) => {
        if (!cancelled) setLines(res);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        reportError(err);
        setError(err instanceof Error ? err.message : String(err));
        setLines([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [customerId, criteria, reportError]);

  return (
    <DialogPrimitive.Root open={customer != null} onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[var(--plf-scrim)] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          // Focus the panel itself on open (not the close button) so no focus ring flashes on mouse open.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement | null)?.focus();
          }}
          tabIndex={-1}
          className="plf-root fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-[var(--plf-border)] bg-[var(--plf-card)] shadow-[var(--plf-shadow-drawer)] outline-none data-[state=open]:animate-in data-[state=open]:slide-in-from-right data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right sm:w-[520px]"
        >
          {customer && (
            <>
              {/* Header */}
              <div className="flex flex-col gap-4 border-b border-[var(--plf-border)] px-6 py-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="plf-label">Customer</span>
                    <DialogPrimitive.Title className="plf-title">{customer.customerId}</DialogPrimitive.Title>
                    <p className="plf-caption">
                      {customer.segment ?? '–'} · {customer.branch ?? '–'} · Rep: {customer.rep ?? '–'}
                    </p>
                  </div>
                  <DialogPrimitive.Close asChild>
                    <button
                      type="button"
                      aria-label="Close"
                      className="plf-focus inline-flex size-8 items-center justify-center rounded-[var(--plf-radius-sm)] text-[var(--plf-text-muted)] hover:bg-[var(--plf-row-hover)] hover:text-[var(--plf-text)]"
                    >
                      <X className="size-4" aria-hidden />
                    </button>
                  </DialogPrimitive.Close>
                </div>
                <dl className="grid grid-cols-3 gap-4">
                  <div className="flex flex-col gap-1">
                    <dt className="plf-label">Total SEK lost</dt>
                    <dd className="text-[20px] font-semibold leading-7 text-[var(--plf-primary)]">
                      {formatSek(customer.totalLeakSek)}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-1">
                    <dt className="plf-label">Lines to review</dt>
                    <dd className="text-[20px] font-semibold leading-7">{formatCount(customer.flaggedLines)}</dd>
                  </div>
                  <div className="flex flex-col gap-1">
                    <dt className="plf-label">Average gap</dt>
                    <dd className="flex h-7 items-center">
                      <GapBadge gap={customer.avgGapPct} />
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Body */}
              <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                <p className="plf-caption px-6 pt-4">
                  Expected price = list price × (1 − agreed discount {formatPct(customer.agreedDiscount, 0)} − campaign
                  discount). Prices in SEK. Some lower prices may be approved, so check before taking action.
                </p>
                {error ? (
                  <div className="p-6">
                    <Alert variant="soft" appearance="destructive">
                      <AlertAppearanceIcon appearance="destructive" />
                      <AlertContent>
                        <AlertTitle>Could not load the invoice lines</AlertTitle>
                        <AlertDescription>{error}</AlertDescription>
                      </AlertContent>
                    </Alert>
                  </div>
                ) : (
                  <table className="plf-body mt-4 w-full border-collapse">
                    <caption className="sr-only">Invoice lines that need review for {customer.customerId}</caption>
                    <thead className="sticky top-0 z-10 bg-[var(--plf-card)] shadow-[inset_0_-1px_0_var(--plf-border)]">
                      <tr>
                        <th scope="col" className={cn(TH, 'text-left')}>
                          Date
                        </th>
                        <th scope="col" className={cn(TH, 'text-left')}>
                          Product
                        </th>
                        <th scope="col" className={cn(TH, 'text-right')}>
                          Quantity
                        </th>
                        <th scope="col" className={cn(TH, 'text-right')}>
                          Expected price
                        </th>
                        <th scope="col" className={cn(TH, 'text-right')}>
                          Invoiced price
                        </th>
                        <th scope="col" className={cn(TH, 'text-right')}>
                          Gap %
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {loading &&
                        Array.from({ length: 8 }, (_, i) => (
                          <tr key={`sk-${i}`} aria-hidden>
                            {Array.from({ length: 6 }, (__, j) => (
                              <td key={j} className={TD}>
                                <div className="plf-skeleton h-4 w-full" />
                              </td>
                            ))}
                          </tr>
                        ))}
                      {!loading &&
                        lines.map((l) => (
                          <tr key={l.id} className="hover:bg-[var(--plf-row-hover)]">
                            <td className={cn(TD, 'whitespace-nowrap')}>{formatDay(l.invoiceDate)}</td>
                            <td className={TD}>
                              <span className="block whitespace-nowrap">{l.product?.id}</span>
                              <span className="plf-caption block">{l.productGroup}</span>
                            </td>
                            <td className={cn(TD, 'text-right')}>{formatCount(l.quantity)}</td>
                            <td className={cn(TD, 'whitespace-nowrap text-right')}>{formatAmount(l.expectedPrice)}</td>
                            <td className={cn(TD, 'whitespace-nowrap text-right')}>{formatAmount(l.invoicedPrice)}</td>
                            <td
                              className={cn(TD, 'whitespace-nowrap text-right font-semibold text-[var(--plf-danger)]')}
                            >
                              {formatPct(l.gapPct)}
                            </td>
                          </tr>
                        ))}
                      {!loading && lines.length === 0 && (
                        <tr>
                          <td colSpan={6} className="plf-caption px-6 py-8 text-center">
                            No lines above the threshold - lower the threshold or clear filters
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between gap-4 border-t border-[var(--plf-border)] px-6 py-4">
                <Checkbox
                  size="md"
                  label="Mark as reviewed"
                  checked={customer.reviewed === true}
                  onCheckedChange={(c) => onReviewedChange(customer.customerId, c === true)}
                />
                <Button variant="outline" appearance="secondary" onClick={onClose}>
                  Close
                </Button>
              </div>
            </>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
