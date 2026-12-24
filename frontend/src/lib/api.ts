import type {
  FinancialEvaluation,
  HealthResponse,
  Language,
  LedgerListResponse,
  LedgerOCRResponse,
  LedgerSummary,
  LoanPitchResponse,
  RecalculateResponse,
  SchemeMatchResponse,
  StressTestResponse,
  UnitEconomicsInput,
} from '../types/api';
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
      throw new Error(
        `Request timed out after ${Math.round(timeoutMs / 1000)}s. Please try again.`
      );
    }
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
