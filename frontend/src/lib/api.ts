import type {
  FinancialEvaluation,
  HealthResponse,
  Language,
  LedgerListResponse,
  LedgerOCRResponse,
  LedgerSummary,
  LoanPitchResponse,
  PIIRedactedCounts,
  RecalculateResponse,
  SchemeMatchResponse,
  StressTestResponse,
  UnitEconomicsInput,
} from '../types/api';
import { logTelemetry } from './telemetry';
import { getOrCreateWorkspaceId } from './workspace';

function workspaceHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    'X-Workspace-Id': getOrCreateWorkspaceId(),
    ...(extra ?? {}),
  };
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

async function request<T>(
  path: string,
  init?: RequestInit,
  timeoutMs = 45000
): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    logTelemetry({
      event_type: 'network_dropout',
      scope: path,
      language: 'hi',
      message: `Offline request blocked for ${path}`,
      metadata: { path, online: false },
    });
    throw new Error(
      'You are currently offline. Reconnect to the internet and try again.'
    );
  }
  const controller = new AbortController();
  let timedOut = false;
  const externalSignal = init?.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (externalSignal?.aborted && !timedOut) {
      throw err;
    }
    if (timedOut || (err instanceof DOMException && err.name === 'AbortError')) {
      logTelemetry({
        event_type: 'network_dropout',
        scope: path,
        language: 'hi',
        message: `Request timed out after ${Math.round(timeoutMs / 1000)}s`,
        metadata: { path, timeoutMs },
      });
      throw new Error(
        `Request timed out after ${Math.round(timeoutMs / 1000)}s. Please try again.`
      );
    }
    logTelemetry({
      event_type: 'network_dropout',
      scope: path,
      language: 'hi',
      message: err instanceof Error ? err.message : 'Network fetch failure',
      metadata: { path, online: typeof navigator !== 'undefined' ? navigator.onLine : true },
    });
    throw new Error(
      'Cannot reach the backend API. Make sure the server is running and try again.'
    );
  } finally {
    window.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (typeof data?.detail === 'string') {
        detail = data.detail;
      }
    } catch {
      // ignore non-JSON error body
    }
    if (res.status >= 500) {
      logTelemetry({
        event_type: 'api_error',
        scope: path,
        language: 'hi',
        message: detail,
        metadata: { path, status: res.status },
      });
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export function fetchHealth(): Promise<HealthResponse> {
  return request<HealthResponse>('/api/health', undefined, 10000);
}

export function runStressTest(payload: {
  message: string;
  language: Language;
  overrides?: Partial<UnitEconomicsInput>;
}): Promise<StressTestResponse> {
  return request<StressTestResponse>('/api/advisor/stress-test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function recalculateStressTest(
  payload: {
    inputs: UnitEconomicsInput;
    language: Language;
    message?: string;
    assumptions?: string[];
    refresh_advice?: boolean;
  },
  signal?: AbortSignal
): Promise<RecalculateResponse> {
  return request<RecalculateResponse>('/api/advisor/recalculate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
}

export function fetchSchemesCatalog(): Promise<{ schemes: SchemeMatchResponse['schemes']; count: number }> {
  return request<{ schemes: SchemeMatchResponse['schemes']; count: number }>(
    '/api/schemes/catalog',
    undefined,
    10000
  );
}

export function matchSchemes(payload: {
  query: string;
  language: Language;
  top_k?: number;
}): Promise<SchemeMatchResponse> {
  return request<SchemeMatchResponse>('/api/schemes/match', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function generateLoanPitch(payload: {
  founder_name: string;
  business_summary: string;
  language: 'hi' | 'ta';
  financials: FinancialEvaluation | Record<string, unknown>;
  recommended_schemes?: string[];
  ledger_summary?: LedgerSummary;
}): Promise<LoanPitchResponse> {
  return request<LoanPitchResponse>('/api/pitch/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function fetchLedger(): Promise<LedgerListResponse> {
  return request<LedgerListResponse>(
    '/api/ledger',
    { headers: workspaceHeaders() },
    15000
  );
}

export function uploadReceiptOCR(
  file: File,
  founderName: string,
  languagePref: Language
): Promise<LedgerOCRResponse> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('founder_name', founderName || 'Founder');
  formData.append('language_pref', languagePref);
  return request<LedgerOCRResponse>('/api/ledger/ocr', {
    method: 'POST',
    headers: workspaceHeaders(),
    body: formData,
  });
}

export function submitVoiceLedger(payload: {
  transcript: string;
  founder_name: string;
  language_pref: Language;
}): Promise<LedgerOCRResponse> {
  return request<LedgerOCRResponse>('/api/ledger/voice', {
    method: 'POST',
    headers: workspaceHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
}

export function transcribeAudio(
  audioBlob: Blob,
  languagePref: Language
): Promise<{ transcript: string }> {
  const ext = audioBlob.type.includes('mp4')
    ? 'mp4'
    : audioBlob.type.includes('ogg')
      ? 'ogg'
      : 'webm';
  const formData = new FormData();
  formData.append('file', audioBlob, `voice.${ext}`);
  formData.append('language_pref', languagePref);
  return request<{ transcript: string }>('/api/voice/transcribe', {
    method: 'POST',
    body: formData,
  });
}

export function createLedgerEntry(payload: {
  founder_name: string;
  language_pref: Language;
  item_name: string;
  entry_type: 'sale' | 'expense';
  quantity: number;
  unit_price_inr: number;
}): Promise<LedgerListResponse> {
  return request<LedgerListResponse>('/api/ledger/entries', {
    method: 'POST',
    headers: workspaceHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  }, 15000);
}

export function updateLedgerEntry(
  id: number,
  payload: {
    item_name?: string;
    entry_type?: 'sale' | 'expense';
    quantity?: number;
    unit_price_inr?: number;
  }
): Promise<LedgerListResponse> {
  return request<LedgerListResponse>(`/api/ledger/${id}`, {
    method: 'PATCH',
    headers: workspaceHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  }, 15000);
}

export function seedLedgerDemo(): Promise<LedgerListResponse> {
  return request<LedgerListResponse>('/api/ledger/seed', {
    method: 'POST',
    headers: workspaceHeaders(),
  }, 15000);
}

export function deleteLedgerEntry(id: number): Promise<LedgerListResponse & { deleted_id: number }> {
  return request<LedgerListResponse & { deleted_id: number }>(`/api/ledger/${id}`, {
    method: 'DELETE',
    headers: workspaceHeaders(),
  }, 15000);
}

export function isSafeHttpsUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

const PII_LABELS: Record<string, string> = {
  aadhaar: 'Aadhaar',
  pan: 'PAN',
  phone: 'Phone',
  gstin: 'GSTIN',
  udyam: 'UDYAM',
  card: 'Card',
  bank_account: 'Bank Acct',
  ifsc: 'IFSC',
  upi: 'UPI',
  email: 'Email',
};

export function countTotalRedactedPii(counts?: PIIRedactedCounts | null): number {
  if (!counts) return 0;
  return Object.values(counts).reduce<number>(
    (sum, val) => sum + (typeof val === 'number' && Number.isFinite(val) ? val : 0),
    0
  );
}

export function formatRedactedPiiSummary(counts?: PIIRedactedCounts | null): string {
  if (!counts) return '';
  const parts: string[] = [];
  for (const [key, value] of Object.entries(counts)) {
    if (typeof value === 'number' && value > 0) {
      parts.push(`${value} ${PII_LABELS[key] ?? key.toUpperCase()}`);
    }
  }
  return parts.join(', ');
}
