import { useCallback, useEffect, useRef, useState } from 'react';
import { transcribeAudio } from '../lib/api';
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

function hasMediaRecorderSupport(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  );
}

function findBestVoice(voices: SpeechSynthesisVoice[], locale: string): SpeechSynthesisVoice | null {
  const exact = voices.find((v) => v.lang.toLowerCase() === locale.toLowerCase());
  if (exact) return exact;
  const prefix = locale.split('-')[0].toLowerCase();
  return voices.find((v) => v.lang.toLowerCase().startsWith(prefix)) ?? null;
}

export function useSpeech(language: Language) {
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  const webSpeechSupported = Boolean(getSpeechRecognitionCtor());
  const audioFallbackSupported = hasMediaRecorderSupport();
  const speechSupported = webSpeechSupported || audioFallbackSupported;
  const ttsSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    if (!ttsSupported) return;
    const syncVoices = () => {
      setVoices(window.speechSynthesis.getVoices());
    };
    syncVoices();
    window.speechSynthesis.addEventListener('voiceschanged', syncVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', syncVoices);
    };
  }, [ttsSupported]);

  useEffect(() => {
    if (recognitionRef.current) {
      recognitionRef.current.lang = LOCALE_MAP[language];
    }
    if (ttsSupported && isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
    }
  }, [language, ttsSupported, isSpeaking]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
      if (mediaRecorderRef.current?.state === 'recording') {
        mediaRecorderRef.current.stop();
      }
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const hasMatchingVoice =
    voices.length === 0 || Boolean(findBestVoice(voices, LOCALE_MAP[language]));

  const stopListening = useCallback(() => {
    recognitionRef.current?.stop();
    if (mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
    setIsListening(false);
  }, []);

  const startMediaRecorderFallback = useCallback(
    async (onTranscript: (text: string) => void) => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;
        const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : '';
        const recorder = mime
          ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 32000 })
          : new MediaRecorder(stream);
        const chunks: BlobPart[] = [];

        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunks.push(ev.data);
        };
        recorder.onstop = async () => {
          setIsListening(false);
          stream.getTracks().forEach((track) => track.stop());
          mediaStreamRef.current = null;
          const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
          if (blob.size === 0) return;
          setIsTranscribing(true);
          try {
            const res = await transcribeAudio(blob, language);
            if (res.transcript.trim()) {
              onTranscript(res.transcript.trim());
            }
          } catch (err) {
            setSpeechError(err instanceof Error ? err.message : 'audio_failed');
          } finally {
            setIsTranscribing(false);
          }
        };

        mediaRecorderRef.current = recorder;
        setIsListening(true);
        recorder.start();
        // Auto-stop after 12s to keep clip tiny & fast for Gemini Flash
        window.setTimeout(() => {
          if (recorder.state === 'recording') recorder.stop();
        }, 12000);
      } catch {
        setIsListening(false);
        setSpeechError('unsupported');
      }
    },
    [language]
  );

  const startListening = useCallback(
    (onTranscript: (text: string) => void) => {
      setSpeechError(null);
      if (isListening) {
        stopListening();
        return;
      }

      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        if (hasMediaRecorderSupport()) {
          void startMediaRecorderFallback(onTranscript);
          return;
        }
        setSpeechError('unsupported');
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
    [language, isListening, stopListening, startMediaRecorderFallback]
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

      const available =
        voices.length > 0 ? voices : window.speechSynthesis.getVoices();
      const matched = findBestVoice(available, targetLocale);
      if (matched) {
        utterance.voice = matched;
      }

      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);

      setIsSpeaking(true);
      window.speechSynthesis.speak(utterance);
    },
    [language, isSpeaking, stopSpeaking, ttsSupported, voices]
  );

  return {
    speechSupported,
    ttsSupported,
    usingAudioFallback: !webSpeechSupported && audioFallbackSupported,
    hasMatchingVoice,
    isListening,
    isTranscribing,
    isSpeaking,
    speechError,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  };
}
