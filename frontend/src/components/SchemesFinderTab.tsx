import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  ExternalLink,
  Landmark,
  Loader2,
  MessageCircle,
  RotateCcw,
  Search,
  ShieldCheck,
  Square,
} from 'lucide-react';
import { getSpeechErrorMessage, useSpeech } from '../hooks/useSpeech';
import {
  countTotalRedactedPii,
  fetchSchemesCatalog,
  formatINR,
  formatRedactedPiiSummary,
  isSafeHttpsUrl,
  matchSchemes,
} from '../lib/api';
import { COPY } from '../lib/i18n';
import { buildSchemesChecklistWhatsAppUrl } from '../lib/share';
import type {
  FinancialEvaluation,
  Language,
  SchemeMatchResponse,
  SchemeRecord,
} from '../types/api';
import { ListenButton } from './ListenButton';
import { MicButton } from './MicButton';

interface SchemesFinderTabProps {
  language: Language;
  financials?: FinancialEvaluation | null;
}

interface EligibilityPreCheck {
  badge: string;
  tone: 'match' | 'warn' | 'blocker';
  note: string;
}

function evaluateSchemeEligibility(
  scheme: SchemeRecord,
  financials: FinancialEvaluation | null | undefined
): EligibilityPreCheck | null {
  if (!financials) return null;
  const loan = financials.bank_loan_sanction_inr;
  const cost = financials.total_project_cost_inr;
  const annualRevenue = financials.monthly_revenue_inr * 12;

  switch (scheme.scheme_code) {
    case 'PMMY_SHISHU':
      if (loan <= 50000) {
        return {
          badge: 'Eligible Match',
          tone: 'match',
          note: `Sanction ${formatINR(loan)} fits within the ₹50,000 collateral-free Shishu cap (0% fee).`,
        };
      }
      return {
        badge: 'Above Shishu Cap',
        tone: 'blocker',
        note: `Your sanction (${formatINR(loan)}) exceeds ₹50,000 — check Mudra Kishor or Tarun.`,
      };
    case 'PMMY_KISHOR':
      if (loan > 50000 && loan <= 500000) {
        return {
          badge: 'Eligible Match',
          tone: 'match',
          note: `Sanction ${formatINR(loan)} fits Kishor (₹50K–₹5L).`,
        };
      }
      return {
        badge: loan <= 50000 ? 'Use Shishu (0% Fee)' : 'Exceeds ₹5L Cap',
        tone: 'warn',
        note: `Current sanction: ${formatINR(loan)}.`,
      };
    case 'PMMY_TARUN_PLUS':
      if (loan > 1000000 && loan <= 2000000) {
        return {
          badge: 'Blocker Check Required',
          tone: 'warn',
          note: `Tarun Plus (${formatINR(loan)}) strictly requires a prior repaid Tarun loan closure certificate.`,
        };
      }
      if (loan > 500000 && loan <= 1000000) {
        return {
          badge: 'Eligible Match (Tarun)',
          tone: 'match',
          note: `Sanction ${formatINR(loan)} fits standard Tarun (₹5L–₹10L).`,
        };
      }
      return {
        badge: loan > 2000000 ? 'Above ₹20L Mudra Cap' : 'Lower Tier Available',
        tone: loan > 2000000 ? 'blocker' : 'warn',
        note:
          loan > 2000000
            ? `Sanction ${formatINR(loan)} exceeds ₹20L — route via PMEGP + CGTMSE.`
            : `Sanction ${formatINR(loan)} qualifies for a smaller Mudra tier.`,
      };
    case 'PMEGP_NEW_UNIT': {
      const cap = financials.sector === 'service' ? 2000000 : 5000000;
      if (cost > cap) {
        return {
          badge: 'Cap Exceeded Warning',
          tone: 'blocker',
          note: `Project cost ${formatINR(cost)} exceeds PMEGP ${financials.sector} cap (${formatINR(cap)}).`,
        };
      }
      return {
        badge: `${financials.govt_subsidy_pct}% Subsidy Match`,
        tone: 'match',
        note: `Est. subsidy savings: ${formatINR(financials.govt_subsidy_inr)} (${financials.area_type}, ${financials.is_special_category ? 'Special/Women 5% own' : 'General 10% own'}).`,
      };
    }
    case 'UDYAM_FSSAI_COMPLIANCE':
      if (annualRevenue > 1200000) {
        return {
          badge: 'FSSAI State/Basic Check',
          tone: 'warn',
          note: `Projected annual turnover (${formatINR(annualRevenue)}) exceeds the ₹12L FSSAI Basic cap; State License may apply.`,
        };
      }
      return {
        badge: 'Eligible (₹0 Udyam + ₹100 FSSAI)',
        tone: 'match',
        note: `Annual revenue ${formatINR(annualRevenue)} fits FSSAI Basic (< ₹12L/yr).`,
      };
    case 'GST_COMPOSITION_SCHEME':
      return {
        badge: 'Restriction Check',
        tone: 'warn',
        note: 'No inter-state sales & no Input Tax Credit allowed under Composition Scheme.',
      };
    case 'STAND_UP_INDIA':
      if (loan >= 1000000 && loan <= 10000000 && financials.is_special_category) {
        return {
          badge: 'Eligible Match (Greenfield)',
          tone: 'match',
          note: `Sanction ${formatINR(loan)} fits ₹10L–₹1Cr for Women/SC/ST new enterprises.`,
        };
      }
      return {
        badge: loan < 1000000 ? 'Below ₹10L Min' : 'Category Check',
        tone: 'warn',
        note: 'Stand-Up India covers ₹10L–₹1Cr strictly for Women and SC/ST greenfield units.',
      };
    case 'CGTMSE_GUARANTEE':
      return {
        badge: loan > 2000000 ? 'Recommended Guarantee' : 'Optional Collateral Cover',
        tone: 'match',
        note: `Collateral-free bank guarantee up to ₹5 Cr (up to 85%–90% cover for women/SC/ST).`,
      };
    case 'PM_SVANIDHI':
      if (loan <= 50000) {
        return {
          badge: 'Eligible (Street Vendors)',
          tone: 'match',
          note: 'Progressive ₹10K → ₹20K → ₹50K tranches with 7% interest subsidy.',
        };
      }
      return {
        badge: 'Above ₹50K Cap',
        tone: 'blocker',
        note: `Sanction ${formatINR(loan)} exceeds ₹50,000 SVANidhi ceiling — check Mudra Kishor.`,
      };
    default:
      return null;
  }
}

const QUICK_FILTERS = [
  {
    key: 'loans' as const,
    queryByLang: {
      en: 'collateral free Mudra loan Shishu Kishor Tarun Plus',
      hi: 'बिना गारंटी मुद्रा लोन शिशु किशोर तरुण',
      ta: 'பிணையமில்லாத முத்ரா கடன் சிசு கிஷோர் தருண்',
    },
  },
  {
    key: 'subsidies' as const,
    queryByLang: {
      en: 'PMEGP subsidy for rural women new manufacturing unit',
      hi: 'गाँव की महिला के लिए PMEGP सब्सिडी योजना',
      ta: 'கிராமப்புற பெண்களுக்கு PMEGP மானியத் திட்டம்',
    },
  },
  {
    key: 'compliance' as const,
    queryByLang: {
      en: 'free Udyam registration FSSAI food license and GST composition scheme',
      hi: 'उद्यम रजिस्ट्रेशन FSSAI फूड लाइसेंस और GST योजना',
      ta: 'இலவச உத்யம் பதிவு FSSAI உணவு உரிமம் GST திட்டம்',
    },
  },
];

function categoryBadge(cat: SchemeRecord['category']): string {
  if (cat === 'subsidy') {
    return 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950 dark:text-amber-200 dark:border-amber-700';
  }
  if (cat === 'compliance') {
    return 'bg-slate-200 text-slate-900 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600';
  }
  return 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:border-emerald-700';
}

const CHECKLIST_STORAGE_KEY = 'udyamsarathi_checked_docs_v1';

function loadCheckedDocs(): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CHECKLIST_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v === true) out[k] = true;
    }
    return out;
  } catch {
    return {};
  }
}

export function SchemesFinderTab({ language, financials }: SchemesFinderTabProps) {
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

  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [slowNotice, setSlowNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SchemeMatchResponse | null>(null);
  const [checkedDocs, setCheckedDocs] = useState<Record<string, boolean>>(loadCheckedDocs);

  useEffect(() => {
    try {
      window.localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(checkedDocs));
    } catch {
      // Ignore storage quota / private-mode errors
    }
  }, [checkedDocs]);

  useEffect(() => {
    if (!loading) {
      setSlowNotice(false);
      return;
    }
    const timer = window.setTimeout(() => setSlowNotice(true), 3000);
    return () => window.clearTimeout(timer);
  }, [loading]);

  const runSearch = async (searchText: string) => {
    if (!searchText.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await matchSchemes({
        query: searchText.trim(),
        language,
        top_k: 3,
      });
      setResult(res);
    } catch (err) {
      // Offline / rural 4G fallback: read service-worker cached /api/schemes/catalog
      try {
        const catalog = await fetchSchemesCatalog();
        const terms = searchText
          .toLowerCase()
          .split(/\s+/)
          .filter((w) => w.length >= 2);
        const scored = catalog.schemes
          .map((scheme) => {
            const hay = `${scheme.scheme_name} ${scheme.category} ${scheme.target_segment} ${scheme.summary_en} ${scheme.summary_hi} ${scheme.summary_ta}`.toLowerCase();
            const hits = terms.reduce((acc, term) => acc + (hay.includes(term) ? 1 : 0), 0);
            return { scheme, hits };
          })
          .sort((a, b) => b.hits - a.hits)
          .slice(0, 3)
          .map((x) => x.scheme);
        const checklist = Array.from(
          new Set(scored.flatMap((s) => s.documents_required))
        );
        setResult({
          schemes: scored,
          grounded_answer: t.extras.schemes.offlineCacheNotice,
          checklist,
          retrieval_mode: 'keyword_fallback',
          pii_redacted_counts: { aadhaar: 0, pan: 0, phone: 0 },
        });
      } catch {
        setError(err instanceof Error ? err.message : 'Scheme lookup failed');
      }
    } finally {
      setLoading(false);
    }
  };

  const toggleDoc = (doc: string) => {
    setCheckedDocs((prev) => ({ ...prev, [doc]: !prev[doc] }));
  };

  const getLocalizedSummary = (scheme: SchemeRecord): string => {
    if (language === 'hi') return scheme.summary_hi;
    if (language === 'ta') return scheme.summary_ta;
    return scheme.summary_en;
  };

  const totalRedacted = countTotalRedactedPii(result?.pii_redacted_counts);
  const redactedSummary = formatRedactedPiiSummary(result?.pii_redacted_counts);

  const readyDocsCount = result
    ? result.checklist.filter((doc) => checkedDocs[doc]).length
    : 0;

  return (
    <div className="space-y-6">
      {/* Search Card */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Landmark className="h-6 w-6 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>{t.schemes.title}</span>
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {t.schemes.subtitle}
            </p>
          </div>
          <ListenButton
            text={`${t.schemes.title}. ${t.schemes.subtitle}`}
            language={language}
            label={t.extras.readInstructions}
          />
        </div>

        {/* Quick Filter Chips */}
        <div className="flex flex-wrap gap-2">
          {QUICK_FILTERS.map((filter) => (
            <button
              key={filter.key}
              type="button"
              onClick={() => {
                const q = filter.queryByLang[language];
                setQuery(q);
                void runSearch(q);
              }}
              className="min-h-[44px] px-4 rounded-full border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-sm font-semibold text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors"
            >
              {t.schemes.filters[filter.key]}
            </button>
          ))}
        </div>

        {/* Input row */}
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void runSearch(query);
            }}
            placeholder={t.schemes.placeholder}
            className="flex-1 min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 text-base text-slate-900 dark:text-slate-100"
          />
          <MicButton
            language={language}
            isListening={isListening}
            isTranscribing={isTranscribing}
            supported={speechSupported}
            compact
            onClick={() =>
              startListening((transcript) => {
                setQuery(transcript);
                void runSearch(transcript);
              })
            }
          />
          <button
            type="button"
            onClick={() => void runSearch(query)}
            disabled={loading || !query.trim()}
            className="min-h-[48px] px-5 inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold text-sm transition-colors"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{slowNotice ? 'Waking up advisor...' : t.schemes.searching}</span>
              </>
            ) : (
              <>
                <Search className="h-4 w-4" />
                <span>{t.schemes.searchBtn}</span>
              </>
            )}
          </button>
        </div>

        {speechBannerMsg && (
          <p
            role="alert"
            className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2"
          >
            {speechBannerMsg}
          </p>
        )}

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
          {totalRedacted > 0 && (
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 px-3 py-1 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
              <span>PII Redacted ({redactedSummary})</span>
            </div>
          )}

          {/* Grounded Guidance Card */}
          <section className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/40 p-4 sm:p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  {t.schemes.guidanceTitle}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {t.schemes.retrievalLabel}:{' '}
                  <code className="font-mono bg-white/70 dark:bg-slate-900 px-1.5 py-0.5 rounded">
                    {result.retrieval_mode}
                  </code>
                </p>
              </div>
              <ListenButton text={result.grounded_answer} language={language} />
            </div>
            <p className="text-base leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-line">
              {result.grounded_answer}
            </p>
          </section>

          {/* Cited Scheme Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {result.schemes.map((scheme) => {
              const safePortal = isSafeHttpsUrl(scheme.official_portal);
              const preCheck = evaluateSchemeEligibility(scheme, financials);
              return (
                <article
                  key={scheme.scheme_code}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <span
                        className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${categoryBadge(
                          scheme.category
                        )}`}
                      >
                        {scheme.category}
                      </span>
                      {scheme.max_limit_inr !== null && (
                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                          {t.schemes.maxLimit}: {formatINR(scheme.max_limit_inr)}
                        </span>
                      )}
                    </div>
                    {preCheck && (
                      <div
                        className={`rounded-xl border px-3 py-2 text-xs space-y-0.5 ${
                          preCheck.tone === 'match'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-200'
                            : preCheck.tone === 'blocker'
                              ? 'bg-red-50 border-red-200 text-red-900 dark:bg-red-950/50 dark:border-red-800 dark:text-red-200'
                              : 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/50 dark:border-amber-800 dark:text-amber-200'
                        }`}
                      >
                        <p className="font-bold flex items-center gap-1">
                          {preCheck.tone === 'match' ? (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span>{preCheck.badge}</span>
                        </p>
                        <p>{preCheck.note}</p>
                      </div>
                    )}
                    <h4 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                      {scheme.scheme_name}
                    </h4>
                    <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                      {getLocalizedSummary(scheme)}
                    </p>
                  </div>

                  {safePortal && (
                    <a
                      href={scheme.official_portal}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-700 dark:border-emerald-500 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 font-semibold text-sm px-4 transition-colors"
                    >
                      <span>{t.schemes.portalLink}</span>
                      <ExternalLink className="h-4 w-4 shrink-0" />
                    </a>
                  )}
                </article>
              );
            })}
          </div>

          <div className="flex flex-wrap justify-end">
            <a
              href={buildSchemesChecklistWhatsAppUrl(
                result.schemes,
                result.checklist,
                checkedDocs
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-emerald-700 dark:border-emerald-500 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 px-4 text-sm font-semibold transition-colors"
            >
              <MessageCircle className="h-4 w-4" />
              <span>{t.extras.shareChecklistWhatsApp}</span>
            </a>
          </div>

          {/* Interactive Document Checklist */}
          {result.checklist.length > 0 && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  {t.schemes.checklistTitle}
                </h3>
                <div className="flex items-center gap-2">
                  {readyDocsCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setCheckedDocs({})}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-3 text-xs font-semibold text-slate-700 dark:text-slate-300 transition-colors"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{t.schemes.clearChecklist}</span>
                    </button>
                  )}
                  <span className="text-xs font-semibold rounded-full bg-emerald-100 dark:bg-emerald-950 px-2.5 py-1 text-emerald-900 dark:text-emerald-200">
                    {readyDocsCount} / {result.checklist.length} {t.extras.schemes.docsReady}
                  </span>
                </div>
              </div>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {result.checklist.map((doc) => {
                  const checked = Boolean(checkedDocs[doc]);
                  return (
                    <li key={doc}>
                      <button
                        type="button"
                        onClick={() => toggleDoc(doc)}
                        className={`w-full min-h-[48px] text-left flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-colors ${
                          checked
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-900 dark:bg-emerald-950/50 dark:border-emerald-700 dark:text-emerald-200 line-through'
                            : 'bg-slate-50 border-slate-200 text-slate-800 dark:bg-slate-950 dark:border-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {checked ? (
                          <CheckSquare className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                        ) : (
                          <Square className="h-5 w-5 shrink-0 text-slate-400" />
                        )}
                        <span>{doc}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
