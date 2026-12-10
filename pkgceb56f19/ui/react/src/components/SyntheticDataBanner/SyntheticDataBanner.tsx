import { FlaskConical } from 'lucide-react';

/** Always-visible label that the data in the app is synthetic. */
export default function SyntheticDataBanner() {
  return (
    <div
      role="note"
      className="flex items-center justify-center gap-2 border-b border-[var(--c3-style-basic-border-border)] bg-[var(--c3-style-basic-bg-warning)] px-4 py-1.5 text-c3-bold-label-l2 text-[var(--c3-style-basic-fg-warning)]"
    >
      <FlaskConical className="size-4" aria-hidden />
      Synthetic demo data - not based on any real company
    </div>
  );
}
