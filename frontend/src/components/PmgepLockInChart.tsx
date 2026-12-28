import { formatINR } from '../lib/api';
import { COPY } from '../lib/i18n';
import type { FinancialEvaluation, Language } from '../types/api';

interface PmgepLockInChartProps {
  financials: FinancialEvaluation;
  language: Language;
}

export function PmgepLockInChart({ financials, language }: PmgepLockInChartProps) {
  const lk = COPY[language].extras.lockIn;
  const sanction = Math.max(1, financials.bank_loan_sanction_inr);
  const subsidy = Math.max(0, financials.govt_subsidy_inr);
  const effective = Math.max(0, financials.effective_principal_post_lockin_inr);

  const subsidyPct = Math.min(100, (subsidy / sanction) * 100);
  const effectivePct = Math.max(8, (effective / sanction) * 100);

  return (
    <section
      aria-label={lk.title}
      className="rounded-2xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/50 dark:bg-amber-950/30 p-4 sm:p-5 space-y-3"
    >
      <div className="space-y-1">
        <h3 className="text-sm sm:text-base font-bold text-amber-950 dark:text-amber-100">
          {lk.title}
        </h3>
        <p className="text-xs text-amber-900/90 dark:text-amber-200/90">
          {lk.subtitle}
        </p>
      </div>

      {/* Pure SVG 3-Year Lock-In Timeline */}
      <svg
        viewBox="0 0 420 112"
        className="w-full h-auto max-h-32"
        role="img"
        aria-label={`${lk.fullSanction} ${formatINR(sanction)}, ${lk.subsidyTdr} ${formatINR(subsidy)}, ${lk.postLockIn} ${formatINR(effective)}`}
      >
        {/* Phase background bands */}
        <rect x="0" y="16" width="246" height="62" rx="8" className="fill-amber-100/80 dark:fill-amber-900/30" />
        <rect x="254" y="16" width="166" height="62" rx="8" className="fill-emerald-100/80 dark:fill-emerald-900/30" />

        <text x="123" y="11" textAnchor="middle" fontSize="9.5" fontWeight="700" className="fill-amber-900 dark:fill-amber-200">
          {lk.phase1}
        </text>
        <text x="337" y="11" textAnchor="middle" fontSize="9.5" fontWeight="700" className="fill-emerald-900 dark:fill-emerald-200">
          {lk.phase2}
        </text>

        {/* Years 1-3 bar: full sanction */}
        <rect x="10" y="28" width="226" height="22" rx="5" fill="#d97706" />
        <text x="123" y="42.5" textAnchor="middle" fontSize="10" fontWeight="700" fill="#ffffff">
          {lk.fullSanction}: {formatINR(sanction)}
        </text>

        {/* Held subsidy indicator underneath */}
        <rect x="10" y="54" width={Math.max(40, (subsidyPct / 100) * 226)} height="14" rx="4" fill="#047857" />
        <text x="16" y="64" fontSize="8.5" fontWeight="700" fill="#ffffff">
          {lk.subsidyTdr}: {formatINR(subsidy)}
        </text>

        {/* Arrow showing Year 3 drop */}
        <line x1="250" y1="22" x2="250" y2="76" stroke="#059669" strokeWidth="2" strokeDasharray="3 2" />

        {/* Year 3+ bar: reduced effective principal */}
        <rect
          x="264"
          y="28"
          width={Math.max(50, (effectivePct / 100) * 146)}
          height="22"
          rx="5"
          fill="#059669"
        />
        <text x="337" y="65" textAnchor="middle" fontSize="10" fontWeight="700" className="fill-emerald-900 dark:fill-emerald-200">
          {lk.postLockIn}: {formatINR(effective)}
        </text>

        {/* Axis labels */}
        <text x="12" y="96" fontSize="9.5" className="fill-slate-600 dark:fill-slate-400">{lk.yearShort} 0</text>
        <text x="90" y="96" fontSize="9.5" className="fill-slate-600 dark:fill-slate-400">{lk.yearShort} 1</text>
        <text x="168" y="96" fontSize="9.5" className="fill-slate-600 dark:fill-slate-400">{lk.yearShort} 2</text>
        <text x="242" y="96" fontSize="9.5" fontWeight="700" className="fill-emerald-800 dark:fill-emerald-300">{lk.yearShort} 3</text>
        <text x="322" y="96" fontSize="9.5" className="fill-slate-600 dark:fill-slate-400">{lk.yearShort} 4</text>
        <text x="394" y="96" fontSize="9.5" className="fill-slate-600 dark:fill-slate-400">{lk.yearShort} 5</text>
      </svg>
    </section>
  );
}
