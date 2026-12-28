import { Loader2, Mic, MicOff } from 'lucide-react';
import { COPY } from '../lib/i18n';
import type { Language } from '../types/api';

interface MicButtonProps {
  language: Language;
  isListening: boolean;
  isTranscribing?: boolean;
  supported: boolean;
  onClick: () => void;
  compact?: boolean;
}

export function MicButton({
  language,
  isListening,
  isTranscribing = false,
  supported,
  onClick,
  compact = false,
}: MicButtonProps) {
  const t = COPY[language];

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!supported || isTranscribing}
      title={!supported ? t.voice.unsupported : t.voice.tapToSpeak}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
        compact ? 'min-h-[48px] px-4 py-2.5 text-sm' : 'min-h-[56px] px-5 py-3 text-base'
      } ${
        isTranscribing
          ? 'bg-slate-700 text-white'
          : isListening
            ? 'bg-amber-600 text-white mic-listening hover:bg-amber-700'
            : 'bg-emerald-700 text-white hover:bg-emerald-800 shadow-sm'
      }`}
    >
      {isTranscribing ? (
        <>
          <Loader2 className={`${compact ? 'h-4 w-4' : 'h-5 w-5'} animate-spin`} />
          <span>{t.extras.transcribingAudio}</span>
        </>
      ) : isListening ? (
        <>
          <MicOff className={compact ? 'h-4 w-4' : 'h-5 w-5'} />
          <span>{t.voice.listening}</span>
        </>
      ) : (
        <>
          <Mic className={compact ? 'h-4 w-4' : 'h-5 w-5'} />
          <span>{t.voice.tapToSpeak}</span>
        </>
      )}
    </button>
  );
}
