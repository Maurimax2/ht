import { useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { clamp01 } from '@/lib/format';
import { formatDateKey, weekdayShort } from '@/lib/date';
import type { HeatmapCell } from '@/domain/analytics';

/**
 * Charts.
 *
 * Hand-rolled SVG rather than a charting library: the app must work offline
 * with a small bundle, and every chart here is simple enough that a library
 * would add more weight than it removes.
 *
 * Shared specs applied throughout:
 *  - columns capped at 24px with a 4px rounded cap and a square baseline;
 *  - 2px lines, ≥8px end markers with a 2px surface ring;
 *  - hairline, solid, recessive gridlines;
 *  - a 2px surface gap between touching marks;
 *  - labels selective (endpoint / extreme only) and always in text tokens,
 *    never in the series colour;
 *  - a single series carries no legend — the section title names it.
 */

/* ========================================================================== *
 * Tooltip
 * ========================================================================== */

function Tooltip({ x, children, align }: { x: number; children: ReactNode; align: 'left' | 'right' | 'center' }) {
  return (
    <div
      className={cn(
        'pointer-events-none absolute -top-1 z-10 -translate-y-full whitespace-nowrap rounded-sm',
        'border border-line bg-surface px-2.5 py-1.5 text-[0.75rem] leading-tight text-ink shadow-raised',
      )}
      style={{
        left: `${x}%`,
        transform:
          align === 'left'
            ? 'translate(0, -100%)'
            : align === 'right'
              ? 'translate(-100%, -100%)'
              : 'translate(-50%, -100%)',
      }}
    >
      {children}
    </div>
  );
}

function alignFor(index: number, total: number): 'left' | 'right' | 'center' {
  if (total <= 1) return 'center';
  if (index === 0) return 'left';
  if (index === total - 1) return 'right';
  return 'center';
}

/* ========================================================================== *
 * Column chart — one series (focused minutes per week/month/day)
 * ========================================================================== */

export interface ColumnDatum {
  key: string;
  label: string;
  value: number;
  /** Optional secondary reference drawn as a hairline (e.g. the target). */
  reference?: number;
  tooltip?: ReactNode;
}

export function ColumnChart({
  data,
  height = 132,
  formatValue = (v) => String(Math.round(v)),
  emptyLabel = 'No data yet',
  className,
  highlightLast = true,
}: {
  data: ColumnDatum[];
  height?: number;
  formatValue?: (value: number) => string;
  emptyLabel?: string;
  className?: string;
  highlightLast?: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => Math.max(d.value, d.reference ?? 0)));

  if (!data.length || data.every((d) => d.value === 0)) {
    return (
      <div
        className={cn('flex items-center justify-center rounded-md bg-surface-2 text-[0.82rem] text-ink-3', className)}
        style={{ height }}
      >
        {emptyLabel}
      </div>
    );
  }

  const peakIndex = data.reduce((best, d, i) => (d.value > data[best].value ? i : best), 0);

  return (
    <div className={cn('relative', className)}>
      {hover !== null ? (
        <div className="absolute inset-x-0 top-0" style={{ height }}>
          <Tooltip x={((hover + 0.5) / data.length) * 100} align={alignFor(hover, data.length)}>
            {data[hover].tooltip ?? (
              <>
                <span className="font-medium">{data[hover].label}</span>
                <span className="tnum ml-2 text-ink-2">{formatValue(data[hover].value)}</span>
              </>
            )}
          </Tooltip>
        </div>
      ) : null}

      <div className="flex items-end gap-[2px]" style={{ height }}>
        {data.map((d, i) => {
          const ratio = clamp01(d.value / max);
          const isPeak = i === peakIndex && d.value > 0;
          const isLast = highlightLast && i === data.length - 1;
          return (
            <button
              key={d.key}
              type="button"
              className="group relative flex h-full flex-1 cursor-default flex-col justify-end"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              aria-label={`${d.label}: ${formatValue(d.value)}`}
            >
              {d.reference !== undefined && d.reference > 0 ? (
                <span
                  className="pointer-events-none absolute inset-x-0 border-t border-dashed border-line-strong"
                  style={{ bottom: `${clamp01(d.reference / max) * 100}%` }}
                  aria-hidden="true"
                />
              ) : null}
              <span
                className={cn(
                  'mx-auto w-full max-w-[24px] rounded-t-[4px] transition-[height,background-color] duration-300 ease-smooth',
                  isLast || isPeak ? 'bg-accent' : 'bg-accent/45',
                  hover === i && 'bg-accent',
                )}
                style={{ height: `${Math.max(ratio * 100, d.value > 0 ? 3 : 0)}%` }}
              />
            </button>
          );
        })}
      </div>

      <div className="mt-1.5 flex gap-[2px]">
        {data.map((d, i) => (
          <span
            key={d.key}
            className={cn(
              'flex-1 truncate text-center text-[0.66rem]',
              i === data.length - 1 ? 'font-medium text-ink-2' : 'text-ink-3',
            )}
          >
            {d.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ========================================================================== *
 * Line chart — one series over time (efficiency, mastery)
 * ========================================================================== */

export function LineChart({
  data,
  height = 120,
  formatValue = (v) => String(Math.round(v)),
  /** Fixed upper bound; defaults to the data max. */
  max: fixedMax,
  className,
  emptyLabel = 'Not enough data yet',
}: {
  data: ColumnDatum[];
  height?: number;
  formatValue?: (value: number) => string;
  max?: number;
  className?: string;
  emptyLabel?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);

  if (data.length < 2) {
    return (
      <div
        className={cn('flex items-center justify-center rounded-md bg-surface-2 text-[0.82rem] text-ink-3', className)}
        style={{ height }}
      >
        {emptyLabel}
      </div>
    );
  }

  const max = Math.max(1, fixedMax ?? Math.max(...data.map((d) => d.value)));
  const W = 100;
  const H = 100;
  const points = data.map((d, i) => ({
    x: (i / (data.length - 1)) * W,
    y: H - clamp01(d.value / max) * H,
    d,
  }));
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
  const areaPath = `${path} L${W},${H} L0,${H} Z`;
  const last = points[points.length - 1];

  return (
    <div className={cn('relative', className)}>
      {hover !== null ? (
        <Tooltip x={(hover / (data.length - 1)) * 100} align={alignFor(hover, data.length)}>
          <span className="font-medium">{data[hover].label}</span>
          <span className="tnum ml-2 text-ink-2">{formatValue(data[hover].value)}</span>
        </Tooltip>
      ) : null}

      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        style={{ height }}
        className="w-full overflow-visible"
        role="img"
        aria-label={`Trend from ${data[0].label} to ${data[data.length - 1].label}`}
      >
        {/* Recessive hairline gridlines at 0 / 50 / 100%. */}
        {[0, 50, 100].map((y) => (
          <line
            key={y}
            x1="0"
            x2={W}
            y1={y}
            y2={y}
            stroke="rgb(var(--c-line))"
            strokeWidth="0.5"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <path d={areaPath} fill="rgb(var(--c-accent) / 0.10)" />
        <path
          d={path}
          fill="none"
          stroke="rgb(var(--c-accent))"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
        {/* End marker with a 2px surface ring so it stays legible on the line. */}
        <circle
          cx={last.x}
          cy={last.y}
          r="4"
          fill="rgb(var(--c-accent))"
          stroke="rgb(var(--c-surface))"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
      </svg>

      {/* Generous invisible hit targets — the marks themselves are too small. */}
      <div className="absolute inset-0 flex" style={{ height }}>
        {data.map((d, i) => (
          <button
            key={d.key}
            type="button"
            className="h-full flex-1 cursor-default"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(i)}
            onBlur={() => setHover(null)}
            aria-label={`${d.label}: ${formatValue(d.value)}`}
          />
        ))}
      </div>

      <div className="mt-1.5 flex justify-between text-[0.68rem] text-ink-3">
        <span>{data[0].label}</span>
        <span className="font-medium text-ink-2">
          {data[data.length - 1].label} · {formatValue(data[data.length - 1].value)}
        </span>
      </div>
    </div>
  );
}

/* ========================================================================== *
 * Heatmap — study consistency
 * ========================================================================== */

export function Heatmap({
  cells,
  columns = 7,
  className,
  onSelect,
}: {
  cells: HeatmapCell[];
  columns?: number;
  className?: string;
  onSelect?: (date: string) => void;
}) {
  const [hover, setHover] = useState<HeatmapCell | null>(null);

  if (!cells.length) {
    return (
      <div className={cn('rounded-md bg-surface-2 p-6 text-center text-[0.82rem] text-ink-3', className)}>
        No study history yet.
      </div>
    );
  }

  // Pad the first week so columns line up with weekdays.
  const firstDay = new Date(cells[0].date).getDay();
  const offset = (firstDay + 7 - (columns === 7 ? 1 : 0)) % 7;

  return (
    <div className={className}>
      <div className="relative">
        {hover ? (
          <div className="pointer-events-none absolute -top-1 left-1/2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-sm border border-line bg-surface px-2.5 py-1.5 text-[0.75rem] text-ink shadow-raised">
            <span className="font-medium">{formatDateKey(hover.date, 'dmy', true)}</span>
            <span className="tnum ml-2 text-ink-2">
              {hover.minutes > 0 ? `${Math.floor(hover.minutes / 60)}h ${hover.minutes % 60}m` : 'No study'}
            </span>
          </div>
        ) : null}
        <div
          className="grid gap-[3px]"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: offset }, (_, i) => (
            <span key={`pad-${i}`} aria-hidden="true" />
          ))}
          {cells.map((cell) => (
            <button
              key={cell.date}
              type="button"
              onMouseEnter={() => setHover(cell)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(cell)}
              onBlur={() => setHover(null)}
              onClick={() => onSelect?.(cell.date)}
              aria-label={`${cell.date}: ${cell.minutes} focused minutes`}
              className="aspect-square w-full rounded-[3px] transition-transform hover:scale-110"
              style={{ backgroundColor: `var(--heat-${cell.level})` }}
            />
          ))}
        </div>
      </div>

      <div className="mt-2.5 flex items-center justify-between text-[0.7rem] text-ink-3">
        <span>{formatDateKey(cells[0].date, 'dmy', true)}</span>
        <span className="flex items-center gap-1">
          Less
          {[0, 1, 2, 3, 4].map((level) => (
            <span
              key={level}
              className="h-2.5 w-2.5 rounded-[2px]"
              style={{ backgroundColor: `var(--heat-${level})` }}
            />
          ))}
          More
        </span>
        <span>{formatDateKey(cells[cells.length - 1].date, 'dmy', true)}</span>
      </div>
    </div>
  );
}

export function WeekdayHeader({ firstDayOfWeek = 1 }: { firstDayOfWeek?: 0 | 1 }) {
  const base = ['2024-01-07', '2024-01-08', '2024-01-09', '2024-01-10', '2024-01-11', '2024-01-12', '2024-01-13'];
  const ordered = firstDayOfWeek === 1 ? [...base.slice(1), base[0]] : base;
  return (
    <div className="mb-1.5 grid grid-cols-7 gap-[3px] text-center text-[0.65rem] font-medium text-ink-3">
      {ordered.map((d) => (
        <span key={d}>{weekdayShort(d).slice(0, 2)}</span>
      ))}
    </div>
  );
}

/* ========================================================================== *
 * Distribution bar — time split across subjects (categorical, needs a legend)
 * ========================================================================== */

export interface DistributionSlice {
  id: string;
  label: string;
  value: number;
  color: string;
}

export function DistributionBar({
  slices,
  formatValue = (v) => String(Math.round(v)),
  className,
  emptyLabel = 'Nothing recorded yet',
}: {
  slices: DistributionSlice[];
  formatValue?: (value: number) => string;
  className?: string;
  emptyLabel?: string;
}) {
  const total = slices.reduce((s, x) => s + x.value, 0);
  if (total <= 0) {
    return (
      <div className={cn('rounded-md bg-surface-2 px-4 py-5 text-center text-[0.82rem] text-ink-3', className)}>
        {emptyLabel}
      </div>
    );
  }
  const visible = slices.filter((s) => s.value > 0).sort((a, b) => b.value - a.value);

  return (
    <div className={className}>
      {/* 2px surface gaps do the separating — no strokes around segments. */}
      <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full">
        {visible.map((slice) => (
          <span
            key={slice.id}
            className="h-full first:rounded-l-full last:rounded-r-full"
            style={{ width: `${(slice.value / total) * 100}%`, backgroundColor: slice.color }}
            title={`${slice.label}: ${formatValue(slice.value)}`}
          />
        ))}
      </div>
      {/* Legend is mandatory for ≥2 series: identity is never colour alone. */}
      <ul className="mt-3 grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
        {visible.map((slice) => (
          <li key={slice.id} className="flex items-center gap-2 text-[0.82rem]">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: slice.color }}
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 truncate text-ink-2">{slice.label}</span>
            <span className="tnum shrink-0 font-medium text-ink">{formatValue(slice.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ========================================================================== *
 * Hour distribution — when this student actually focuses
 * ========================================================================== */

export function HourChart({
  hours,
  className,
}: {
  hours: Array<{ hour: number; minutes: number }>;
  className?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...hours.map((h) => h.minutes));
  const hasData = hours.some((h) => h.minutes > 0);

  if (!hasData) {
    return (
      <div className={cn('rounded-md bg-surface-2 px-4 py-6 text-center text-[0.82rem] text-ink-3', className)}>
        Study a few sessions and your productive hours will appear here.
      </div>
    );
  }

  return (
    <div className={cn('relative', className)}>
      {hover !== null ? (
        <Tooltip x={((hover + 0.5) / 24) * 100} align={alignFor(hover, 24)}>
          <span className="font-medium">{String(hover).padStart(2, '0')}:00</span>
          <span className="tnum ml-2 text-ink-2">{Math.round(hours[hover].minutes)} min</span>
        </Tooltip>
      ) : null}
      <div className="flex h-20 items-end gap-[2px]">
        {hours.map((h) => (
          <button
            key={h.hour}
            type="button"
            className="group flex h-full flex-1 cursor-default flex-col justify-end"
            onMouseEnter={() => setHover(h.hour)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(h.hour)}
            onBlur={() => setHover(null)}
            aria-label={`${h.hour}:00 — ${Math.round(h.minutes)} focused minutes`}
          >
            <span
              className={cn(
                'w-full rounded-t-[3px] transition-colors',
                h.minutes >= max * 0.75 ? 'bg-accent' : 'bg-accent/40',
                hover === h.hour && 'bg-accent',
              )}
              style={{ height: `${Math.max((h.minutes / max) * 100, h.minutes > 0 ? 4 : 1)}%` }}
            />
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[0.66rem] text-ink-3">
        <span>00</span>
        <span>06</span>
        <span>12</span>
        <span>18</span>
        <span>23</span>
      </div>
    </div>
  );
}
