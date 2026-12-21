import { Square, Volume2 } from 'lucide-react';
import { useSpeech } from '../hooks/useSpeech';
import { COPY } from '../lib/i18n';
import type { Language } from '../types/api';

interface ListenButtonProps {
  text: string;
  language: Language;
  className?: string;
}

export function ListenButton({ text, language, className = '' }: ListenButtonProps) {
  const { ttsSupported, isSpeaking, speak } = useSpeech(language);
  const t = COPY[language];

  if (!ttsSupported || !text.trim()) {
    return null;
  }

  return (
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
          <span>{t.voice.listen}</span>
        </>
      )}
    </button>
  );
}
