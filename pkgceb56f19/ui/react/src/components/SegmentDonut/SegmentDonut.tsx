import { useMemo } from 'react';
import type { EChartsOption } from 'echarts';

import EChart, { escapeHtml, tooltipStyle, usePlfColors } from '@/components/EChart/EChart';
import { LeakGroupTotal } from '@/Interfaces';
import { formatCount, formatPct, formatSek } from '@/pages/PriceLeaks/format';

/** Static class names so Tailwind generates them (matches the chart's `color` order). */
const DOT_CLASSES = [
  'bg-[var(--plf-series-1)]',
  'bg-[var(--plf-series-2)]',
  'bg-[var(--plf-series-3)]',
  'bg-[var(--plf-series-4)]',
  'bg-[var(--plf-series-5)]',
  'bg-[var(--plf-series-6)]',
];

interface SegmentDonutProps {
  data: LeakGroupTotal[];
  total: number;
  ariaLabel: string;
}

/** Donut of SEK lost by customer segment with the total in the middle and a legend below. */
export default function SegmentDonut({ data, total, ariaLabel }: SegmentDonutProps) {
  const c = usePlfColors();
  const rows = useMemo(() => [...data].sort((a, b) => b.leakSek - a.leakSek), [data]);

  const option = useMemo<EChartsOption>(
    () => ({
      animationDuration: 600,
      textStyle: { fontFamily: c.font },
      color: c.series,
      tooltip: {
        trigger: 'item',
        ...tooltipStyle(c),
        formatter: (p: unknown) => {
          const { dataIndex } = p as { dataIndex: number };
          const r = rows[dataIndex];
          return `<div style="font-weight:600;margin-bottom:4px">${escapeHtml(r.label)}</div><div>${formatSek(
            r.leakSek
          )} (${formatPct(total > 0 ? r.leakSek / total : 0)})</div><div style="color:${c.muted}">${formatCount(
            r.flaggedLines
          )} lines need review</div>`;
        },
      },
      title: {
        text: formatSek(total),
        subtext: 'possible leak',
        left: 'center',
        top: '38%',
        textStyle: { color: c.text, fontSize: 16, fontWeight: 600, fontFamily: c.font },
        subtextStyle: { color: c.muted, fontSize: 11, fontFamily: c.font },
      },
      series: [
        {
          type: 'pie',
          radius: ['62%', '86%'],
          center: ['50%', '50%'],
          avoidLabelOverlap: true,
          padAngle: 2,
          itemStyle: { borderRadius: 6, borderColor: c.card, borderWidth: 2 },
          label: { show: false },
          emphasis: { scale: true, scaleSize: 4 },
          data: rows.map((r) => ({ name: r.label, value: r.leakSek })),
        },
      ],
    }),
    [rows, c, total]
  );

  return (
    <div className="flex flex-col gap-4">
      <EChart option={option} ariaLabel={ariaLabel} className="h-48" />
      <ul className="flex flex-col gap-2">
        {rows.map((r, i) => (
          <li key={r.label} className="flex items-center gap-2 text-[13px]">
            <span className={`plf-dot ${DOT_CLASSES[i % DOT_CLASSES.length]}`} aria-hidden />
            <span className="min-w-0 flex-1 truncate">{r.label}</span>
            <span className="font-medium">{formatSek(r.leakSek)}</span>
            <span className="plf-caption w-10 text-right">{formatPct(total > 0 ? r.leakSek / total : 0, 0)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
