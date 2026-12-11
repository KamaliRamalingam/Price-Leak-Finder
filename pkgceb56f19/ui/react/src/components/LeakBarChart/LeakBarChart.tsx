import { useMemo } from 'react';
import type { EChartsOption } from 'echarts';

import EChart, { escapeHtml, tooltipStyle, usePlfColors } from '@/components/EChart/EChart';
import { LeakGroupTotal } from '@/Interfaces';
import { formatCount, formatPct, formatSek } from '@/pages/PriceLeaks/format';

interface LeakBarChartProps {
  data: LeakGroupTotal[];
  /** Total SEK lost across all groups, for the "share of total" in the tooltip. */
  total: number;
  /** Called with the bar label when a bar is clicked. */
  onBarClick?: (label: string) => void;
  /** Label of the selected bar; the other bars are dimmed. */
  activeLabel?: string;
  className?: string;
  ariaLabel: string;
}

/** Horizontal bar chart of SEK lost per label, largest at the top; top bars in a primary gradient. */
export default function LeakBarChart({ data, total, onBarClick, activeLabel, className, ariaLabel }: LeakBarChartProps) {
  const c = usePlfColors();

  const option = useMemo<EChartsOption>(() => {
    const rows = [...data].sort((a, b) => b.leakSek - a.leakSek).reverse(); // eCharts draws the first at the bottom
    const topIndex = rows.length - 1;
    return {
      animationDuration: 500,
      animationEasing: 'cubicOut',
      textStyle: { fontFamily: c.font, fontSize: 12 },
      grid: { left: 0, right: 132, top: 0, bottom: 0, containLabel: true },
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
        axisLabel: { color: c.text, fontSize: 12, margin: 8, width: 176, overflow: 'break' },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: [
        {
          type: 'bar',
          data: rows.map((r, i) => ({
            value: r.leakSek,
            itemStyle: { color: i === topIndex ? c.primaryDark : c.primary, opacity: activeLabel && r.label !== activeLabel ? 0.45 : 1 },
          })),
          itemStyle: { borderRadius: [0, 6, 6, 0] },
          barMaxWidth: 16,
          cursor: onBarClick ? 'pointer' : 'default',
          showBackground: true,
          backgroundStyle: { color: c.border, opacity: 0.25, borderRadius: [0, 6, 6, 0] },
          label: {
            show: true,
            position: 'right',
            distance: 8,
            color: c.text,
            fontSize: 12,
            formatter: (p: { value?: unknown; dataIndex?: number }) => { const r = rows[p.dataIndex ?? -1]; const share = r && total > 0 ? Math.round((r.leakSek / total) * 100) + '%' : '-'; return formatSek(Number(p.value)) + ' · ' + share; },
          },
        },
      ],
    };
  }, [data, c, total, activeLabel]);

  return <EChart option={option} ariaLabel={ariaLabel} className={className ?? 'h-60'} onClick={onBarClick ? (p) => { const r = [...data].sort((a, b) => a.leakSek - b.leakSek)[p.dataIndex ?? -1]; if (r) onBarClick(r.label); } : undefined} />;
}
