import { Square, Volume2 } from 'lucide-react';
import { getSpeechErrorMessage, useSpeech } from '../hooks/useSpeech';
import { COPY } from '../lib/i18n';
import type { Language } from '../types/api';

interface ListenButtonProps {
  text: string;
  language: Language;
  label?: string;
  className?: string;
}

export function ListenButton({
  text,
  language,
  label,
  className = '',
}: ListenButtonProps) {
  const { ttsSupported, hasMatchingVoice, isSpeaking, ttsError, speak } = useSpeech(language);
  const t = COPY[language];
  const ttsErrorMessage = getSpeechErrorMessage(t.voice, ttsError);

  if (!ttsSupported || !text.trim()) {
    return null;
  }

  return (
    <div className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={() => speak(text, language)}
        className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
          isSpeaking
            ? 'bg-amber-600 hover:bg-amber-700 text-white'
            : 'bg-emerald-700 hover:bg-emerald-800 text-white'
        } ${className}`}
      >
        {isSpeaking ? (
          <>
            <Square className="h-4 w-4 fill-current" />
            <span>{t.voice.stop}</span>
          </>
        ) : (
          <>
            <Volume2 className="h-4 w-4" />
            <span>{label ?? t.voice.listen}</span>
          </>
        )}
      </button>
      {!hasMatchingVoice && language !== 'en' && (
        <span className="text-[11px] text-amber-800 dark:text-amber-300">
          No {language === 'hi' ? 'Hindi' : 'Tamil'} system voice found — browser default used.
        </span>
      )}
      {ttsErrorMessage && (
        <span
          role="alert"
          className="text-[11px] text-red-700 dark:text-red-300"
        >
          {ttsErrorMessage}
        </span>
      )}
    </div>
  );
}
