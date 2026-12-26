import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useTween, useWidth } from '../hooks';
import { formatCompact } from '../lib/currency';
import { forecastAt, niceTicks, type Bucket, type ForecastInput, type ForecastPoint } from '../lib/finance';
import { useAppState } from '../lib/store';
import { useMoney } from './ui';

/* ------------------------------------------------------- spending columns */

/** Spending over time. Touch or arrow through the columns to read each one. */
export function SpendingColumns({ buckets, caption }: { buckets: Bucket[]; caption: string }) {
  const money = useMoney();
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const height = 92;
  const axis = 20;
  const slot = width / buckets.length;
  const barWidth = Math.min(22, Math.max(3, slot - Math.max(2, slot * 0.3)));
  const max = Math.max(...buckets.map((bucket) => bucket.amount), 1);
  const selected = active === null ? null : buckets[active];

  const pick = (event: PointerEvent<SVGSVGElement>): void => {
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
    setActive(Math.min(buckets.length - 1, Math.max(0, Math.floor(x / slot))));
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    setActive((current) => (current === null ? (step > 0 ? 0 : buckets.length - 1) : (current + step + buckets.length) % buckets.length));
  };

  return (
    <div>
      <p className="num mb-2 flex min-h-5 items-baseline justify-between gap-3 text-[13px] text-ink-2" aria-live="polite">
        {selected ? (
          <>
            <span>{selected.label}</span>
            <strong className="text-[15px] font-semibold text-ink">{money(selected.amount)}</strong>
          </>
        ) : (
          <span>{caption}</span>
        )}
      </p>
      <div ref={ref} style={{ height: height + axis }}>
        {width > 0 && (
          <svg
            width={width}
            height={height + axis}
            className="chart block touch-pan-y"
            // Touch should not leave a focus ring; the keyboard still gets one.
            onMouseDown={(event) => event.preventDefault()}
            role="group"
            aria-label="Spending over time. Use the left and right arrow keys to read each column."
            tabIndex={0}
            onPointerDown={pick}
            onPointerMove={(event) => (event.pointerType === 'mouse' || event.pressure > 0) && pick(event)}
            onPointerLeave={() => setActive(null)}
            onPointerCancel={() => setActive(null)}
            onBlur={() => setActive(null)}
            onKeyDown={onKeyDown}
          >
            <line x1={0} x2={width} y1={height - 0.5} y2={height - 0.5} stroke="var(--fill-2)" />
            {buckets.map((bucket, index) => {
              const tall = bucket.amount ? Math.max(4, (bucket.amount / max) * (height - 8)) : 0;
              const x = index * slot + (slot - barWidth) / 2;
              const radius = Math.min(4, barWidth / 2, tall);
              return (
                <g key={bucket.label}>
                  {active === index && <rect x={index * slot} y={0} width={slot} height={height} rx={Math.min(8, slot / 2)} fill="var(--fill)" />}
                  {tall > 0 && (
                    <path
                      className="column-bar"
                      style={{ animationDelay: `${Math.min(index * 12, 220)}ms`, opacity: active === null || active === index ? 1 : 0.45, transition: 'opacity 0.2s' }}
                      d={`M${x},${height}V${height - tall + radius}q0,${-radius} ${radius},${-radius}h${barWidth - 2 * radius}q${radius},0 ${radius},${radius}V${height}Z`}
                      fill="var(--c-transport)"
                    />
                  )}
                  {bucket.tick && (
                    <text x={index * slot + slot / 2} y={height + 15} textAnchor={index === 0 && slot < 16 ? 'start' : 'middle'} className="num" fontSize={11} fill="var(--ink-2)">
                      {bucket.tick}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>
      <table className="sr-only">
        <caption>Spending over time</caption>
        <tbody>
          {buckets.filter((bucket) => bucket.amount > 0).map((bucket) => (
            <tr key={bucket.label}><th scope="row">{bucket.label}</th><td>{money(bucket.amount)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------------------------------------------------------------- forecast */

const SAMPLES = 48;

/** Two smooth curves sampled straight from the formula, so sliders morph the shape every frame. */
export function ForecastChart({ input, height = 230, mini = false, startYear, onScrub }: {
  input: ForecastInput; height?: number; mini?: boolean; startYear: number; onScrub?: (point: ForecastPoint | null) => void;
}) {
  const { currency } = useAppState().prefs;
  const [ref, width] = useWidth<HTMLDivElement>();
  const fill = useId();
  const [active, setActive] = useState<number | null>(null);
  const years = useTween(input.years, 320);
  const rate = useTween(input.rate, 520);
  const monthly = useTween(input.monthly, 420);
  const start = useTween(input.start, 420);
  const live: ForecastInput = { start, monthly, rate, years };

  const points = Array.from({ length: SAMPLES + 1 }, (_, index) => forecastAt(live, (years * 12 * index) / SAMPLES));
  const highest = Math.max(...points.map((point) => Math.max(point.total, point.contributed)), 1);
  const lowest = Math.min(0, ...points.map((point) => Math.min(point.total, point.contributed)));
  const ticks = mini ? [] : niceTicks(lowest, highest, 4);
  const top = mini ? highest : ticks.at(-1)!;
  const bottom = mini ? Math.min(lowest, points[0]!.contributed * 0.6) : ticks[0]!;
  const inset = mini ? { left: 2, right: 8, top: 8, bottom: 4 } : { left: 0, right: 46, top: 10, bottom: 24 };
  const plotWidth = Math.max(0, width - inset.left - inset.right);
  const plotHeight = height - inset.top - inset.bottom;
  const x = (year: number): number => inset.left + (year / years) * plotWidth;
  const y = (value: number): number => inset.top + (1 - (value - bottom) / (top - bottom || 1)) * plotHeight;
  const path = (key: 'total' | 'contributed'): string =>
    points.map((point, index) => `${index ? 'L' : 'M'}${x(point.year).toFixed(1)},${y(point[key]).toFixed(1)}`).join('');
  const baseline = y(Math.max(bottom, Math.min(0, top)));
  const area = (key: 'total' | 'contributed'): string => `${path(key)}L${x(years).toFixed(1)},${baseline}L${x(0)},${baseline}Z`;

  const step = input.years <= 6 ? 1 : input.years <= 12 ? 2 : input.years <= 20 ? 4 : 6;
  const labels = Array.from({ length: Math.floor(input.years / step) + 1 }, (_, index) => index * step);
  const focus = active === null ? null : forecastAt(live, Math.min(active, input.years) * 12);
  const end = focus ?? points.at(-1)!;

  const select = (year: number | null): void => {
    const next = year === null ? null : Math.min(input.years, Math.max(0, year));
    if (next === active) return;
    setActive(next);
    onScrub?.(next === null ? null : forecastAt(input, next * 12));
  };
  const pick = (event: PointerEvent<SVGSVGElement>): void => {
    const at = event.clientX - event.currentTarget.getBoundingClientRect().left - inset.left;
    select(Math.round((at / plotWidth) * input.years));
  };

  return (
    <div ref={ref} style={{ height }} aria-hidden={mini || undefined}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          className="chart block touch-pan-y"
            // Touch should not leave a focus ring; the keyboard still gets one.
            onMouseDown={(event) => event.preventDefault()}
          {...(!mini && {
            role: 'group', tabIndex: 0,
            'aria-label': 'Projected net worth by year. Use the left and right arrow keys to read each year.',
            onPointerDown: pick,
            onPointerMove: (event: PointerEvent<SVGSVGElement>) => (event.pointerType === 'mouse' || event.pressure > 0) && pick(event),
            onPointerLeave: () => select(null),
            onPointerCancel: () => select(null),
            onBlur: () => select(null),
            onKeyDown: (event: KeyboardEvent) => {
              const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
              if (!move) return;
              event.preventDefault();
              select((active ?? (move > 0 ? -1 : input.years + 1)) + move);
            },
          })}
        >
          <defs>
            <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--c-transport)" stopOpacity="0.3" />
              <stop offset="1" stopColor="var(--c-transport)" stopOpacity="0.03" />
            </linearGradient>
          </defs>
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={inset.left} x2={inset.left + plotWidth} y1={y(tick)} y2={y(tick)} stroke={tick === 0 ? 'var(--fill-2)' : 'var(--hairline)'} />
              <text x={width} y={y(tick) + 4} textAnchor="end" className="num" fontSize={11} fill="var(--ink-2)">{formatCompact(tick, currency, false)}</text>
            </g>
          ))}
          <path d={area('total')} fill={`url(#${fill})`} />
          {!mini && <path d={area('contributed')} fill="var(--c-groceries)" opacity={0.14} />}
          <path d={path('contributed')} fill="none" stroke="var(--c-groceries)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" opacity={mini ? 0 : 1} />
          <path d={path('total')} fill="none" stroke="var(--c-transport)" strokeWidth={mini ? 2 : 2.5} strokeLinecap="round" strokeLinejoin="round" />
          {!mini &&
            labels.map((year) => (
              <text key={year} x={x(year)} y={height - 5} textAnchor={year === 0 ? 'start' : x(year) > width - 60 ? 'end' : 'middle'} className="num" fontSize={11} fill="var(--ink-2)">
                {startYear + year}
              </text>
            ))}
          {focus && <line x1={x(end.year)} x2={x(end.year)} y1={inset.top} y2={height - inset.bottom} stroke="var(--ink-3)" />}
          {!mini && <circle cx={x(end.year)} cy={y(end.contributed)} r={4} fill="var(--c-groceries)" stroke="var(--surface)" strokeWidth={2} />}
          <circle cx={x(end.year)} cy={y(end.total)} r={5} fill="var(--c-transport)" stroke="var(--surface)" strokeWidth={2} />
        </svg>
      )}
    </div>
  );
}
