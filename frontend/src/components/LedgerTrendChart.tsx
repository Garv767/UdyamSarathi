import { COPY } from '../lib/i18n';
import type { Language, LedgerEntry } from '../types/api';

interface LedgerTrendChartProps {
  entries: LedgerEntry[];
  language: Language;
}

interface DayBucket {
  key: string;
  label: string;
  sales: number;
  expenses: number;
}

function buildLast7Days(entries: LedgerEntry[]): DayBucket[] {
  const buckets: DayBucket[] = [];
  const byKey = new Map<string, DayBucket>();
  const now = new Date();
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    d.setDate(now.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    const bucket = { key, label, sales: 0, expenses: 0 };
    buckets.push(bucket);
    byKey.set(key, bucket);
  }

  for (const e of entries) {
    const dateKey = (e.created_at || '').slice(0, 10);
    const bucket = byKey.get(dateKey);
    if (!bucket) continue;
    if (e.entry_type === 'sale') bucket.sales += Number(e.total_inr) || 0;
    else bucket.expenses += Number(e.total_inr) || 0;
  }
  return buckets;
}

export function LedgerTrendChart({ entries, language }: LedgerTrendChartProps) {
  const t = COPY[language];
  const days = buildLast7Days(entries);
  const maxVal = Math.max(100, ...days.map((d) => Math.max(d.sales, d.expenses)));

  return (
    <section
      aria-label={t.extras.ledger.trendTitle}
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <h3 className="font-bold text-slate-800 dark:text-slate-200">
          {t.extras.ledger.trendTitle}
        </h3>
        <div className="flex items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600 inline-block" />
            {t.ledger.table.sale}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-500 inline-block" />
            {t.ledger.table.expense}
          </span>
        </div>
      </div>

      <svg viewBox="0 0 350 86" className="w-full h-24" role="img" aria-label={t.extras.ledger.trendTitle}>
        <line x1="0" y1="68" x2="350" y2="68" className="stroke-slate-200 dark:stroke-slate-800" strokeWidth="1" />
        {days.map((day, idx) => {
          const xBase = idx * 50 + 10;
          const sHeight = Math.max(2, (day.sales / maxVal) * 56);
          const eHeight = Math.max(2, (day.expenses / maxVal) * 56);
          return (
            <g key={day.key}>
              <rect
                x={xBase}
                y={68 - sHeight}
                width="13"
                height={day.sales > 0 ? sHeight : 2}
                rx="3"
                fill={day.sales > 0 ? '#059669' : '#cbd5e1'}
              />
              <rect
                x={xBase + 15}
                y={68 - eHeight}
                width="13"
                height={day.expenses > 0 ? eHeight : 2}
                rx="3"
                fill={day.expenses > 0 ? '#f59e0b' : '#cbd5e1'}
              />
              <text
                x={xBase + 14}
                y="81"
                textAnchor="middle"
                fontSize="8.5"
                className="fill-slate-500 dark:fill-slate-400"
              >
                {day.label}
              </text>
            </g>
          );
        })}
      </svg>
    </section>
  );
}
