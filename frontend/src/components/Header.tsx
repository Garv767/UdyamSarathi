import { Moon, ShieldCheck, Sun, Wifi, WifiOff } from 'lucide-react';
import { COPY } from '../lib/i18n';
import type { HealthResponse, Language } from '../types/api';

interface HeaderProps {
  language: Language;
  onLanguageChange: (lang: Language) => void;
  darkMode: boolean;
  onToggleTheme: () => void;
  health: HealthResponse | null;
  healthError: boolean;
}

const LANGUAGES: Array<{ code: Language; label: string }> = [
  { code: 'hi', label: 'हिंदी (Hindi)' },
  { code: 'ta', label: 'தமிழ் (Tamil)' },
  { code: 'en', label: 'English' },
];

export function Header({
  language,
  onLanguageChange,
  darkMode,
  onToggleTheme,
  health,
  healthError,
}: HeaderProps) {
  const t = COPY[language];

  return (
    <header className="no-print border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur sticky top-0 z-30">
      <div className="max-w-6xl mx-auto px-4 py-3 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        {/* Brand + Status */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-emerald-700 text-white flex items-center justify-center font-bold text-xl shadow-sm shrink-0">
              उ
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                  UdyamSarathi
                </h1>
                {health && !healthError ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
                    <Wifi className="h-3 w-3" />
                    {health.db_mode === 'postgres' ? t.dbPostgres : t.dbFallback}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-950/70 border border-amber-200 dark:border-amber-800 px-2 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300">
                    <WifiOff className="h-3 w-3" />
                    {t.offlineLabel}
                  </span>
                )}
                {health?.demo_mode && !health.llm_configured && (
                  <span className="inline-flex items-center rounded-full bg-amber-100 dark:bg-amber-900/60 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
                    {t.demoModeBadge}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {t.brandTagline}
              </p>
            </div>
          </div>

          {/* Mobile theme toggle */}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={darkMode ? t.lightMode : t.darkMode}
            className="md:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            {darkMode ? <Sun className="h-5 w-5 text-amber-400" /> : <Moon className="h-5 w-5" />}
          </button>
        </div>

        {/* Language switcher + Desktop Theme Toggle */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Language switcher"
            className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-1 gap-1 w-full sm:w-auto"
          >
            {LANGUAGES.map((lang) => {
              const active = language === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => onLanguageChange(lang.code)}
                  className={`flex-1 sm:flex-initial min-h-[40px] px-3 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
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
            className="hidden md:inline-flex min-h-[48px] px-3.5 items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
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
      </div>

      {/* Privacy micro-bar */}
      <div className="bg-emerald-50 dark:bg-emerald-950/40 border-t border-emerald-100 dark:border-emerald-900/50">
        <div className="max-w-6xl mx-auto px-4 py-1.5 flex items-center gap-2 text-xs text-emerald-900 dark:text-emerald-200">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
          <span>{t.privacyBadge}</span>
        </div>
      </div>
    </header>
  );
}
