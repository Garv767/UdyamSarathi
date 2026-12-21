import type {
  FinancialEvaluation,
  HealthResponse,
  Language,
  LedgerListResponse,
  LedgerOCRResponse,
  LoanPitchResponse,
  SchemeMatchResponse,
  StressTestResponse,
  UnitEconomicsInput,
} from '../types/api';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, init);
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
  return request<HealthResponse>('/api/health');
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
}): Promise<LoanPitchResponse> {
  return request<LoanPitchResponse>('/api/pitch/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function fetchLedger(): Promise<LedgerListResponse> {
  return request<LedgerListResponse>('/api/ledger');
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
    body: formData,
  });
}

export function deleteLedgerEntry(id: number): Promise<LedgerListResponse & { deleted_id: number }> {
  return request<LedgerListResponse & { deleted_id: number }>(`/api/ledger/${id}`, {
    method: 'DELETE',
  });
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}
