import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { COPY } from '../lib/i18n';
import { logTelemetry } from '../lib/telemetry';
import type { Language } from '../types/api';

interface ErrorBoundaryProps {
  children: ReactNode;
  language: Language;
  scope: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Unexpected application error',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    logTelemetry({
      event_type: 'react_error_boundary',
      scope: this.props.scope,
      language: this.props.language,
      message: error.message || 'Unhandled React render error',
      metadata: {
        componentStack: (info.componentStack ?? '').slice(0, 300),
        stack: (error.stack ?? '').slice(0, 400),
      },
    });
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
    this.props.onReset?.();
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const t = COPY[this.props.language].errorBoundary;
    return (
      <div
        role="alert"
        className="rounded-2xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/60 p-6 shadow-sm space-y-3"
      >
        <div className="flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-red-700 dark:text-red-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h3 className="text-base font-bold text-red-900 dark:text-red-100">
              {t.title}
            </h3>
            <p className="text-sm text-red-800 dark:text-red-200">{t.subtitle}</p>
            {this.state.errorMessage && (
              <p className="text-xs font-mono text-red-700 dark:text-red-300 break-words">
                {this.state.errorMessage}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={this.handleRetry}
          className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl bg-red-700 hover:bg-red-800 text-white text-sm font-semibold transition-colors"
        >
          <RotateCcw className="h-4 w-4" />
          <span>{t.retryBtn}</span>
        </button>
      </div>
    );
  }
}
