import { useState } from 'react';
import {
  Calculator,
  FileText,
  Landmark,
  Menu,
  Moon,
  ReceiptText,
  ShieldCheck,
  Sun,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { COPY } from '../lib/i18n';
import type { HealthResponse, Language, TabId } from '../types/api';

interface HeaderProps {
  language: Language;
  onLanguageChange: (lang: Language) => void;
  activeTab: TabId;
  onTabChange: (tab: TabId) => void;
  onLogoClick: () => void;
  darkMode: boolean;
  onToggleTheme: () => void;
  health: HealthResponse | null;
  healthError: boolean;
  isOnline?: boolean;
}

const LANGUAGES: Array<{ code: Language; label: string }> = [
  { code: 'hi', label: 'हिंदी' },
  { code: 'ta', label: 'தமிழ்' },
  { code: 'en', label: 'English' },
];

export function Header({
  language,
  onLanguageChange,
  activeTab,
  onTabChange,
  onLogoClick,
  darkMode,
  onToggleTheme,
  health,
  healthError,
  isOnline = true,
}: HeaderProps) {
  const t = COPY[language];
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems: Array<{ id: TabId; label: string; icon: typeof Calculator }> = [
    { id: 'advisor', label: t.tabs.advisor, icon: Calculator },
    { id: 'schemes', label: t.tabs.schemes, icon: Landmark },
    { id: 'pitch', label: t.tabs.pitch, icon: FileText },
    { id: 'ledger', label: t.tabs.ledger, icon: ReceiptText },
  ];

  return (
    <header className="no-print border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur sticky top-0 z-30">
      <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
        {/* Clickable Brand + Status */}
        <button
          type="button"
          onClick={() => {
            onLogoClick();
            setMobileMenuOpen(false);
          }}
          className="flex items-center gap-3 text-left rounded-xl p-1 -m-1 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors min-w-0"
          aria-label="Go to UdyamSarathi home"
        >
          <div className="h-11 w-11 rounded-xl bg-emerald-700 text-white flex items-center justify-center font-bold text-xl shadow-sm shrink-0">
            उ
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
                UdyamSarathi
              </h1>
              {isOnline && health && !healthError ? (
                <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
                  <Wifi className="h-3 w-3" />
                  {health.db_mode === 'postgres' ? t.dbPostgres : t.dbFallback}
                </span>
              ) : (
                <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-950/70 border border-amber-200 dark:border-amber-800 px-2 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300">
                  <WifiOff className="h-3 w-3" />
                  {t.offlineLabel}
                </span>
              )}
              {health?.demo_mode && !health.llm_configured && (
                <span className="hidden sm:inline-flex items-center rounded-full bg-amber-100 dark:bg-amber-900/60 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
                  {t.demoModeBadge}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 truncate max-w-[200px] sm:max-w-none">
              {t.brandTagline}
            </p>
          </div>
        </button>

        {/* Desktop controls */}
        <div className="hidden md:flex items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label="Language switcher"
            className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-1 gap-1"
          >
            {LANGUAGES.map((lang) => {
              const active = language === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => onLanguageChange(lang.code)}
                  className={`min-h-[40px] px-3 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-emerald-700 text-white shadow-sm'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
                  }`}
                >
                  {lang.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={darkMode ? t.lightMode : t.darkMode}
            className="min-h-[48px] px-3.5 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            {darkMode ? (
              <>
                <Sun className="h-4 w-4 text-amber-400" />
                <span>{t.lightMode}</span>
              </>
            ) : (
              <>
                <Moon className="h-4 w-4 text-slate-600" />
                <span>{t.darkMode}</span>
              </>
            )}
          </button>
        </div>

        {/* Mobile menu button */}
        <div className="flex md:hidden items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={darkMode ? t.lightMode : t.darkMode}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            {darkMode ? <Sun className="h-5 w-5 text-amber-400" /> : <Moon className="h-5 w-5" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenuOpen}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Quick Mobile Language Bar (always visible on phones) */}
      <div className="md:hidden px-4 pb-2.5 flex items-center gap-1.5">
        {LANGUAGES.map((lang) => {
          const active = language === lang.code;
          return (
            <button
              key={lang.code}
              type="button"
              onClick={() => onLanguageChange(lang.code)}
              className={`flex-1 min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                active
                  ? 'bg-emerald-700 text-white shadow-sm'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {lang.label}
            </button>
          );
        })}
      </div>

      {/* Mobile Dropdown Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 space-y-2 shadow-lg">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onTabChange(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full min-h-[48px] px-4 rounded-xl flex items-center gap-3 text-sm font-semibold transition-colors ${
                  active
                    ? 'bg-emerald-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
          <div className="pt-1 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            {isOnline && health && !healthError ? (
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                <Wifi className="h-3.5 w-3.5" />
                {health.db_mode === 'postgres' ? t.dbPostgres : t.dbFallback}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium">
                <WifiOff className="h-3.5 w-3.5" />
                {t.offlineLabel}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Privacy micro-bar */}
      <div className="bg-emerald-50 dark:bg-emerald-950/40 border-t border-emerald-100 dark:border-emerald-900/50">
        <div className="max-w-6xl mx-auto px-4 py-1.5 flex items-center gap-2 text-xs text-emerald-900 dark:text-emerald-200">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
          <span className="truncate">{t.privacyBadge}</span>
        </div>
      </div>
    </header>
  );
}
