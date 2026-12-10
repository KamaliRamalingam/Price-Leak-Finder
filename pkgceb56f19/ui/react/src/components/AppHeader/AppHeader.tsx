import { NavLink } from 'react-router-dom';
import { Moon, SearchCheck, SlidersHorizontal, Sun } from 'lucide-react';

import { navigationConfig } from '@/config/navigation';
import { useTopBarInfo } from '@/contexts/TopBarContext';
import { useTheme } from '@/hooks/useTheme';
import { cn } from '@/lib/utils';

/**
 * App header used on every page: large "B2B Price-Leak Finder" title with a short description, the page status
 * (data date, active threshold) and the theme toggle on the right, and the page tabs underneath.
 */
export default function AppHeader() {
  const info = useTopBarInfo();
  const { currentTheme, toggleTheme } = useTheme();
  const ThemeIcon = currentTheme === 'dark' ? Sun : Moon;

  return (
    <header className="plf-root border-b border-[var(--plf-border)] bg-[var(--plf-bg)]">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 pt-6 md:px-8 xl:flex-nowrap">
        {/* Brand + title */}
        <div className="flex min-w-0 items-center gap-4">
          <span
            className="plf-hero inline-flex size-14 shrink-0 items-center justify-center rounded-[14px] shadow-[0_6px_16px_rgb(31_81_50/0.25)]"
            aria-hidden
          >
            <SearchCheck className="size-7" />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-[26px] font-bold leading-9 tracking-[-0.01em] text-[var(--plf-title)] md:text-[32px] md:leading-10">
              <span className="text-[var(--plf-brand-accent)]">B2B</span> Price-Leak Finder
              <span className="hidden text-[22px] font-normal leading-8 xl:inline">
                {' '}
                · <span className="font-semibold">Review:</span> which customers pay below their agreed terms?
              </span>
            </p>
            <p className="plf-caption text-[13px] leading-5">
              Wholesale pricing control for contractor discounts
              {info?.dataAsOf ? ` · Data up to ${info.dataAsOf}` : ''}
            </p>
          </div>
        </div>

        {/* Status + theme */}
        <div className="flex shrink-0 items-center gap-4">
          {info?.thresholdPct != null && (
            <span className="plf-pill h-7 px-3 text-[13px]" aria-live="polite">
              <SlidersHorizontal className="size-3.5" aria-hidden />
              Threshold: {info.thresholdPct.toFixed(1)}%
            </span>
          )}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={currentTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={currentTheme === 'dark' ? 'Light mode' : 'Dark mode'}
            className="plf-focus inline-flex size-9 items-center justify-center rounded-[var(--plf-radius-sm)] border border-[var(--plf-border)] text-[var(--plf-text-muted)] hover:bg-[var(--plf-row-hover)] hover:text-[var(--plf-text)]"
          >
            <ThemeIcon className="size-4" aria-hidden />
          </button>
        </div>
      </div>

      {/* Page tabs */}
      <nav aria-label="Main" className="mx-auto mt-4 flex max-w-[1440px] gap-2 overflow-x-auto px-4 md:px-8">
        {navigationConfig.map((item) => (
          <NavLink
            key={item.id}
            to={item.path}
            end={item.path === '/'}
            title={item.tooltip}
            className={({ isActive }) =>
              cn(
                'plf-focus relative inline-flex h-12 shrink-0 items-center gap-2 rounded-t-[var(--plf-radius-sm)] px-4 text-[13px] font-semibold uppercase tracking-[0.06em] transition-colors',
                'after:absolute after:inset-x-2 after:bottom-0 after:h-[3px] after:rounded-full after:content-[""]',
                isActive
                  ? 'text-[var(--plf-primary)] after:bg-[var(--plf-primary)]'
                  : 'text-[var(--plf-text-muted)] after:bg-transparent hover:bg-[var(--plf-row-hover)] hover:text-[var(--plf-text)]'
              )
            }
          >
            <item.icon className="size-4" aria-hidden />
            {item.label}
          </NavLink>
        ))}
      </nav>
    </header>
  );
}
