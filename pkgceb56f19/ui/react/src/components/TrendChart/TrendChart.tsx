import { useMemo } from 'react';
import type { EChartsOption } from 'echarts';

import EChart, { tooltipStyle, usePlfColors } from '@/components/EChart/EChart';
import { LeakGroupTotal } from '@/Interfaces';
import { formatCount, formatSek } from '@/pages/PriceLeaks/format';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-07" -> "Jul". */
export const monthShort = (label: string): string => MONTHS[Number(label.slice(5, 7)) - 1] ?? label;
/** "2026-07" -> "Jul 2026". */
export const monthLong = (label: string): string => `${monthShort(label)} ${label.slice(0, 4)}`;

interface TrendChartProps {
  data: LeakGroupTotal[];
  ariaLabel: string;
  /** White line on the hero gradient instead of the normal card colours. */
  onDark?: boolean;
  className?: string;
}

/** Smooth area chart of SEK lost per month; the peak month is marked. */
export default function TrendChart({ data, ariaLabel, onDark, className = 'h-40' }: TrendChartProps) {
  const c = usePlfColors();

  const option = useMemo<EChartsOption>(() => {
    const line = onDark ? '#ffffff' : c.primary;
    const axis = onDark ? 'rgba(255,255,255,0.75)' : c.muted;
    const grid = onDark ? 'rgba(255,255,255,0.18)' : c.border;
    const peak = data.reduce((best, d, i) => (d.leakSek > (data[best]?.leakSek ?? -1) ? i : best), 0);
    return {
      animationDuration: 600,
      textStyle: { fontFamily: c.font, fontSize: 12 },
      grid: { left: 8, right: 8, top: 24, bottom: 0, containLabel: true },
      tooltip: {
        trigger: 'axis',
        ...tooltipStyle(c),
        formatter: (params: unknown) => {
          const p = (Array.isArray(params) ? params[0] : params) as { dataIndex: number };
          const d = data[p.dataIndex];
          return `<div style="font-weight:600;margin-bottom:4px">${monthLong(d.label)}</div><div>${formatSek(
            d.leakSek
          )} possible leak</div><div style="color:${c.muted}">${formatCount(d.flaggedLines)} lines need review</div>`;
        },
      },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: data.map((d) => monthShort(d.label)),
        axisLabel: { color: axis, fontSize: 11 },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'value',
        splitNumber: 3,
        axisLabel: {
          color: axis,
          fontSize: 11,
          formatter: (v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : `${v}`),
        },
        splitLine: { lineStyle: { color: grid, type: 'dashed' } },
      },
      series: [
        {
          type: 'line',
          smooth: 0.35,
          symbol: 'circle',
          symbolSize: 6,
          showSymbol: false,
          data: data.map((d) => d.leakSek),
          lineStyle: { color: line, width: 2.5 },
          itemStyle: { color: line, borderColor: onDark ? c.primary : c.card, borderWidth: 2 },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: onDark ? 'rgba(255,255,255,0.35)' : `${c.primary}55` },
                { offset: 1, color: onDark ? 'rgba(255,255,255,0)' : `${c.primary}00` },
              ],
            },
          },
          markPoint:
            data.length > 0
              ? {
                  symbol: 'circle',
                  symbolSize: 10,
                  itemStyle: {
                    color: onDark ? '#ffffff' : c.primary,
                    borderColor: onDark ? c.primary : c.card,
                    borderWidth: 2,
                  },
                  label: {
                    show: true,
                    position: 'top',
                    distance: 6,
                    color: onDark ? '#ffffff' : c.text,
                    fontSize: 11,
                    fontWeight: 600,
                    formatter: () => `Peak ${formatSek(data[peak].leakSek)}`,
                  },
                  data: [{ name: 'peak', coord: [peak, data[peak].leakSek] }],
                }
              : undefined,
        },
      ],
    };
  }, [data, c, onDark]);

  return <EChart option={option} ariaLabel={ariaLabel} className={className} />;
}
