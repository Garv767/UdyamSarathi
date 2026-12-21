import { useCallback, useEffect, useRef, useState } from 'react';
import type { Language } from '../types/api';

const LOCALE_MAP: Record<Language, string> = {
  hi: 'hi-IN',
  ta: 'ta-IN',
  en: 'en-IN',
};

interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [index: number]: {
        transcript: string;
      };
    };
  };
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstanceLike;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function useSpeech(language: Language) {
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const speechSupported = Boolean(getSpeechRecognitionCtor());
  const ttsSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const stopListening = useCallback(() => {
    recognitionRef.current?.stop();
    setIsListening(false);
  }, []);

  const startListening = useCallback(
    (onTranscript: (text: string) => void) => {
      setSpeechError(null);
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setSpeechError('unsupported');
        return;
      }

      if (isListening) {
        stopListening();
        return;
      }

      const recognition = new Ctor();
      recognition.lang = LOCALE_MAP[language];
      recognition.interimResults = false;
      recognition.continuous = false;

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i += 1) {
          combined += event.results[i][0]?.transcript ?? '';
        }
        const trimmed = combined.trim();
        if (trimmed) {
          onTranscript(trimmed);
        }
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        if (event.error !== 'no-speech' && event.error !== 'aborted') {
          setSpeechError(event.error);
        }
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      try {
        setIsListening(true);
        recognition.start();
      } catch {
        setIsListening(false);
        setSpeechError('start_failed');
      }
    },
    [language, isListening, stopListening]
  );

  const stopSpeaking = useCallback(() => {
    if (ttsSupported) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, [ttsSupported]);

  const speak = useCallback(
    (text: string, overrideLang?: Language) => {
      if (!ttsSupported || !text.trim()) return;

      if (isSpeaking) {
        stopSpeaking();
        return;
      }

      window.speechSynthesis.cancel();
      const targetLocale = LOCALE_MAP[overrideLang ?? language];
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = targetLocale;
      utterance.rate = 0.96;

      const voices = window.speechSynthesis.getVoices();
      const langPrefix = targetLocale.split('-')[0].toLowerCase();
      const exactMatch = voices.find(
        (v) => v.lang.toLowerCase() === targetLocale.toLowerCase()
      );
      const prefixMatch = voices.find((v) =>
        v.lang.toLowerCase().startsWith(langPrefix)
      );
      if (exactMatch ?? prefixMatch) {
        utterance.voice = exactMatch ?? prefixMatch ?? null;
      }

      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);

      setIsSpeaking(true);
      window.speechSynthesis.speak(utterance);
    },
    [language, isSpeaking, stopSpeaking, ttsSupported]
  );

  return {
    speechSupported,
    ttsSupported,
    isListening,
    isSpeaking,
    speechError,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  };
}
