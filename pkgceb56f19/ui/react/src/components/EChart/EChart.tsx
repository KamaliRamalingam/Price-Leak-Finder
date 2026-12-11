import { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts';
import type { EChartsOption } from 'echarts';

import { cn } from '@/lib/utils';

/** App colour tokens resolved to concrete values (eCharts draws on canvas, so it cannot read CSS variables). */
export interface PlfColors {
  primary: string;
  primaryDark: string;
  tint: string;
  text: string;
  muted: string;
  border: string;
  card: string;
  font: string;
  danger: string;
  series: string[];
  /** True when the dark theme is active. */
  dark: boolean;
}

function readColors(): PlfColors {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return {
    primary: v('--plf-primary'),
    primaryDark: v('--plf-primary-hover'),
    tint: v('--plf-primary-tint'),
    text: v('--plf-text'),
    muted: v('--plf-text-muted'),
    border: v('--plf-border'),
    card: v('--plf-card'),
    font: v('--plf-font'),
    danger: v('--plf-danger'),
    series: [1, 2, 3, 4, 5, 6].map((i) => v(`--plf-series-${i}`)),
    dark: document.documentElement.classList.contains('dark'),
  };
}

/** Current colour tokens; re-read when the light/dark theme flips. */
export function usePlfColors(): PlfColors {
  const [colors, setColors] = useState<PlfColors>(readColors);
  useEffect(() => {
    setColors(readColors());
    const observer = new MutationObserver(() => setColors(readColors()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    return () => observer.disconnect();
  }, []);
  return colors;
}

/** Shared tooltip look for every chart. */
export function tooltipStyle(c: PlfColors) {
  return {
    backgroundColor: c.card,
    borderColor: c.border,
    borderWidth: 1,
    padding: [8, 16] as [number, number],
    textStyle: { color: c.text, fontFamily: c.font, fontSize: 12 },
    extraCssText: 'border-radius:8px;box-shadow:0 4px 16px rgba(15,23,42,0.12);',
  };
}

/** Labels may come from uploaded CSVs, so escape them before using them in tooltip HTML. */
export const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch);

interface EChartProps {
  option: EChartsOption;
  ariaLabel: string;
  /** Tailwind height/width classes for the canvas box, e.g. "h-60 w-full". */
  className?: string;
  onClick?: (params: { name?: string; dataIndex?: number }) => void;
}

/** Thin eCharts wrapper: creates the chart once, resizes with its box, disposes on unmount. */
export default function EChart({ option, ariaLabel, className, onClick }: EChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const clickRef = useRef(onClick);
  clickRef.current = onClick;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;
    const chart = echarts.init(el);
    chartRef.current = chart;
    chart.on('click', (p) => clickRef.current?.(p as { name?: string; dataIndex?: number }));
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(el);
    return () => {
      observer.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    chartRef.current?.setOption(option, true);
  }, [option]);

  return <div ref={containerRef} role="img" aria-label={ariaLabel} className={cn('w-full', className)} />;
}
