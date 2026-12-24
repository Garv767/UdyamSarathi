import { useEffect, useState } from 'react';
import { Calculator, FileText, Landmark, Mail, Phone, ReceiptText } from 'lucide-react';
import { Header } from './components/Header';
import { IdeaStressTestTab } from './components/IdeaStressTestTab';
import { LoanPitchTab } from './components/LoanPitchTab';
import { NotFoundPage } from './components/NotFoundPage';
import { PhotoLedgerTab } from './components/PhotoLedgerTab';
import { SchemesFinderTab } from './components/SchemesFinderTab';
import { fetchHealth } from './lib/api';
import { COPY } from './lib/i18n';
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
  const [activeTab, setActiveTab] = useState<TabId>('advisor');
  const [notFound, setNotFound] = useState<boolean>(() => isUnknownPath());
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('us_theme') === 'dark';
  });
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState(false);
  const [pitchDraft, setPitchDraft] = useState<PitchDraftState | null>(null);
  const [latestFinancials, setLatestFinancials] = useState<FinancialEvaluation | null>(null);
  const [ledgerVersion, setLedgerVersion] = useState(0);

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

  useEffect(() => {
    fetchHealth()
      .then((res) => {
        setHealth(res);
        setHealthError(false);
      })
      .catch(() => {
        setHealthError(true);
      });
  }, []);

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

      {/* Setup Warning Banner when backend is offline or missing API key */}
      {healthError && (
        <div
          role="alert"
          className="no-print border-b border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/60"
        >
          <div className="max-w-6xl mx-auto px-4 py-2.5 text-sm text-red-900 dark:text-red-200">
            <strong>Backend unreachable:</strong> Please check that the{' '}
            <code className="font-mono text-xs bg-red-100 dark:bg-red-900/60 px-1.5 py-0.5 rounded">
              /api
            </code>{' '}
            service is running and try refreshing.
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

      {/* Main Content — keep tabs mounted so inputs, sliders, results & drafts survive switches */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-5 sm:py-6">
        {notFound ? (
          <NotFoundPage onGoHome={handleGoHome} />
        ) : (
          <>
            <div
              className={activeTab === 'advisor' ? 'block' : 'hidden no-print'}
              aria-hidden={activeTab !== 'advisor'}
            >
              <IdeaStressTestTab
                language={language}
                onLanguageChange={setLanguage}
                onSendToPitch={handleSendToPitch}
                onFinancialsUpdate={setLatestFinancials}
              />
            </div>
            <div
              className={activeTab === 'schemes' ? 'block' : 'hidden no-print'}
              aria-hidden={activeTab !== 'schemes'}
            >
              <SchemesFinderTab
                language={language}
                financials={latestFinancials}
              />
            </div>
            <div
              className={activeTab === 'pitch' ? 'block' : 'hidden no-print'}
              aria-hidden={activeTab !== 'pitch'}
            >
              <LoanPitchTab
                language={language}
                draft={pitchDraft}
                ledgerVersion={ledgerVersion}
              />
            </div>
            <div
              className={activeTab === 'ledger' ? 'block' : 'hidden no-print'}
              aria-hidden={activeTab !== 'ledger'}
            >
              <PhotoLedgerTab
                language={language}
                onLedgerChange={() => setLedgerVersion((v) => v + 1)}
              />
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
