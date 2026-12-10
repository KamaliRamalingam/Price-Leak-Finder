import { useMemo } from 'react';
import { CircleMarker, MapContainer, TileLayer, Tooltip } from 'react-leaflet';
import type { LatLngBoundsExpression } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin } from 'lucide-react';

import { usePlfColors } from '@/components/EChart/EChart';
import { PricingBranch } from '@/Interfaces';
import { cn } from '@/lib/utils';
import { formatCount, formatPct, formatSek } from '@/pages/PriceLeaks/format';

/** Possible leak for one branch (summed from the ranked customers). */
export interface BranchTotal {
  branch: string;
  leakSek: number;
  flaggedLines: number;
  customers: number;
}

interface BranchMapProps {
  branches: PricingBranch[];
  totals: BranchTotal[];
  total: number;
  /** Branch currently used as filter ('' = none). */
  selected: string;
  /** Click a bubble or a list row to filter by that branch; click the selected one again to clear. */
  onSelect: (branch: string) => void;
}

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

/** Map of the branches with bubbles sized by SEK lost, plus a ranked, clickable branch list. */
export default function BranchMap({ branches, totals, total, selected, onSelect }: BranchMapProps) {
  const c = usePlfColors();
  const byName = useMemo(() => new Map(branches.map((b) => [b.id, b])), [branches]);
  const ranked = useMemo(() => [...totals].sort((a, b) => b.leakSek - a.leakSek), [totals]);
  const max = ranked[0]?.leakSek ?? 0;
  const onMap = ranked.filter((t) => byName.has(t.branch));
  const missing = ranked.length - onMap.length;

  const bounds = useMemo<LatLngBoundsExpression | null>(() => {
    if (branches.length === 0) return null;
    const lats = branches.map((b) => b.latitude);
    const lons = branches.map((b) => b.longitude);
    return [
      [Math.min(...lats), Math.min(...lons)],
      [Math.max(...lats), Math.max(...lons)],
    ];
  }, [branches]);

  return (
    <div className="grid grid-cols-1 gap-6 @min-[640px]:grid-cols-[minmax(0,3fr)_minmax(220px,2fr)]">
      {/* `relative z-0` keeps Leaflet's internal z-indexes below the sticky filter bar and the drawer. */}
      <div className="relative z-0 h-[340px] overflow-hidden rounded-[var(--plf-radius-sm)] border border-[var(--plf-border)]">
        {bounds ? (
          <MapContainer
            bounds={bounds}
            boundsOptions={{ padding: [48, 48] }}
            scrollWheelZoom={false}
            className="plf-map h-full w-full"
            aria-label="Map of branches with bubbles sized by SEK lost"
          >
            <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} className="plf-map-tiles" />
            {onMap.map((t, i) => {
              const b = byName.get(t.branch) as PricingBranch;
              const isSelected = selected === t.branch;
              const radius = 10 + 26 * Math.sqrt(max > 0 ? t.leakSek / max : 0);
              return (
                <CircleMarker
                  key={`${t.branch}-${c.dark}-${isSelected}`}
                  center={[b.latitude, b.longitude]}
                  radius={radius}
                  pathOptions={{
                    color: isSelected ? c.text : c.card,
                    weight: isSelected ? 3 : 2,
                    fillColor: i === 0 ? c.primary : c.series[1],
                    fillOpacity: selected && !isSelected ? 0.3 : 0.75,
                  }}
                  eventHandlers={{ click: () => onSelect(isSelected ? '' : t.branch) }}
                >
                  <Tooltip direction="top" offset={[0, -radius]} className="plf-map-tip" opacity={1}>
                    <strong>{t.branch}</strong>
                    <br />
                    {formatSek(t.leakSek)} · {formatPct(total > 0 ? t.leakSek / total : 0, 0)} of total
                    <br />
                    {formatCount(t.customers)} customers · {formatCount(t.flaggedLines)} lines
                  </Tooltip>
                </CircleMarker>
              );
            })}
          </MapContainer>
        ) : (
          <div className="plf-skeleton h-full w-full" aria-hidden />
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-2">
        <ol className="flex flex-col gap-1">
          {ranked.map((t, i) => {
            const isSelected = selected === t.branch;
            return (
              <li key={t.branch}>
                <button
                  type="button"
                  onClick={() => onSelect(isSelected ? '' : t.branch)}
                  aria-pressed={isSelected}
                  className={cn(
                    'plf-focus flex w-full flex-col gap-1 rounded-[var(--plf-radius-sm)] px-2 py-2 text-left hover:bg-[var(--plf-row-hover)]',
                    isSelected && 'bg-[var(--plf-row-selected)]'
                  )}
                >
                  <span className="flex items-center gap-2">
                    <span
                      className={cn(
                        'inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold',
                        i === 0
                          ? 'bg-[var(--plf-primary)] text-[var(--plf-on-primary)]'
                          : 'bg-[var(--plf-primary-soft)] text-[var(--plf-primary)]'
                      )}
                    >
                      {i + 1}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-medium">{t.branch}</span>
                    {!byName.has(t.branch) && (
                      <MapPin className="size-3.5 text-[var(--plf-text-muted)]" aria-label="Not on the map" />
                    )}
                    <span className="font-semibold">{formatSek(t.leakSek)}</span>
                  </span>
                  <span className="flex items-center gap-2 pl-7">
                    <progress className="plf-bar flex-1" max={max || 1} value={t.leakSek} aria-hidden />
                    <span className="plf-caption w-24 text-right">{formatCount(t.customers)} customers</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        {missing > 0 && (
          <p className="plf-caption">
            {missing} branch{missing > 1 ? 'es have' : ' has'} no map location yet (add it to PricingBranch).
          </p>
        )}
        <p className="plf-caption mt-auto">Click a bubble or a branch to filter the whole page.</p>
      </div>
    </div>
  );
}
