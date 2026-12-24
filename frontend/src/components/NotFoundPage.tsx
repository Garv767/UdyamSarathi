import { ArrowLeft, Compass } from 'lucide-react';

interface NotFoundPageProps {
  onGoHome: () => void;
}

export function NotFoundPage({ onGoHome }: NotFoundPageProps) {
  return (
    <section className="max-w-lg mx-auto my-12 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center shadow-sm space-y-4">
      <div className="mx-auto h-14 w-14 rounded-2xl bg-emerald-100 dark:bg-emerald-950 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
        <Compass className="h-7 w-7" />
      </div>
      <p className="text-sm font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
        404
      </p>
      <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
        Page not found
      </h2>
      <p className="text-sm text-slate-600 dark:text-slate-400">
        The address you opened does not exist in UdyamSarathi. Head back to the main advisor workspace.
      </p>
      <button
        type="button"
        onClick={onGoHome}
        className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold px-5 transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Return to UdyamSarathi</span>
      </button>
    </section>
  );
}
