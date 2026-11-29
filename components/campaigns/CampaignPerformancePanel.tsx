'use client';

import { useId, useState } from 'react';
import { CheckCircle2, Eye } from 'lucide-react';
import { useLanguage } from '../../lib/i18n/context';
import type { CampaignPerformance } from '../../lib/types/database';

type Metric = 'views' | 'approvedClips';

function chartHeight(value: number, max: number) {
  return 95 - (value / max) * 88;
}

export function CampaignPerformancePanel({ performance }: { performance: CampaignPerformance }) {
  const { lang, t } = useLanguage();
  const [metric, setMetric] = useState<Metric>('views');
  const [dayIndex, setDayIndex] = useState<number | null>(null);
  const headingId = useId();
  const fillId = useId();
  const copy = t.campaigns;
  const numberFormat = new Intl.NumberFormat(lang === 'bn' ? 'bn-BD' : 'en-US');
  const dateFormat = new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const formatDate = (date: string) => dateFormat.format(new Date(`${date}T00:00:00Z`));
  const metrics = [
    { key: 'views', label: copy.totalVerifiedViews, total: performance.totalViews, icon: Eye },
    { key: 'approvedClips', label: copy.approvedClips, total: performance.approvedClips, icon: CheckCircle2 },
  ] as const;

  const { history } = performance;
  const lastDayIndex = history.length - 1;
  const activeIndex = Math.min(dayIndex ?? lastDayIndex, lastDayIndex);
  const activeDay = history[activeIndex];
  const datedClips = history[lastDayIndex]?.approvedClips ?? 0;
  const hasChart = datedClips > 0 && lastDayIndex > 0;
  const chartPosition = (index: number) => (index / Math.max(1, lastDayIndex)) * 100;
  const max = Math.max(1, ...history.map((day) => day[metric]));
  const points = history.map((day, index) => `${chartPosition(index)},${chartHeight(day[metric], max)}`).join(' ');
  const dateTickIndexes = Array.from(new Set([0, 0.25, 0.5, 0.75, 1].map((fraction) => Math.round(lastDayIndex * fraction))));

  return (
    <section aria-labelledby={headingId} className="neo-box p-5 sm:p-6 space-y-5">
      <h2 id={headingId} className="font-['Unbounded'] text-base sm:text-lg font-black tracking-tight text-zinc-950 dark:text-white">
        {copy.performanceTitle}
      </h2>

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
        {metrics.map(({ key, label, total, icon: Icon }) => (
          <button
            key={key}
            type="button"
            aria-pressed={hasChart ? metric === key : undefined}
            disabled={!hasChart}
            onClick={() => setMetric(key)}
            className="min-w-0 rounded-xl border-2 border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/70 px-3 py-2.5 sm:px-4 sm:py-3 text-left transition-colors enabled:hover:border-rose-400 dark:enabled:hover:border-rose-500 aria-pressed:border-rose-600 aria-pressed:bg-rose-50 dark:aria-pressed:border-rose-500 dark:aria-pressed:bg-rose-950/35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
          >
            <span className="flex items-center gap-1.5 text-xs font-bold text-zinc-700 dark:text-zinc-300">
              <Icon aria-hidden="true" className="size-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
              {label}
            </span>
            <span className="mt-1 block break-words text-lg sm:text-2xl font-black tabular-nums text-zinc-950 dark:text-zinc-50">
              {numberFormat.format(total)}
            </span>
          </button>
        ))}
      </div>

      {performance.approvedClips === 0 && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{copy.performanceEmpty}</p>
      )}

      {datedClips < performance.approvedClips && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{copy.performanceMissingDates}</p>
      )}

      {hasChart && activeDay && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs">
            <p className="text-zinc-600 dark:text-zinc-400">{copy.performanceHistory}</p>
            <p className="font-bold text-zinc-700 dark:text-zinc-300">
              <time dateTime={activeDay.date}>{formatDate(activeDay.date)}</time>
              <span className="ml-2 tabular-nums text-zinc-950 dark:text-zinc-50">{numberFormat.format(activeDay[metric])}</span>
            </p>
          </div>

          <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 pb-2 pt-3 sm:px-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-rose-600">
            <div
              className="relative h-28 sm:h-36"
              onPointerMove={(event) => {
                if (event.pointerType !== 'mouse') return;
                const bounds = event.currentTarget.getBoundingClientRect();
                const index = Math.round(((event.clientX - bounds.left) / bounds.width) * lastDayIndex);
                setDayIndex(Math.max(0, Math.min(index, lastDayIndex)));
              }}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 size-full overflow-visible text-rose-600 dark:text-rose-400"
              >
                <defs>
                  <linearGradient id={fillId} x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="currentColor" stopOpacity=".25" />
                    <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path d="M0 8H100 M0 37H100 M0 66H100 M0 95H100" fill="none" stroke="currentColor" vectorEffect="non-scaling-stroke" className="text-zinc-200 dark:text-zinc-800" />
                <polygon points={`0,95 ${points} 100,95`} fill={`url(#${fillId})`} />
                <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              </svg>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-[7%] bottom-[5%] w-px bg-rose-500/40"
                style={{ left: `${chartPosition(activeIndex)}%` }}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-600 ring-2 ring-white dark:bg-rose-400 dark:ring-zinc-900"
                style={{ left: `${chartPosition(activeIndex)}%`, top: `${chartHeight(activeDay[metric], max)}%` }}
              />
              <input
                type="range"
                min={0}
                max={lastDayIndex}
                step={1}
                value={activeIndex}
                aria-label={metric === 'views' ? copy.totalVerifiedViews : copy.approvedClips}
                aria-valuetext={`${formatDate(activeDay.date)} · ${numberFormat.format(activeDay[metric])}`}
                onChange={(event) => setDayIndex(event.currentTarget.valueAsNumber)}
                className="absolute inset-0 m-0 size-full cursor-crosshair opacity-0"
              />
            </div>
            <div aria-hidden="true" className="flex justify-between pt-1.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
              {dateTickIndexes.map((index, tick) => (
                <span key={history[index].date} className={tick % 2 === 1 && index !== lastDayIndex ? 'hidden sm:inline' : undefined}>
                  {formatDate(history[index].date)}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
