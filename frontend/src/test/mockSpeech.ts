export interface MockVoiceSpec {
  lang: string;
  name: string;
  voiceURI?: string;
}

interface RecognitionResultEntry {
  isFinal: boolean;
  0: { transcript: string };
  length: number;
}

export class MockSpeechRecognition {
  static instances: MockSpeechRecognition[] = [];

  lang = 'en-IN';
  interimResults = false;
  continuous = false;
  started = false;
  stopped = false;
  aborted = false;

  onresult: ((event: { resultIndex: number; results: RecognitionResultEntry[] }) => void) | null =
    null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;

  private resultsBuffer: RecognitionResultEntry[] = [];

  constructor() {
    MockSpeechRecognition.instances.push(this);
  }

  static get latest(): MockSpeechRecognition | undefined {
    return MockSpeechRecognition.instances[MockSpeechRecognition.instances.length - 1];
  }

  static reset(): void {
    MockSpeechRecognition.instances = [];
  }

  start(): void {
    this.started = true;
    this.stopped = false;
  }

  stop(): void {
    this.stopped = true;
    this.onend?.();
  }

  abort(): void {
    this.aborted = true;
    this.onend?.();
  }

  emitChunk(transcript: string, isFinal = true): void {
    const entry: RecognitionResultEntry = {
      isFinal,
      0: { transcript },
      length: 1,
    };
    const resultIndex = this.resultsBuffer.length;
    this.resultsBuffer = [...this.resultsBuffer, entry];
    this.onresult?.({
      resultIndex,
      results: this.resultsBuffer,
    });
    if (isFinal && !this.continuous) {
      this.stopped = true;
      this.onend?.();
    }
  }

  emitInterimThenFinal(interimChunks: string[], finalTranscript: string): void {
    const idx = this.resultsBuffer.length;
    for (const chunk of interimChunks) {
      const interimEntry: RecognitionResultEntry = {
        isFinal: false,
        0: { transcript: chunk },
        length: 1,
      };
      this.onresult?.({
        resultIndex: idx,
        results: [...this.resultsBuffer, interimEntry],
      });
    }
    this.emitChunk(finalTranscript, true);
  }

  emitError(error: string): void {
    this.onerror?.({ error });
    this.stopped = true;
    this.onend?.();
  }
}

export class MockSpeechSynthesisUtterance {
  text: string;
  lang = 'en-IN';
  rate = 1;
  voice: SpeechSynthesisVoice | null = null;
  onstart: ((event: Event) => void) | null = null;
  onend: ((event: Event) => void) | null = null;
  onerror: ((event: Event & { error?: string }) => void) | null = null;

  constructor(text: string) {
    this.text = text;
  }
}

export class MockSpeechSynthesis {
  spokenUtterances: MockSpeechSynthesisUtterance[] = [];
  cancelledCount = 0;
  private voices: SpeechSynthesisVoice[];
  private voiceListeners = new Set<() => void>();
  private autoComplete: boolean;

  constructor(options?: { voices?: MockVoiceSpec[]; autoComplete?: boolean }) {
    const specs = options?.voices ?? [
      { lang: 'hi-IN', name: 'Google हिन्दी' },
      { lang: 'ta-IN', name: 'Google தமிழ்' },
      { lang: 'en-IN', name: 'Google English India' },
    ];
    this.voices = specs.map((spec) => ({
      lang: spec.lang,
      name: spec.name,
      voiceURI: spec.voiceURI ?? spec.name,
      default: spec.lang === 'en-IN',
      localService: true,
    })) as SpeechSynthesisVoice[];
    this.autoComplete = options?.autoComplete ?? false;
  }

  getVoices(): SpeechSynthesisVoice[] {
    return this.voices;
  }

  setVoices(specs: MockVoiceSpec[]): void {
    this.voices = specs.map((spec) => ({
      lang: spec.lang,
      name: spec.name,
      voiceURI: spec.voiceURI ?? spec.name,
      default: spec.lang === 'en-IN',
      localService: true,
    })) as SpeechSynthesisVoice[];
    for (const listener of this.voiceListeners) {
      listener();
    }
  }

  addEventListener(type: string, listener: () => void): void {
    if (type === 'voiceschanged') {
      this.voiceListeners.add(listener);
    }
  }

  removeEventListener(type: string, listener: () => void): void {
    if (type === 'voiceschanged') {
      this.voiceListeners.delete(listener);
    }
  }

  speak(utterance: MockSpeechSynthesisUtterance): void {
    this.spokenUtterances.push(utterance);
    utterance.onstart?.(new Event('start'));
    if (this.autoComplete) {
      utterance.onend?.(new Event('end'));
    }
  }

  cancel(): void {
    this.cancelledCount += 1;
  }

  completeLatest(): void {
    const latest = this.spokenUtterances[this.spokenUtterances.length - 1];
    latest?.onend?.(new Event('end'));
  }

  failLatest(errorCode = 'synthesis-failed'): void {
    const latest = this.spokenUtterances[this.spokenUtterances.length - 1];
    if (!latest) return;
    const event = Object.assign(new Event('error'), { error: errorCode });
    latest.onerror?.(event);
  }
}

export function installMockSpeechEnv(options?: {
  voices?: MockVoiceSpec[];
  autoCompleteTts?: boolean;
}) {
  MockSpeechRecognition.reset();
  const synthesis = new MockSpeechSynthesis({
    voices: options?.voices,
    autoComplete: options?.autoCompleteTts,
  });

  const w = window as unknown as Record<string, unknown>;
  const origSR = w.SpeechRecognition;
  const origWebkitSR = w.webkitSpeechRecognition;
  const origSynth = w.speechSynthesis;
  const origUtterance = w.SpeechSynthesisUtterance;
  const g = globalThis as unknown as Record<string, unknown>;
  const origGlobalUtterance = g.SpeechSynthesisUtterance;

  w.SpeechRecognition = MockSpeechRecognition;
  w.webkitSpeechRecognition = MockSpeechRecognition;
  Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    writable: true,
    value: synthesis,
  });
  w.SpeechSynthesisUtterance = MockSpeechSynthesisUtterance;
  g.SpeechSynthesisUtterance = MockSpeechSynthesisUtterance;

  return {
    synthesis,
    cleanup: () => {
      if (origSR === undefined) delete w.SpeechRecognition;
      else w.SpeechRecognition = origSR;

      if (origWebkitSR === undefined) delete w.webkitSpeechRecognition;
      else w.webkitSpeechRecognition = origWebkitSR;

      if (origSynth === undefined) delete w.speechSynthesis;
      else {
        Object.defineProperty(window, 'speechSynthesis', {
          configurable: true,
          writable: true,
          value: origSynth,
        });
      }

      if (origUtterance === undefined) delete w.SpeechSynthesisUtterance;
      else w.SpeechSynthesisUtterance = origUtterance;

      if (origGlobalUtterance === undefined) delete g.SpeechSynthesisUtterance;
      else g.SpeechSynthesisUtterance = origGlobalUtterance;
    },
  };
}
