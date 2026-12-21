import { useState } from 'react';
import {
  CheckSquare,
  ExternalLink,
  Landmark,
  Loader2,
  Search,
  Square,
} from 'lucide-react';
import { useSpeech } from '../hooks/useSpeech';
import { formatINR, matchSchemes } from '../lib/api';
import { COPY } from '../lib/i18n';
import type { Language, SchemeMatchResponse, SchemeRecord } from '../types/api';
import { ListenButton } from './ListenButton';
import { MicButton } from './MicButton';

interface SchemesFinderTabProps {
  language: Language;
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

export function SchemesFinderTab({ language }: SchemesFinderTabProps) {
  const t = COPY[language];
  const { speechSupported, isListening, startListening } = useSpeech(language);

  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SchemeMatchResponse | null>(null);
  const [checkedDocs, setCheckedDocs] = useState<Record<string, boolean>>({});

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
      setError(err instanceof Error ? err.message : 'Scheme lookup failed');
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

  return (
    <div className="space-y-6">
      {/* Search Card */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-sm space-y-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Landmark className="h-6 w-6 text-emerald-700 dark:text-emerald-400" />
            {t.schemes.title}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.schemes.subtitle}
          </p>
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
                <span>{t.schemes.searching}</span>
              </>
            ) : (
              <>
                <Search className="h-4 w-4" />
                <span>{t.schemes.searchBtn}</span>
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
          {/* Grounded Guidance Card */}
          <section className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/40 p-5 sm:p-6 space-y-3">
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
            {result.schemes.map((scheme) => (
              <article
                key={scheme.scheme_code}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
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
                  <h4 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                    {scheme.scheme_name}
                  </h4>
                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {getLocalizedSummary(scheme)}
                  </p>
                </div>

                <a
                  href={scheme.official_portal}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-700 dark:border-emerald-500 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 font-semibold text-sm px-4 transition-colors"
                >
                  <span>{t.schemes.portalLink}</span>
                  <ExternalLink className="h-4 w-4" />
                </a>
              </article>
            ))}
          </div>

          {/* Interactive Document Checklist */}
          {result.checklist.length > 0 && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-3">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {t.schemes.checklistTitle}
              </h3>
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
