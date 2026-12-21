import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useSpeech } from '../hooks/useSpeech';
import { formatINR, runStressTest } from '../lib/api';
import { COPY, SAMPLE_PERSONAS } from '../lib/i18n';
import type { Language, PitchDraftState, StressTestResponse } from '../types/api';
import { ListenButton } from './ListenButton';
import { MicButton } from './MicButton';

interface IdeaStressTestTabProps {
  language: Language;
  onLanguageChange: (lang: Language) => void;
  onSendToPitch: (draft: PitchDraftState) => void;
}

function getRiskBannerStyle(flag: string): {
  classes: string;
  icon: 'fatal' | 'warn' | 'healthy';
} {
  if (flag.startsWith('FATAL_FLAW')) {
    return {
      classes:
        'bg-red-50 border-red-300 text-red-900 dark:bg-red-950/60 dark:border-red-800 dark:text-red-200',
      icon: 'fatal',
    };
  }
  if (flag.startsWith('HEALTHY')) {
    return {
      classes:
        'bg-emerald-50 border-emerald-300 text-emerald-900 dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-200',
      icon: 'healthy',
    };
  }
  return {
    classes:
      'bg-amber-50 border-amber-300 text-amber-900 dark:bg-amber-950/60 dark:border-amber-800 dark:text-amber-200',
    icon: 'warn',
  };
}

export function IdeaStressTestTab({
  language,
  onLanguageChange,
  onSendToPitch,
}: IdeaStressTestTabProps) {
  const t = COPY[language];
  const { speechSupported, isListening, speechError, startListening } = useSpeech(language);

  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<StressTestResponse | null>(null);

  const handleAnalyze = async () => {
    if (!message.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await runStressTest({ message: message.trim(), language });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed');
    } finally {
      setLoading(false);
    }
  };

  const handlePersonaClick = (persona: (typeof SAMPLE_PERSONAS)[number]) => {
    onLanguageChange(persona.language);
    setMessage(persona.text);
    setError(null);
  };

  const totalRedacted = result
    ? result.pii_redacted_counts.aadhaar +
      result.pii_redacted_counts.pan +
      result.pii_redacted_counts.phone
    : 0;

  return (
    <div className="space-y-6">
      {/* Input Card */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-sm space-y-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Calculator className="h-6 w-6 text-emerald-700 dark:text-emerald-400" />
            {t.advisor.title}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.advisor.subtitle}
          </p>
        </div>

        {/* Sample Persona Pills */}
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {t.advisor.personasLabel}
          </p>
          <div className="flex flex-wrap gap-2">
            {SAMPLE_PERSONAS.map((persona) => (
              <button
                key={persona.id}
                type="button"
                onClick={() => handlePersonaClick(persona)}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-sm font-medium text-amber-950 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-colors"
              >
                <Sparkles className="h-3.5 w-3.5 inline mr-1.5 text-amber-600 dark:text-amber-400" />
                {persona.label}
              </button>
            ))}
          </div>
        </div>

        {/* Text Area + Voice Controls */}
        <textarea
          rows={4}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={t.advisor.inputPlaceholder}
          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-500"
        />

        {(!speechSupported || speechError === 'unsupported') && (
          <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
            {t.voice.unsupported}
          </p>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          <MicButton
            language={language}
            isListening={isListening}
            supported={speechSupported}
            onClick={() =>
              startListening((transcript) => {
                setMessage((prev) => (prev ? `${prev} ${transcript}` : transcript));
              })
            }
          />
          <button
            type="button"
            onClick={handleAnalyze}
            disabled={loading || !message.trim()}
            className="flex-1 min-h-[56px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-base px-6 shadow-sm transition-colors"
          >
            {loading ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>{t.advisor.analyzing}</span>
              </>
            ) : (
              <>
                <Calculator className="h-5 w-5" />
                <span>{t.advisor.analyzeBtn}</span>
              </>
            )}
          </button>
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

      {/* Results */}
      {result && (
        <div className="space-y-5">
          {/* PII Redaction Badge */}
          {totalRedacted > 0 && (
            <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-3.5 py-2 text-xs font-medium text-emerald-900 dark:text-emerald-200">
              <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span>
                {t.advisor.piiMaskedNote}: {result.pii_redacted_counts.aadhaar} Aadhaar,{' '}
                {result.pii_redacted_counts.pan} PAN, {result.pii_redacted_counts.phone} Phone
              </span>
            </div>
          )}

          {/* Risk Flag Banners */}
          <div className="space-y-2.5">
            {result.financials.risk_flags.map((flag, idx) => {
              const style = getRiskBannerStyle(flag);
              return (
                <div
                  key={idx}
                  className={`rounded-xl border p-4 flex items-start gap-3 text-sm font-medium ${style.classes}`}
                >
                  {style.icon === 'fatal' && <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" />}
                  {style.icon === 'warn' && <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />}
                  {style.icon === 'healthy' && <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />}
                  <span>{flag}</span>
                </div>
              );
            })}
          </div>

          {/* Deterministic KPI Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {t.advisor.kpis.projectCost}
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
                {formatINR(result.financials.total_project_cost_inr)}
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                {t.advisor.kpis.workingCapital}: {formatINR(result.financials.working_capital_3m_inr)}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {t.advisor.kpis.breakEven}
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
                {result.financials.breakeven_units_monthly < 0
                  ? 'N/A'
                  : `${result.financials.breakeven_units_monthly} ${t.advisor.unitsPerMonth}`}
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Gross margin: {result.financials.gross_margin_pct}%
              </p>
            </div>

            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 p-4 shadow-sm">
              <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                {t.advisor.kpis.subsidy} ({result.financials.govt_subsidy_pct}%)
              </p>
              <p className="mt-1 text-2xl font-bold text-emerald-900 dark:text-emerald-100">
                {formatINR(result.financials.govt_subsidy_inr)}
              </p>
              <p className="mt-1 text-xs text-emerald-800 dark:text-emerald-300">
                {t.advisor.kpis.ownContribution} ({result.financials.own_contribution_pct}%):{' '}
                {formatINR(result.financials.own_contribution_inr)}
              </p>
            </div>

            <div className="rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/40 p-4 shadow-sm">
              <p className="text-xs font-semibold text-amber-900 dark:text-amber-300">
                {t.advisor.kpis.emi}
              </p>
              <p className="mt-1 text-2xl font-bold text-amber-950 dark:text-amber-100">
                {formatINR(result.financials.monthly_emi_inr)}
                <span className="text-sm font-normal">{t.advisor.perMonth}</span>
              </p>
              <p className="mt-1 text-xs text-amber-900 dark:text-amber-300">
                {t.advisor.kpis.surplus}:{' '}
                <strong
                  className={
                    result.financials.net_monthly_surplus_after_emi_inr < 0
                      ? 'text-red-700 dark:text-red-300'
                      : 'text-emerald-800 dark:text-emerald-300'
                  }
                >
                  {formatINR(result.financials.net_monthly_surplus_after_emi_inr)}
                </strong>
              </p>
            </div>
          </div>

          {/* Lock-in note + Mudra Tier */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-sm text-slate-700 dark:text-slate-300">
              <p className="font-semibold text-slate-900 dark:text-white mb-1">
                {t.advisor.kpis.mudraTier}
              </p>
              <p className="text-base font-bold text-emerald-700 dark:text-emerald-400">
                {result.financials.mudra_tier}
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                {result.financials.mudra_note}
              </p>
            </div>
            <div className="rounded-2xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/50 dark:bg-amber-950/30 p-4 text-xs sm:text-sm text-amber-950 dark:text-amber-200">
              <p className="font-semibold mb-1">PMEGP 3-Year Lock-In</p>
              <p>{result.financials.lock_in_note}</p>
              <p className="mt-1.5 font-medium">
                Sanction: {formatINR(result.financials.bank_loan_sanction_inr)} → Effective post lock-in:{' '}
                {formatINR(result.financials.effective_principal_post_lockin_inr)}
              </p>
            </div>
          </div>

          {/* Warm Co-Founder Advice Card with TTS */}
          <section className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {t.advisor.adviceTitle}
              </h3>
              <ListenButton text={result.advice_text} language={result.language} />
            </div>
            <p className="text-base leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-line">
              {result.advice_text}
            </p>

            {result.assumptions.length > 0 && (
              <details className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm">
                <summary className="cursor-pointer font-semibold text-slate-700 dark:text-slate-300">
                  {t.advisor.assumptionsTitle} ({result.assumptions.length})
                </summary>
                <ul className="mt-2 list-disc list-inside space-y-1 text-slate-600 dark:text-slate-400">
                  {result.assumptions.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </details>
            )}

            <div className="pt-2">
              <button
                type="button"
                onClick={() =>
                  onSendToPitch({
                    founderName: '',
                    businessSummary: message.trim(),
                    financials: result.financials,
                    recommendedSchemes: [
                      result.financials.mudra_tier,
                      'PMEGP (Prime Minister Employment Generation Programme)',
                      'Udyam MSME Registration',
                    ],
                  })
                }
                className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold px-5 py-2.5 shadow-sm transition-colors"
              >
                <span>{t.advisor.sendToPitchBtn}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
