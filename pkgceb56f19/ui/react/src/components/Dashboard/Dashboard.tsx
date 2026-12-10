import { ReactNode } from 'react';
import { LucideIcon } from 'lucide-react';

/** Section heading in the dashboard style: a coloured label tab sitting on a full-width rule. */
export function SectionHeading({
  icon: Icon,
  title,
  hint,
  id,
}: {
  icon?: LucideIcon;
  title: string;
  hint?: string;
  id?: string;
}) {
  return (
    <div className="flex items-end gap-4">
      <h2 id={id} className="plf-section-tab shrink-0">
        {Icon && <Icon className="size-4" aria-hidden />}
        {title}
      </h2>
      <div className="flex min-w-0 flex-1 items-end gap-4 border-b-2 border-[var(--plf-tab-rule)] pb-2">
        {hint && <span className="plf-caption truncate">{hint}</span>}
      </div>
    </div>
  );
}

/** "Best ... last period" style strip at the bottom of a `p-6` card: label, dotted leader, value. */
export function CardFooter({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="plf-card-footer mt-auto">
      <span className="text-[13px] text-[var(--plf-text-muted)]">{label}</span>
      <span className="plf-card-footer__leader" aria-hidden />
      <span className="text-[18px] font-semibold leading-6 text-[var(--plf-text)]">{value}</span>
    </div>
  );
}

export interface Insight {
  icon: LucideIcon;
  text: ReactNode;
}

/** Dark "INSIGHT" panel with an arrow banner and short, plain-language findings. */
export function InsightPanel({ insights }: { insights: Insight[] }) {
  return (
    <section className="plf-insight flex flex-col gap-4 p-6" aria-labelledby="insight-title">
      <div className="flex items-center">
        <span
          className="h-8 w-6 bg-[var(--plf-insight-accent)] [clip-path:polygon(100%_0,100%_100%,0_50%)]"
          aria-hidden
        />
        <h2
          id="insight-title"
          className="flex h-8 flex-1 items-center justify-center bg-[var(--plf-insight-accent)] text-[15px] font-bold tracking-[0.12em] text-[var(--plf-insight-accent-fg)]"
        >
          INSIGHT
        </h2>
      </div>
      {insights.length === 0 ? (
        <p className="text-[13px] opacity-80">No possible leaks for these filters.</p>
      ) : (
        <ul className="relative flex flex-col gap-4 pl-2">
          <span className="absolute bottom-4 left-[23px] top-4 w-px bg-[var(--plf-border)]" aria-hidden />
          {insights.map((ins, i) => (
            <li key={i} className="relative flex items-start gap-4">
              <span className="z-10 inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-[var(--plf-border)] bg-[var(--plf-insight-bg)] text-[var(--plf-insight-accent)]">
                <ins.icon className="size-4" aria-hidden />
              </span>
              <p className="pt-1 text-[13px] leading-5">{ins.text}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
