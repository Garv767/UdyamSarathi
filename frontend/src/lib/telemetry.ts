import type {
  ClientTelemetryPayload,
  Language,
  TelemetryEventType,
} from '../types/api';

export interface TelemetryRecord {
  id: string;
  timestamp: string;
  event_type: TelemetryEventType;
  message: string;
  scope: string;
  language: Language;
  metadata: Record<string, unknown>;
}

const STORAGE_KEY = 'udyamsarathi_telemetry_v1';
const MAX_EVENTS = 50;
const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

let memoryBuffer: TelemetryRecord[] = [];
let sendToServer = import.meta.env.MODE !== 'test';
const listeners = new Set<(events: TelemetryRecord[]) => void>();

export function configureTelemetry(options: { sendToServer?: boolean }): void {
  if (typeof options.sendToServer === 'boolean') {
    sendToServer = options.sendToServer;
  }
}

export function scrubPII(raw: string): string {
  return raw
    .replace(/\bUDYAM-[A-Za-z]{2}-\d{2}-\d{7}\b/gi, '[REDACTED_UDYAM]')
    .replace(
      /\b\d{2}[A-Za-z]{5}\d{4}[A-Za-z][1-9A-Za-z]Z[0-9A-Za-z]\b/g,
      '[REDACTED_GSTIN]'
    )
    .replace(/\b[A-Za-z]{5}\d{4}[A-Za-z]\b/g, '[REDACTED_PAN]')
    .replace(/\b\d{4}[-\s]?\d{4}[-\s]?\d{4}\b/g, '[REDACTED_AADHAAR]')
    .replace(/(?:\+91[-\s]?)?\b[6-9]\d{9}\b/g, '[REDACTED_PHONE]')
    .replace(/\b[A-Za-z]{4}0[A-Za-z0-9]{6}\b/g, '[REDACTED_IFSC]')
    .replace(
      /\b[A-Za-z0-9._-]{2,}@(?:oksbi|okaxis|okicici|okhdfcbank|ybl|ibl|axl|paytm|upi|apl|pingpay)\b/gi,
      '[REDACTED_UPI]'
    )
    .replace(
      /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
      '[REDACTED_EMAIL]'
    );
}

function scrubValue(value: unknown, depth = 0): unknown {
  if (depth > 3) return '[TRUNCATED]';
  if (typeof value === 'string') {
    return scrubPII(value).slice(0, 240);
  }
  if (typeof value === 'number' || typeof value === 'boolean' || value == null) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 10).map((item) => scrubValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === 'stack' && typeof v === 'string') {
        clean[k] = scrubPII(v).slice(0, 400);
      } else {
        clean[k] = scrubValue(v, depth + 1);
      }
    }
    return clean;
  }
  return String(value).slice(0, 120);
}

function loadFromStorage(): TelemetryRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-MAX_EVENTS) : [];
  } catch {
    return [];
  }
}

function persist(events: TelemetryRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(events.slice(-MAX_EVENTS)));
  } catch {
    // ignore storage quota errors
  }
}

function notify(): void {
  const snapshot = getTelemetryEvents();
  for (const listener of listeners) {
    try {
      listener(snapshot);
    } catch {
      // ignore subscriber failure
    }
  }
}

export function getTelemetryEvents(): TelemetryRecord[] {
  if (memoryBuffer.length === 0) {
    memoryBuffer = loadFromStorage();
  }
  return [...memoryBuffer];
}

export function clearTelemetryEvents(): void {
  memoryBuffer = [];
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  notify();
}

export function subscribeTelemetry(
  listener: (events: TelemetryRecord[]) => void
): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function dispatchRemote(payload: ClientTelemetryPayload): void {
  if (!sendToServer) return;
  if (payload.event_type === 'network_dropout') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  if (typeof fetch !== 'function') return;

  try {
    void Promise.resolve(
      fetch(`${API_BASE}/api/telemetry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true,
      })
    ).catch(() => {
      // telemetry transport must never throw or disrupt UX
    });
  } catch {
    // ignore synchronous URL/fetch construction errors
  }
}

export function logTelemetry(input: ClientTelemetryPayload): TelemetryRecord {
  const cleanMessage = scrubPII(input.message || 'unknown_event').slice(0, 500) || 'unknown_event';
  const cleanScope = scrubPII(input.scope || 'app').slice(0, 64) || 'app';
  const cleanMeta =
    (scrubValue(input.metadata ?? {}) as Record<string, unknown>) || {};

  const record: TelemetryRecord = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    event_type: input.event_type,
    message: cleanMessage,
    scope: cleanScope,
    language: input.language,
    metadata: cleanMeta,
  };

  if (memoryBuffer.length === 0) {
    memoryBuffer = loadFromStorage();
  }
  memoryBuffer = [...memoryBuffer, record].slice(-MAX_EVENTS);
  persist(memoryBuffer);
  notify();

  dispatchRemote({
    event_type: record.event_type,
    message: record.message,
    scope: record.scope,
    language: record.language,
    metadata: record.metadata,
  });

  return record;
}
