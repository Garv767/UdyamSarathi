import { useEffect, useState } from 'react';
import { FileText, Loader2, Printer, ReceiptText, Sparkles } from 'lucide-react';
import { fetchLedger, formatINR, generateLoanPitch } from '../lib/api';
import { COPY } from '../lib/i18n';
import type {
  Language,
  LedgerSummary,
  LoanPitchResponse,
  PitchDraftState,
} from '../types/api';
import { ListenButton } from './ListenButton';

interface LoanPitchTabProps {
  language: Language;
  draft: PitchDraftState | null;
  ledgerVersion?: number;
}

const DEFAULT_SAMPLE_FINANCIALS = {
  total_project_cost_inr: 353000,
  working_capital_3m_inr: 153000,
  own_contribution_pct: 5,
  own_contribution_inr: 17650,
  govt_subsidy_pct: 35,
  govt_subsidy_inr: 123550,
  bank_loan_sanction_inr: 335350,
  effective_principal_post_lockin_inr: 211800,
  annual_interest_rate_pct: 10.5,
  tenure_months: 60,
  monthly_emi_inr: 7207.98,
  breakeven_units_monthly: 250,
  net_monthly_surplus_after_emi_inr: 13792.02,
  mudra_tier: 'Kishor (₹50,001 – ₹5,00,000)',
  lock_in_note:
    'EMI is calculated on full bank sanction; PMEGP subsidy is adjusted after the 3-year lock-in period.',
};

/** Safe, lightweight Markdown block renderer (headings, lists, bold) without HTML injection. */
function SimpleMarkdown({ content }: { content: string }) {
  const lines = content.split('\n');

  const renderInline = (text: string) => {
    const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={idx} className="font-semibold text-slate-900 dark:text-white">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code
            key={idx}
            className="font-mono text-xs bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded"
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      return <span key={idx}>{part}</span>;
    });
  };

  return (
    <div className="space-y-2 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
      {lines.map((raw, i) => {
        const line = raw.trim();
        if (!line) return <div key={i} className="h-1" />;
        if (line.startsWith('# ')) {
          return (
            <h4
              key={i}
              className="text-lg font-bold text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-700 pb-1"
            >
              {line.slice(2)}
            </h4>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <h5
              key={i}
              className="text-base font-bold text-emerald-800 dark:text-emerald-300 pt-2"
            >
              {line.slice(3)}
            </h5>
          );
        }
        if (line.startsWith('### ')) {
          return (
            <h6 key={i} className="text-sm font-bold text-slate-900 dark:text-slate-100 pt-1">
              {line.slice(4)}
            </h6>
          );
        }
        if (line.startsWith('- ') || line.startsWith('* ')) {
          return (
            <div key={i} className="flex items-start gap-2 pl-2">
              <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-emerald-600 shrink-0" />
              <span>{renderInline(line.slice(2))}</span>
            </div>
          );
        }
        return <p key={i}>{renderInline(line)}</p>;
      })}
    </div>
  );
}

export function LoanPitchTab({ language, draft, ledgerVersion = 0 }: LoanPitchTabProps) {
  const t = COPY[language];

  const [founderName, setFounderName] = useState(draft?.founderName || '');
  const [businessSummary, setBusinessSummary] = useState(draft?.businessSummary || '');
  const [regionalLang, setRegionalLang] = useState<'hi' | 'ta'>(
    language === 'ta' ? 'ta' : 'hi'
  );
  const [ledgerSummary, setLedgerSummary] = useState<LedgerSummary | null>(null);
  const [attachLedger, setAttachLedger] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<LoanPitchResponse | null>(null);

  useEffect(() => {
    let active = true;
    fetchLedger()
      .then((res) => {
        if (active) setLedgerSummary(res.summary);
      })
      .catch(() => {
        // Ignore offline/unavailable ledger preview
      });
    return () => {
      active = false;
    };
  }, [ledgerVersion]);

  useEffect(() => {
    if (draft?.businessSummary) {
      setBusinessSummary(draft.businessSummary);
    }
    if (draft?.founderName) {
      setFounderName(draft.founderName);
    }
  }, [draft]);

  useEffect(() => {
    if (language === 'ta' || language === 'hi') {
      setRegionalLang(language);
    }
  }, [language]);

  const activeFinancials = draft?.financials ?? DEFAULT_SAMPLE_FINANCIALS;

  const handleGenerate = async () => {
    if (!founderName.trim() || !businessSummary.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await generateLoanPitch({
        founder_name: founderName.trim(),
        business_summary: businessSummary.trim(),
        language: regionalLang,
        financials: activeFinancials,
        recommended_schemes: draft?.recommendedSchemes ?? [
          'PMMY Mudra Kishor',
          'PMEGP New Unit Subsidy',
          'Udyam MSME Registration',
        ],
        ledger_summary:
          attachLedger && ledgerSummary && ledgerSummary.entry_count > 0
            ? ledgerSummary
            : undefined,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Loan pitch generation failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Form Card */}
      <section className="no-print rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <FileText className="h-6 w-6 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>{t.pitch.title}</span>
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {t.pitch.subtitle}
            </p>
          </div>
          <ListenButton
            text={`${t.pitch.title}. ${t.pitch.subtitle}`}
            language={language}
            label={t.extras.readInstructions}
          />
        </div>

        <div
          className={`rounded-xl border px-4 py-2.5 text-xs sm:text-sm ${
            draft
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200'
              : 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200'
          }`}
        >
          {draft ? t.pitch.prefilledNotice : t.pitch.noFinancialsWarning}
          <span className="ml-2 font-semibold">
            ({formatINR(activeFinancials.total_project_cost_inr)} project /{' '}
            {formatINR(activeFinancials.monthly_emi_inr)} EMI)
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="space-y-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200">
            <span>{t.pitch.founderNameLabel}</span>
            <input
              type="text"
              value={founderName}
              onChange={(e) => setFounderName(e.target.value)}
              placeholder={t.pitch.founderNamePlaceholder}
              className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 font-normal text-slate-900 dark:text-slate-100"
            />
          </label>

          <label className="space-y-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200">
            <span>{t.pitch.regionalLangLabel}</span>
            <select
              value={regionalLang}
              onChange={(e) => setRegionalLang(e.target.value as 'hi' | 'ta')}
              className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 font-normal text-slate-900 dark:text-slate-100"
            >
              <option value="hi">हिंदी (Hindi)</option>
              <option value="ta">தமிழ் (Tamil)</option>
            </select>
          </label>
        </div>

        <label className="block space-y-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200">
          <span>{t.pitch.businessSummaryLabel}</span>
          <textarea
            rows={3}
            value={businessSummary}
            onChange={(e) => setBusinessSummary(e.target.value)}
            placeholder={t.pitch.businessSummaryPlaceholder}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 font-normal text-slate-900 dark:text-slate-100"
          />
        </label>

        {/* Live Photo Ledger Cash-Flow Proof Toggle */}
        {ledgerSummary && ledgerSummary.entry_count > 0 && (
          <label className="flex items-start gap-3 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={attachLedger}
              onChange={(e) => setAttachLedger(e.target.checked)}
              className="mt-1 h-4 w-4 accent-emerald-700 rounded"
            />
            <div className="text-xs sm:text-sm space-y-0.5">
              <p className="font-semibold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                <ReceiptText className="h-4 w-4 shrink-0" />
                <span>{t.extras.pitch.attachLedgerTitle}</span>
              </p>
              <p className="text-emerald-800 dark:text-emerald-300">
                {t.extras.pitch.attachLedgerDesc} —{' '}
                {t.ledger.revenue}: <strong>{formatINR(ledgerSummary.total_sales_inr)}</strong> · {t.ledger.expenses}:{' '}
                <strong>{formatINR(ledgerSummary.total_expenses_inr)}</strong> · {t.ledger.netProfit}:{' '}
                <strong>{formatINR(ledgerSummary.net_profit_inr)}</strong> ({ledgerSummary.entry_count})
              </p>
            </div>
          </label>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleGenerate}
            disabled={loading || !founderName.trim() || !businessSummary.trim()}
            className="min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-semibold px-6 shadow-sm transition-colors"
          >
            {loading ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>{t.pitch.generating}</span>
              </>
            ) : (
              <>
                <Sparkles className="h-5 w-5" />
                <span>{t.pitch.generateBtn}</span>
              </>
            )}
          </button>

          {result && (
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 font-semibold px-5 transition-colors"
            >
              <Printer className="h-5 w-5" />
              <span>{t.pitch.printBtn}</span>
            </button>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/60 p-4 text-sm text-red-900 dark:text-red-200"
          >
            {error}
          </div>
        )}
      </section>

      {/* Bilingual Printable Report */}
      {result && (
        <div className="print-container space-y-4">
          <div className="hidden print:block pb-2 border-b-2 border-emerald-700 mb-4">
            <h2 className="text-2xl font-bold text-slate-900">{result.printable_title}</h2>
            <p className="text-xs text-slate-600">
              Generated by UdyamSarathi — Deterministic Python Financial Engine
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <article className="print-card rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-sm space-y-4">
              <div className="no-print flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                <h3 className="text-base font-bold text-emerald-800 dark:text-emerald-300">
                  {t.pitch.regionalHeading} ({result.regional_language === 'ta' ? 'தமிழ்' : 'हिंदी'})
                </h3>
                <ListenButton
                  text={result.regional_markdown.replace(/[#*`]/g, '')}
                  language={result.regional_language}
                />
              </div>
              <SimpleMarkdown content={result.regional_markdown} />
            </article>

            <article className="print-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-sm space-y-4">
              <div className="no-print flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {t.pitch.englishHeading}
                </h3>
                <ListenButton
                  text={result.english_markdown.replace(/[#*`]/g, '')}
                  language="en"
                />
              </div>
              <SimpleMarkdown content={result.english_markdown} />
            </article>
          </div>
        </div>
      )}
    </div>
  );
}
