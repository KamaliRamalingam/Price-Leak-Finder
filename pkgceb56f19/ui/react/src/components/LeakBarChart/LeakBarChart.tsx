import { useMemo } from 'react';
import type { EChartsOption } from 'echarts';

import EChart, { escapeHtml, tooltipStyle, usePlfColors } from '@/components/EChart/EChart';
import { LeakGroupTotal } from '@/Interfaces';
import { formatCount, formatPct, formatSek } from '@/pages/PriceLeaks/format';

interface LeakBarChartProps {
  data: LeakGroupTotal[];
  /** Total SEK lost across all groups, for the "share of total" in the tooltip. */
  total: number;
  /** How many of the largest bars use the primary colour; the rest use the light tint. */
  highlightTop?: number;
  ariaLabel: string;
}

/** Horizontal bar chart of SEK lost per label, largest at the top; top bars in a primary gradient. */
export default function LeakBarChart({ data, total, highlightTop = 3, ariaLabel }: LeakBarChartProps) {
  const c = usePlfColors();

  const option = useMemo<EChartsOption>(() => {
    const rows = [...data].sort((a, b) => b.leakSek - a.leakSek).reverse(); // eCharts draws the first at the bottom
    const highlightFrom = rows.length - highlightTop;
    const strong = {
      type: 'linear' as const,
      x: 0,
      y: 0,
      x2: 1,
      y2: 0,
      colorStops: [
        { offset: 0, color: c.series[2] },
        { offset: 1, color: c.primary },
      ],
    };
    return {
      animationDuration: 500,
      animationEasing: 'cubicOut',
      textStyle: { fontFamily: c.font, fontSize: 12 },
      grid: { left: 0, right: 88, top: 0, bottom: 0, containLabel: true },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow', shadowStyle: { color: c.border, opacity: 0.35 } },
        ...tooltipStyle(c),
        formatter: (params: unknown) => {
          const p = (Array.isArray(params) ? params[0] : params) as { dataIndex: number };
          const row = rows[p.dataIndex];
          const share = total > 0 ? formatPct(row.leakSek / total) : '–';
          return (
            `<div style="font-weight:600;margin-bottom:4px">${escapeHtml(row.label)}</div>` +
            `<div>${formatSek(row.leakSek)} possible leak</div>` +
            `<div style="color:${c.muted}">${share} of total · ${formatCount(row.flaggedLines)} lines need review</div>`
          );
        },
      },
      xAxis: {
        type: 'value',
        splitNumber: 3,
        axisLabel: { show: false },
        splitLine: { lineStyle: { color: c.border, type: 'dashed', opacity: 0.7 } },
      },
      yAxis: {
        type: 'category',
        data: rows.map((r) => r.label),
        axisLabel: { color: c.muted, fontSize: 12, margin: 8, width: 96, overflow: 'truncate' },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: [
        {
          type: 'bar',
          data: rows.map((r, i) => ({
            value: r.leakSek,
            itemStyle: { color: i >= highlightFrom ? strong : c.tint },
          })),
          itemStyle: { borderRadius: [0, 6, 6, 0] },
          barMaxWidth: 16,
          showBackground: true,
          backgroundStyle: { color: c.border, opacity: 0.25, borderRadius: [0, 6, 6, 0] },
          label: {
            show: true,
            position: 'right',
            distance: 8,
            color: c.text,
            fontSize: 12,
            formatter: (p: { value?: unknown }) => formatSek(Number(p.value)),
          },
        },
      ],
    };
  }, [data, c, highlightTop, total]);

  return <EChart option={option} ariaLabel={ariaLabel} className="h-60" />;
}
