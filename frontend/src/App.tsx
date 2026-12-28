import { useCallback, useEffect, useRef, useState } from 'react';
import { Calculator, FileText, Landmark, Mail, Phone, ReceiptText, RefreshCw, WifiOff } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { IdeaStressTestTab } from './components/IdeaStressTestTab';
import { LoanPitchTab } from './components/LoanPitchTab';
import { NotFoundPage } from './components/NotFoundPage';
import { PhotoLedgerTab } from './components/PhotoLedgerTab';
import { SchemesFinderTab } from './components/SchemesFinderTab';
import { fetchHealth } from './lib/api';
import { COPY } from './lib/i18n';
import { logTelemetry } from './lib/telemetry';
import type {
  FinancialEvaluation,
  HealthResponse,
  Language,
  PitchDraftState,
  TabId,
} from './types/api';

function isUnknownPath(): boolean {
  if (typeof window === 'undefined') return false;
  const p = window.location.pathname;
  return p !== '/' && p !== '/index.html';
}

export function App() {
  const [language, setLanguage] = useState<Language>('hi');
  const [activeTab, setActiveTab] = useState<TabId>(() => {
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('shop')) {
      return 'ledger';
    }
    return 'advisor';
  });
  const [notFound, setNotFound] = useState<boolean>(() => isUnknownPath());
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('us_theme') === 'dark';
  });
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState(false);
  const [retryingHealth, setRetryingHealth] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );
  const [pitchDraft, setPitchDraft] = useState<PitchDraftState | null>(null);
  const [latestFinancials, setLatestFinancials] = useState<FinancialEvaluation | null>(null);
  const [ledgerVersion, setLedgerVersion] = useState(0);
  const languageRef = useRef<Language>(language);
  languageRef.current = language;

  const t = COPY[language];

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('us_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('us_theme', 'light');
    }
  }, [darkMode]);

  // Dynamic page title per route / active tab / language
  useEffect(() => {
    if (notFound) {
      document.title = '404 — Page Not Found | UdyamSarathi';
      return;
    }
    const label = t.tabs[activeTab];
    document.title = `${label} | UdyamSarathi`;
  }, [activeTab, notFound, t]);

  useEffect(() => {
    const onPopState = () => setNotFound(isUnknownPath());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const checkHealth = useCallback(() => {
    setRetryingHealth(true);
    return fetchHealth()
      .then((res) => {
        setHealth(res);
        setHealthError(false);
      })
      .catch(() => {
        setHealthError(true);
      })
      .finally(() => {
        setRetryingHealth(false);
      });
  }, []);

  useEffect(() => {
    void checkHealth();
  }, [checkHealth]);

  useEffect(() => {
    const onOffline = () => {
      setIsOnline(false);
      logTelemetry({
        event_type: 'network_dropout',
        scope: 'browser_network',
        language: languageRef.current,
        message: 'Network connection lost (offline event)',
        metadata: { online: false },
      });
    };
    const onOnline = () => {
      setIsOnline(true);
      logTelemetry({
        event_type: 'network_restored',
        scope: 'browser_network',
        language: languageRef.current,
        message: 'Network connection restored (online event)',
        metadata: { online: true },
      });
      void checkHealth();
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [checkHealth]);

  const tabs: Array<{ id: TabId; label: string; icon: typeof Calculator }> = [
    { id: 'advisor', label: t.tabs.advisor, icon: Calculator },
    { id: 'schemes', label: t.tabs.schemes, icon: Landmark },
    { id: 'pitch', label: t.tabs.pitch, icon: FileText },
    { id: 'ledger', label: t.tabs.ledger, icon: ReceiptText },
  ];

  const handleGoHome = () => {
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    setNotFound(false);
    setActiveTab('advisor');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSendToPitch = (draft: PitchDraftState) => {
    setPitchDraft(draft);
    setNotFound(false);
    setActiveTab('pitch');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const currentYear = new Date().getFullYear();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-x-hidden">
      <Header
        language={language}
        onLanguageChange={setLanguage}
        activeTab={activeTab}
        onTabChange={(tab) => {
          setNotFound(false);
          setActiveTab(tab);
        }}
        onLogoClick={handleGoHome}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((prev) => !prev)}
        health={health}
        healthError={healthError}
        isOnline={isOnline}
      />

      {/* Desktop Primary Tab Navigation (mobile uses hamburger drawer in Header) */}
      {!notFound && (
        <nav
          aria-label="Primary features"
          className="no-print hidden md:block border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
        >
          <div className="max-w-6xl mx-auto px-4 py-2 flex gap-2">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[48px] px-4 rounded-xl inline-flex items-center gap-2 text-sm font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-emerald-700 text-white shadow-sm'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-emerald-50 dark:hover:bg-slate-700'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Network Dropout Banner */}
      {!isOnline && (
        <div
          role="alert"
          className="no-print border-b border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/70"
        >
          <div className="max-w-6xl mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm text-amber-950 dark:text-amber-200">
            <span className="inline-flex items-center gap-2">
              <WifiOff className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              <span>{t.network.offlineBanner}</span>
            </span>
            <button
              type="button"
              onClick={() => void checkHealth()}
              disabled={retryingHealth}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-800 hover:bg-amber-900 disabled:opacity-60 text-white px-3 py-1 text-xs font-semibold transition-colors"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${retryingHealth ? 'animate-spin' : ''}`} />
              <span>{retryingHealth ? t.network.retrying : t.network.retryBtn}</span>
            </button>
          </div>
        </div>
      )}

      {/* Setup Warning Banner when backend is offline or missing API key */}
      {isOnline && healthError && (
        <div
          role="alert"
          className="no-print border-b border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/60"
        >
          <div className="max-w-6xl mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm text-red-900 dark:text-red-200">
            <span>
              <strong>Backend unreachable:</strong> Please check that the{' '}
              <code className="font-mono text-xs bg-red-100 dark:bg-red-900/60 px-1.5 py-0.5 rounded">
                /api
              </code>{' '}
              service is running and try refreshing.
            </span>
            <button
              type="button"
              onClick={() => void checkHealth()}
              disabled={retryingHealth}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-800 hover:bg-red-900 disabled:opacity-60 text-white px-3 py-1 text-xs font-semibold transition-colors"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${retryingHealth ? 'animate-spin' : ''}`} />
              <span>{retryingHealth ? t.network.retrying : t.network.retryBtn}</span>
            </button>
          </div>
        </div>
      )}

      {health && !healthError && !health.llm_configured && !health.demo_mode && (
        <div
          role="alert"
          className="no-print border-b border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60"
        >
          <div className="max-w-6xl mx-auto px-4 py-2.5 text-sm text-amber-950 dark:text-amber-200">
            <strong>AI setup required:</strong>{' '}
            <code className="font-mono text-xs bg-amber-100 dark:bg-amber-900/60 px-1.5 py-0.5 rounded">
              GEMINI_API_KEY
            </code>{' '}
            is not configured in the backend environment (
            <code className="font-mono text-xs bg-amber-100 dark:bg-amber-900/60 px-1.5 py-0.5 rounded">
              backend/.env
            </code>{' '}
            locally or deployment settings). Add your key — or set{' '}
            <code className="font-mono text-xs bg-amber-100 dark:bg-amber-900/60 px-1.5 py-0.5 rounded">
              DEMO_MODE=true
            </code>{' '}
            for offline previews. (Schemes &amp; Licenses search already works offline.)
          </div>
        </div>
      )}

      {/* Guided 3-Step Visual Onboarding Strip (great for low-digital-literacy founders) */}
      {!notFound && (
        <div className="no-print max-w-6xl w-full mx-auto px-4 pt-4">
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            {[
              { id: 'advisor' as const, title: t.extras.steps.step1Title, desc: t.extras.steps.step1Desc },
              { id: 'schemes' as const, title: t.extras.steps.step2Title, desc: t.extras.steps.step2Desc },
              { id: 'pitch' as const, title: t.extras.steps.step3Title, desc: t.extras.steps.step3Desc },
            ].map((step) => {
              const isCurrent = activeTab === step.id;
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => setActiveTab(step.id)}
                  className={`text-left rounded-xl border px-3 py-2 sm:px-4 sm:py-2.5 transition-colors ${
                    isCurrent
                      ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-950 dark:text-emerald-100'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-emerald-400'
                  }`}
                >
                  <p className="text-[11px] sm:text-xs font-bold leading-tight truncate">
                    {step.title}
                  </p>
                  <p className="hidden sm:block text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {step.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Content — keep tabs mounted so inputs, sliders, results & drafts survive switches */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-5 sm:py-6">
        {notFound ? (
          <ErrorBoundary language={language} scope="not-found">
            <NotFoundPage onGoHome={handleGoHome} />
          </ErrorBoundary>
        ) : (
          <>
            <div
              className={activeTab === 'advisor' ? 'block' : 'hidden no-print'}
              aria-hidden={activeTab !== 'advisor'}
            >
              <ErrorBoundary language={language} scope="tab-advisor">
                <IdeaStressTestTab
                  language={language}
                  onLanguageChange={setLanguage}
                  onSendToPitch={handleSendToPitch}
                  onFinancialsUpdate={setLatestFinancials}
                />
              </ErrorBoundary>
            </div>
            <div
              className={activeTab === 'schemes' ? 'block' : 'hidden no-print'}
              aria-hidden={activeTab !== 'schemes'}
            >
              <ErrorBoundary language={language} scope="tab-schemes">
                <SchemesFinderTab
                  language={language}
                  financials={latestFinancials}
                />
              </ErrorBoundary>
            </div>
            <div
              className={activeTab === 'pitch' ? 'block' : 'hidden no-print'}
              aria-hidden={activeTab !== 'pitch'}
            >
              <ErrorBoundary language={language} scope="tab-pitch">
                <LoanPitchTab
                  language={language}
                  draft={pitchDraft}
                  ledgerVersion={ledgerVersion}
                />
              </ErrorBoundary>
            </div>
            <div
              className={activeTab === 'ledger' ? 'block' : 'hidden no-print'}
              aria-hidden={activeTab !== 'ledger'}
            >
              <ErrorBoundary language={language} scope="tab-ledger">
                <PhotoLedgerTab
                  language={language}
                  onLedgerChange={() => setLedgerVersion((v) => v + 1)}
                />
              </ErrorBoundary>
            </div>
          </>
        )}
      </main>

      {/* Footer with dynamic copyright, official helpline, email, and GitHub link */}
      <footer className="no-print border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 mt-8">
        <div className="max-w-6xl mx-auto px-4 py-5 text-xs text-slate-600 dark:text-slate-400 space-y-3">
          <p>{t.disclaimer}</p>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <p className="font-medium text-slate-700 dark:text-slate-300">
              © {currentYear} UdyamSarathi · GHCI 27 Founder&apos;s Edge
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <a
                href="tel:18001806763"
                className="inline-flex items-center gap-1.5 text-emerald-800 dark:text-emerald-400 hover:underline font-medium"
              >
                <Phone className="h-3.5 w-3.5" />
                <span>MSME Helpline: 1800-180-6763</span>
              </a>
              <a
                href="mailto:shreya.roy1818@gmail.com"
                className="inline-flex items-center gap-1.5 text-emerald-800 dark:text-emerald-400 hover:underline font-medium"
              >
                <Mail className="h-3.5 w-3.5" />
                <span>shreya.roy1818@gmail.com</span>
              </a>
              <a
                href="https://github.com/shreya-roy1/UdyamSarathi"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-400 hover:underline font-medium"
              >
                GitHub
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
