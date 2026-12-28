import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  Loader2,
  MessageCircle,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { getSpeechErrorMessage, useSpeech } from '../hooks/useSpeech';
import {
  countTotalRedactedPii,
  formatINR,
  formatRedactedPiiSummary,
  recalculateStressTest,
  runStressTest,
} from '../lib/api';
import { COPY, SAMPLE_PERSONAS } from '../lib/i18n';
import { buildStressTestWhatsAppUrl } from '../lib/share';
import type {
  FinancialEvaluation,
  Language,
  PitchDraftState,
  StressTestResponse,
  UnitEconomicsInput,
} from '../types/api';
import { ListenButton } from './ListenButton';
import { MicButton } from './MicButton';
import { PmgepLockInChart } from './PmgepLockInChart';
import { ViabilityGauge } from './ViabilityGauge';
import { WhatIfSliders } from './WhatIfSliders';

interface IdeaStressTestTabProps {
  language: Language;
  onLanguageChange: (lang: Language) => void;
  onSendToPitch: (draft: PitchDraftState) => void;
  onFinancialsUpdate?: (financials: FinancialEvaluation) => void;
}

const FATAL_FLAW_DEMO_TEXT =
  'I want to make packed snacks in a village. Machine costs ₹1,00,000, monthly rent ₹12,000. I plan to sell 500 packs at ₹50 each, but raw material and packaging cost ₹60 per pack.';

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
  onFinancialsUpdate,
}: IdeaStressTestTabProps) {
  const t = COPY[language];
  const {
    speechSupported,
    isListening,
    isTranscribing,
    speechError,
    startListening,
  } = useSpeech(language);
  const speechBannerMsg = getSpeechErrorMessage(
    t.voice,
    speechError ?? (!speechSupported ? 'unsupported' : null)
  );

  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [recalculating, setRecalculating] = useState(false);
  const [refreshingAdvice, setRefreshingAdvice] = useState(false);
  const [slowNotice, setSlowNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [baseline, setBaseline] = useState<StressTestResponse | null>(null);
  const [result, setResult] = useState<StressTestResponse | null>(null);
  const [scenarioInputs, setScenarioInputs] = useState<UnitEconomicsInput | null>(null);

  const debounceRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const calcSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
      }
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (result?.financials && onFinancialsUpdate) {
      onFinancialsUpdate(result.financials);
    }
  }, [result, onFinancialsUpdate]);

  useEffect(() => {
    if (!loading) {
      setSlowNotice(false);
      return;
    }
    const timer = window.setTimeout(() => setSlowNotice(true), 3000);
    return () => window.clearTimeout(timer);
  }, [loading]);

  const clearPendingRecalc = () => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    abortRef.current?.abort();
    abortRef.current = null;
    calcSeqRef.current += 1;
    setRecalculating(false);
  };

  const handleAnalyze = async (
    overrideMsg?: string,
    overrideLang?: Language,
    overrides?: Record<string, unknown>
  ) => {
    const text = (overrideMsg ?? message).trim();
    if (!text) return;
    clearPendingRecalc();
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await runStressTest({
        message: text,
        language: overrideLang ?? language,
        overrides,
      });
      setBaseline(res);
      setResult(res);
      setScenarioInputs(res.extracted_inputs);
      setSuccessMsg('Viability check complete — financial metrics calculated deterministically in Python.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleScenarioChange = (nextInputs: UnitEconomicsInput) => {
    setScenarioInputs(nextInputs);
    setError(null);

    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
    }
    abortRef.current?.abort();

    const seq = ++calcSeqRef.current;
    setRecalculating(true);
    debounceRef.current = window.setTimeout(() => {
      const controller = new AbortController();
      abortRef.current = controller;
      recalculateStressTest(
        { inputs: nextInputs, language, refresh_advice: false },
        controller.signal
      )
        .then((res) => {
          if (calcSeqRef.current !== seq) return;
          setResult((prev) =>
            prev
              ? {
                  ...prev,
                  extracted_inputs: res.extracted_inputs,
                  financials: res.financials,
                }
              : prev
          );
        })
        .catch((err) => {
          if (controller.signal.aborted || calcSeqRef.current !== seq) return;
          setError(err instanceof Error ? err.message : 'Recalculation failed');
        })
        .finally(() => {
          if (calcSeqRef.current === seq) {
            setRecalculating(false);
          }
        });
    }, 150);
  };

  const handleResetScenario = () => {
    if (!baseline) return;
    clearPendingRecalc();
    setError(null);
    setScenarioInputs(baseline.extracted_inputs);
    setResult(baseline);
  };

  const handleRefreshAdvice = async () => {
    if (!scenarioInputs || !result) return;
    clearPendingRecalc();
    setRefreshingAdvice(true);
    setError(null);
    try {
      const res = await recalculateStressTest({
        inputs: scenarioInputs,
        language,
        message: message.trim(),
        assumptions: result.assumptions,
        refresh_advice: true,
      });
      setResult((prev) =>
        prev
          ? {
              ...prev,
              extracted_inputs: res.extracted_inputs,
              financials: res.financials,
              language: res.language,
              advice_text: res.advice_text ?? prev.advice_text,
            }
          : prev
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not refresh advice');
    } finally {
      setRefreshingAdvice(false);
    }
  };

  const isScenarioModified = Boolean(
    baseline &&
      scenarioInputs &&
      (Object.keys(baseline.extracted_inputs) as Array<keyof UnitEconomicsInput>).some(
        (key) => baseline.extracted_inputs[key] !== scenarioInputs[key]
      )
  );

  const handlePersonaClick = (persona: (typeof SAMPLE_PERSONAS)[number]) => {
    onLanguageChange(persona.language);
    setMessage(persona.text);
    setError(null);
    setSuccessMsg(null);
  };

  const handleTestFatalFlaw = () => {
    onLanguageChange('en');
    setMessage(FATAL_FLAW_DEMO_TEXT);
    void handleAnalyze(FATAL_FLAW_DEMO_TEXT, 'en', {
      capex_inr: 100000,
      monthly_fixed_cost_inr: 12000,
      unit_selling_price_inr: 50,
      unit_variable_cost_inr: 60,
      expected_monthly_units: 500,
    });
  };

  const totalRedacted = countTotalRedactedPii(result?.pii_redacted_counts);
  const redactedSummary = formatRedactedPiiSummary(result?.pii_redacted_counts);

  return (
    <div className="space-y-6">
      {/* Input Card */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Calculator className="h-6 w-6 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>{t.advisor.title}</span>
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {t.advisor.subtitle}
            </p>
          </div>
          <ListenButton
            text={`${t.advisor.title}. ${t.advisor.subtitle}`}
            language={language}
            label={t.extras.readInstructions}
          />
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
            <button
              type="button"
              onClick={handleTestFatalFlaw}
              disabled={loading}
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-sm font-medium text-red-900 dark:text-red-200 hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors disabled:opacity-50"
            >
              <ShieldAlert className="h-3.5 w-3.5 inline mr-1.5" />
              {t.extras.testLosingIdea}
            </button>
          </div>
        </div>

        {/* Text Area + Voice Controls */}
        <textarea
          rows={4}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={t.advisor.inputPlaceholder}
          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-500"
        />

        {speechBannerMsg && (
          <p
            role="alert"
            className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2"
          >
            {speechBannerMsg}
          </p>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          <MicButton
            language={language}
            isListening={isListening}
            isTranscribing={isTranscribing}
            supported={speechSupported}
            onClick={() =>
              startListening((transcript) => {
                setMessage((prev) => (prev ? `${prev} ${transcript}` : transcript));
              })
            }
          />
          <button
            type="button"
            onClick={() => void handleAnalyze()}
            disabled={loading || !message.trim()}
            className="flex-1 min-h-[56px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-base px-6 shadow-sm transition-colors"
          >
            {loading ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin shrink-0" />
                <span>
                  {slowNotice ? t.extras.wakingAdvisor : t.advisor.analyzing}
                </span>
              </>
            ) : (
              <>
                <Calculator className="h-5 w-5 shrink-0" />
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

        {successMsg && !error && (
          <div
            role="status"
            className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-4 py-2.5 text-sm font-medium text-emerald-900 dark:text-emerald-200 flex items-center gap-2"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            <span>{successMsg}</span>
          </div>
        )}
      </section>

      {/* Results */}
      {result && (
        <div className="space-y-5">
          {/* Responsible AI / Trust Badges */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 px-3 py-1 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
              {t.extras.mathVerifiedBadge}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
              {totalRedacted > 0
                ? `PII Redacted (${redactedSummary})`
                : t.extras.piiProtectedBadge}
            </span>
          </div>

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

          {/* Deterministic KPI Grid with live Baseline vs What-If deltas */}
          {(() => {
            const baseFin = baseline?.financials;
            const deltaCost = isScenarioModified && baseFin ? result.financials.total_project_cost_inr - baseFin.total_project_cost_inr : 0;
            const deltaBe = isScenarioModified && baseFin && result.financials.breakeven_units_monthly >= 0 && baseFin.breakeven_units_monthly >= 0 ? result.financials.breakeven_units_monthly - baseFin.breakeven_units_monthly : 0;
            const deltaSub = isScenarioModified && baseFin ? result.financials.govt_subsidy_inr - baseFin.govt_subsidy_inr : 0;
            const deltaSurplus = isScenarioModified && baseFin ? result.financials.net_monthly_surplus_after_emi_inr - baseFin.net_monthly_surplus_after_emi_inr : 0;

            return (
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
              {deltaCost !== 0 && (
                <p className={`mt-1 text-xs font-semibold ${deltaCost < 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                  {deltaCost > 0 ? '+' : ''}{formatINR(deltaCost)} {t.extras.gauge.vsBaseline}
                </p>
              )}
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
                {result.financials.gross_margin_pct}%
              </p>
              {deltaBe !== 0 && (
                <p className={`mt-1 text-xs font-semibold ${deltaBe < 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                  {deltaBe > 0 ? '+' : ''}{deltaBe} {t.advisor.unitsPerMonth} {t.extras.gauge.vsBaseline}
                </p>
              )}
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
              {deltaSub !== 0 && (
                <p className={`mt-1 text-xs font-semibold ${deltaSub > 0 ? 'text-emerald-800 dark:text-emerald-300' : 'text-amber-800 dark:text-amber-300'}`}>
                  {deltaSub > 0 ? '+' : ''}{formatINR(deltaSub)} {t.extras.gauge.vsBaseline}
                </p>
              )}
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
              {deltaSurplus !== 0 && (
                <p className={`mt-1 text-xs font-semibold ${deltaSurplus > 0 ? 'text-emerald-800 dark:text-emerald-300' : 'text-red-700 dark:text-red-300'}`}>
                  {deltaSurplus > 0 ? '+' : ''}{formatINR(deltaSurplus)} {t.extras.gauge.vsBaseline}
                </p>
              )}
            </div>
          </div>
            );
          })()}

          {/* Pure SVG Live Break-Even & Cash-Flow Gauge */}
          <ViabilityGauge financials={result.financials} language={language} />

          {/* What-If Interactive Sliders */}
          {baseline && scenarioInputs && (
            <WhatIfSliders
              language={language}
              inputs={scenarioInputs}
              baselineInputs={baseline.extracted_inputs}
              recalculating={recalculating}
              refreshingAdvice={refreshingAdvice}
              isModified={isScenarioModified}
              onChange={handleScenarioChange}
              onReset={handleResetScenario}
              onRefreshAdvice={() => void handleRefreshAdvice()}
            />
          )}

          {/* 3-Year PMEGP Lock-In SVG Timeline + Mudra Tier */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <PmgepLockInChart financials={result.financials} language={language} />
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 text-sm text-slate-700 dark:text-slate-300 flex flex-col justify-center gap-1.5">
              <p className="font-semibold text-slate-900 dark:text-white">
                {t.advisor.kpis.mudraTier}
              </p>
              <p className="text-lg font-bold text-emerald-700 dark:text-emerald-400">
                {result.financials.mudra_tier}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {result.financials.mudra_note}
              </p>
              <p className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                {result.financials.lock_in_note}
              </p>
            </div>
          </div>

          {/* Warm Co-Founder Advice Card with TTS */}
          <section className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-sm space-y-4">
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

            <div className="pt-2 flex flex-wrap gap-3">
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
                className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold px-5 py-2.5 shadow-sm transition-colors"
              >
                <span>{t.advisor.sendToPitchBtn}</span>
                <ArrowRight className="h-4 w-4" />
              </button>

              <a
                href={buildStressTestWhatsAppUrl(result.financials, message)}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-700 dark:border-emerald-500 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 font-semibold px-5 py-2.5 transition-colors"
              >
                <MessageCircle className="h-4 w-4" />
                <span>{t.extras.shareWhatsApp}</span>
              </a>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
