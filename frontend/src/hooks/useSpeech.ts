import { useCallback, useEffect, useRef, useState } from 'react';
import { transcribeAudio } from '../lib/api';
import type { UIStrings } from '../lib/i18n';
import { logTelemetry } from '../lib/telemetry';
import type { Language } from '../types/api';

const LOCALE_MAP: Record<Language, string> = {
  hi: 'hi-IN',
  ta: 'ta-IN',
  en: 'en-IN',
};

const SPEECH_ERROR_KEY_MAP: Record<string, keyof UIStrings['voice']> = {
  unsupported: 'unsupported',
  'not-allowed': 'permissionDenied',
  'service-not-allowed': 'permissionDenied',
  'audio-capture': 'micNotFound',
  network: 'networkError',
  'no-speech': 'noSpeech',
  'synthesis-failed': 'ttsFailed',
  'synthesis-unavailable': 'ttsFailed',
  'language-unavailable': 'ttsFailed',
  'voice-unavailable': 'ttsFailed',
  'text-too-long': 'ttsFailed',
};

export function getSpeechErrorMessage(
  voiceStrings: UIStrings['voice'],
  errorCode: string | null
): string | null {
  if (!errorCode) return null;
  const key = SPEECH_ERROR_KEY_MAP[errorCode] ?? 'speechFailed';
  return voiceStrings[key];
}

interface SpeechRecognitionEventLike {
  resultIndex?: number;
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
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const prevLanguageRef = useRef<Language>(language);

  const webSpeechSupported = Boolean(getSpeechRecognitionCtor());
  const audioFallbackSupported = hasMediaRecorderSupport();
  const speechSupported = webSpeechSupported || audioFallbackSupported;
  const ttsSupported =
    typeof window !== 'undefined' && Boolean(window.speechSynthesis);

  useEffect(() => {
    const synth =
      typeof window !== 'undefined' ? window.speechSynthesis : undefined;
    if (!synth) return;
    const syncVoices = () => {
      setVoices(synth.getVoices?.() ?? []);
    };
    syncVoices();
    synth.addEventListener?.('voiceschanged', syncVoices);
    return () => {
      synth.removeEventListener?.('voiceschanged', syncVoices);
    };
  }, [ttsSupported]);

  useEffect(() => {
    if (recognitionRef.current) {
      recognitionRef.current.lang = LOCALE_MAP[language];
    }
    if (prevLanguageRef.current !== language) {
      prevLanguageRef.current = language;
      if (ttsSupported) {
        window.speechSynthesis.cancel();
      }
      setIsSpeaking(false);
    }
  }, [language, ttsSupported]);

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
            const message = err instanceof Error ? err.message : 'audio_failed';
            setSpeechError(message);
            logTelemetry({
              event_type: 'speech_error',
              scope: 'media_recorder_fallback',
              language,
              message,
              metadata: { code: 'audio_failed', locale: LOCALE_MAP[language] },
            });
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
      } catch (err) {
        setIsListening(false);
        setSpeechError('unsupported');
        logTelemetry({
          event_type: 'speech_error',
          scope: 'media_recorder_fallback',
          language,
          message: err instanceof Error ? err.message : 'MediaRecorder fallback failed',
          metadata: { code: 'unsupported', locale: LOCALE_MAP[language] },
        });
      }
    },
    [language]
  );

  const clearSpeechErrors = useCallback(() => {
    setSpeechError(null);
    setTtsError(null);
  }, []);

  const startListening = useCallback(
    (onTranscript: (text: string) => void, onInterim?: (text: string) => void) => {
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
        logTelemetry({
          event_type: 'speech_error',
          scope: 'speech_recognition',
          language,
          message: 'SpeechRecognition API is unsupported in this browser',
          metadata: { code: 'unsupported', locale: LOCALE_MAP[language] },
        });
        return;
      }

      const recognition = new Ctor();
      recognition.lang = LOCALE_MAP[language];
      recognition.interimResults = Boolean(onInterim);
      recognition.continuous = false;

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        const startIdx =
          typeof event.resultIndex === 'number' && event.resultIndex >= 0
            ? event.resultIndex
            : 0;
        let finalCombined = '';
        let interimCombined = '';
        for (let i = startIdx; i < event.results.length; i += 1) {
          const item = event.results[i];
          const chunk = item?.[0]?.transcript?.trim() ?? '';
          if (!chunk) continue;
          if (item.isFinal === false) {
            interimCombined += (interimCombined ? ' ' : '') + chunk;
          } else {
            finalCombined += (finalCombined ? ' ' : '') + chunk;
          }
        }
        if (interimCombined && onInterim) {
          onInterim(interimCombined);
        }
        if (finalCombined) {
          onTranscript(finalCombined);
        }
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        const code = event?.error || 'unknown';
        if (code !== 'aborted') {
          setSpeechError(code);
          logTelemetry({
            event_type: 'speech_error',
            scope: 'speech_recognition',
            language,
            message: `Speech recognition error: ${code}`,
            metadata: { code, locale: LOCALE_MAP[language] },
          });
        }
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      try {
        setIsListening(true);
        recognition.start();
      } catch (err) {
        setIsListening(false);
        setSpeechError('start_failed');
        logTelemetry({
          event_type: 'speech_error',
          scope: 'speech_recognition',
          language,
          message: err instanceof Error ? err.message : 'Failed to start SpeechRecognition',
          metadata: { code: 'start_failed', locale: LOCALE_MAP[language] },
        });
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
      setTtsError(null);
      if (!text.trim()) return;
      const targetLang = overrideLang ?? language;
      const targetLocale = LOCALE_MAP[targetLang];

      if (!ttsSupported || typeof SpeechSynthesisUtterance === 'undefined') {
        setTtsError('unsupported');
        logTelemetry({
          event_type: 'tts_error',
          scope: 'speech_synthesis',
          language: targetLang,
          message: 'SpeechSynthesis API is unavailable in this browser',
          metadata: { code: 'unsupported', locale: targetLocale },
        });
        return;
      }

      if (isSpeaking) {
        stopSpeaking();
        return;
      }

      try {
        window.speechSynthesis.cancel();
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
        utterance.onerror = (event: Event & { error?: string }) => {
          setIsSpeaking(false);
          const code = event?.error || 'synthesis-failed';
          if (code === 'interrupted' || code === 'canceled') return;
          setTtsError(code);
          logTelemetry({
            event_type: 'tts_error',
            scope: 'speech_synthesis',
            language: targetLang,
            message: `Speech synthesis failed: ${code}`,
            metadata: { code, locale: targetLocale },
          });
        };

        setIsSpeaking(true);
        window.speechSynthesis.speak(utterance);
      } catch (err) {
        setIsSpeaking(false);
        setTtsError('synthesis-failed');
        logTelemetry({
          event_type: 'tts_error',
          scope: 'speech_synthesis',
          language: targetLang,
          message: err instanceof Error ? err.message : 'Speech synthesis call threw',
          metadata: { code: 'synthesis-failed', locale: targetLocale },
        });
      }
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
    ttsError,
    clearSpeechErrors,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  };
}
