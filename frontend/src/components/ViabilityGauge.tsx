import { formatINR } from '../lib/api';
import { COPY } from '../lib/i18n';
import type { FinancialEvaluation, Language } from '../types/api';

interface ViabilityGaugeProps {
  financials: FinancialEvaluation;
  language?: Language;
}

export function ViabilityGauge({ financials, language = 'en' }: ViabilityGaugeProps) {
  const g = COPY[language].extras.gauge;
  const isFatal = financials.breakeven_units_monthly < 0;
  const beUnits = Math.max(0, financials.breakeven_units_monthly);
  const expUnits = Math.max(1, financials.expected_monthly_units);
  const maxUnits = Math.max(1, beUnits, expUnits) * 1.15;

  const beWidth = isFatal ? 100 : Math.min(100, (beUnits / maxUnits) * 100);
  const expWidth = Math.min(100, (expUnits / maxUnits) * 100);

  const opProfit = financials.monthly_operating_profit_inr;
  const emi = Math.max(0, financials.monthly_emi_inr);
  const surplus = financials.net_monthly_surplus_after_emi_inr;
  const cashMax = Math.max(1, Math.abs(opProfit), emi) * 1.15;
  const profitWidth = opProfit <= 0 ? 0 : Math.min(100, (opProfit / cashMax) * 100);
  const emiWidth = Math.min(100, (emi / cashMax) * 100);

  const unitsColor = isFatal
    ? '#dc2626'
    : expUnits >= beUnits
      ? '#059669'
      : '#d97706';

  const cashColor =
    opProfit < 0
      ? '#dc2626'
      : surplus >= 0
        ? '#059669'
        : '#d97706';

  const statusLabel = isFatal
    ? g.fatalFlaw
    : financials.is_healthy
      ? g.healthy
      : g.atRisk;

  const statusBadgeClass = isFatal
    ? 'bg-red-100 text-red-900 border-red-300 dark:bg-red-950 dark:text-red-200 dark:border-red-800'
    : financials.is_healthy
      ? 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:border-emerald-700'
      : 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950 dark:text-amber-200 dark:border-amber-700';

  return (
    <section
      aria-label={g.title}
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
            {g.title}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {g.subtitle}
          </p>
        </div>
        <span
          className={`rounded-full border px-2.5 py-0.5 text-xs font-bold tracking-wide ${statusBadgeClass}`}
        >
          {statusLabel}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span>{g.volumeTitle}</span>
            <span style={{ color: unitsColor }}>
              {isFatal ? g.negativeMargin : `${expUnits} / ${beUnits}`}
            </span>
          </div>
          <svg
            viewBox="0 0 320 64"
            className="w-full h-16"
            role="img"
            aria-label={`${g.beRequired}: ${isFatal ? g.negativeMargin : beUnits}, ${g.expectedSales}: ${expUnits}`}
          >
            <text x="0" y="12" fontSize="10" fill="currentColor" className="text-slate-500 dark:text-slate-400">
              {g.beRequired}: {isFatal ? '∞' : `${beUnits}`}
            </text>
            <rect x="0" y="17" width="320" height="12" rx="6" className="fill-slate-200 dark:fill-slate-800" />
            <rect
              x="0"
              y="17"
              width={Math.max(4, (beWidth / 100) * 320)}
              height="12"
              rx="6"
              fill={isFatal ? '#dc2626' : '#64748b'}
            />
            <text x="0" y="44" fontSize="10" fill="currentColor" className="text-slate-500 dark:text-slate-400">
              {g.expectedSales}: {expUnits}
            </text>
            <rect x="0" y="49" width="320" height="12" rx="6" className="fill-slate-200 dark:fill-slate-800" />
            <rect
              x="0"
              y="49"
              width={Math.max(4, (expWidth / 100) * 320)}
              height="12"
              rx="6"
              fill={unitsColor}
            />
          </svg>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span>{g.cashTitle}</span>
            <span style={{ color: cashColor }}>
              {g.surplus}: {formatINR(surplus)}
            </span>
          </div>
          <svg
            viewBox="0 0 320 64"
            className="w-full h-16"
            role="img"
            aria-label={`${g.opProfit}: ${formatINR(opProfit)}, ${g.fullEmi}: ${formatINR(emi)}`}
          >
            <text x="0" y="12" fontSize="10" fill="currentColor" className="text-slate-500 dark:text-slate-400">
              {g.opProfit}: {formatINR(opProfit)}
            </text>
            <rect x="0" y="17" width="320" height="12" rx="6" className="fill-slate-200 dark:fill-slate-800" />
            <rect
              x="0"
              y="17"
              width={opProfit <= 0 ? 10 : Math.max(4, (profitWidth / 100) * 320)}
              height="12"
              rx="6"
              fill={cashColor}
            />
            <text x="0" y="44" fontSize="10" fill="currentColor" className="text-slate-500 dark:text-slate-400">
              {g.fullEmi}: {formatINR(emi)}
            </text>
            <rect x="0" y="49" width="320" height="12" rx="6" className="fill-slate-200 dark:fill-slate-800" />
            <rect
              x="0"
              y="49"
              width={emi <= 0 ? 4 : Math.max(4, (emiWidth / 100) * 320)}
              height="12"
              rx="6"
              fill="#d97706"
            />
          </svg>
        </div>
      </div>
    </section>
  );
}
