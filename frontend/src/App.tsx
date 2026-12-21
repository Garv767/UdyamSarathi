import { useEffect, useState } from 'react';
import { Calculator, FileText, Landmark, ReceiptText } from 'lucide-react';
import { Header } from './components/Header';
import { IdeaStressTestTab } from './components/IdeaStressTestTab';
import { LoanPitchTab } from './components/LoanPitchTab';
import { PhotoLedgerTab } from './components/PhotoLedgerTab';
import { SchemesFinderTab } from './components/SchemesFinderTab';
import { fetchHealth } from './lib/api';
import { COPY } from './lib/i18n';
import type { HealthResponse, Language, PitchDraftState, TabId } from './types/api';

export function App() {
  const [language, setLanguage] = useState<Language>('hi');
  const [activeTab, setActiveTab] = useState<TabId>('advisor');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('us_theme') === 'dark';
  });
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState(false);
  const [pitchDraft, setPitchDraft] = useState<PitchDraftState | null>(null);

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

  const t = COPY[language];

  const tabs: Array<{ id: TabId; label: string; icon: typeof Calculator }> = [
    { id: 'advisor', label: t.tabs.advisor, icon: Calculator },
    { id: 'schemes', label: t.tabs.schemes, icon: Landmark },
    { id: 'pitch', label: t.tabs.pitch, icon: FileText },
    { id: 'ledger', label: t.tabs.ledger, icon: ReceiptText },
  ];

  const handleSendToPitch = (draft: PitchDraftState) => {
    setPitchDraft(draft);
    setActiveTab('pitch');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Header
        language={language}
        onLanguageChange={setLanguage}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((prev) => !prev)}
        health={health}
        healthError={healthError}
      />

      {/* Primary Tab Navigation */}
      <nav
        aria-label="Primary features"
        className="no-print border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
      >
        <div className="max-w-6xl mx-auto px-4 py-2 flex gap-2 overflow-x-auto">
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

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-6">
        {activeTab === 'advisor' && (
          <IdeaStressTestTab
            language={language}
            onLanguageChange={setLanguage}
            onSendToPitch={handleSendToPitch}
          />
        )}
        {activeTab === 'schemes' && <SchemesFinderTab language={language} />}
        {activeTab === 'pitch' && (
          <LoanPitchTab language={language} draft={pitchDraft} />
        )}
        {activeTab === 'ledger' && <PhotoLedgerTab language={language} />}
      </main>

      {/* Footer Disclaimer */}
      <footer className="no-print border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 mt-8">
        <div className="max-w-6xl mx-auto px-4 py-4 text-xs text-slate-600 dark:text-slate-400 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <p>{t.disclaimer}</p>
          <span className="font-semibold text-emerald-800 dark:text-emerald-400 shrink-0">
            GHCI 27 • Founder&apos;s Edge
          </span>
        </div>
      </footer>
    </div>
  );
}

export default App;
