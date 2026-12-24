export type Language = 'hi' | 'ta' | 'en';
export type TabId = 'advisor' | 'schemes' | 'pitch' | 'ledger';

export interface PIIRedactedCounts {
  aadhaar: number;
  pan: number;
  phone: number;
  gstin?: number;
  udyam?: number;
  card?: number;
  bank_account?: number;
  ifsc?: number;
  upi?: number;
  email?: number;
  [key: string]: number | undefined;
}

export type TelemetryEventType =
  | 'network_dropout'
  | 'network_restored'
  | 'api_error'
  | 'speech_error'
  | 'tts_error'
  | 'react_error_boundary'
  | 'app_info';

export interface ClientTelemetryPayload {
  event_type: TelemetryEventType;
  message: string;
  scope: string;
  language: Language;
  metadata?: Record<string, unknown>;
}

export interface HealthResponse {
  status: string;
  db_mode: 'postgres' | 'fallback';
  llm_configured: boolean;
  demo_mode?: boolean;
  scheme_count: number;
}

export interface UnitEconomicsInput {
  sector: 'manufacturing' | 'service';
  area_type: 'rural' | 'urban';
  is_special_category: boolean;
  capex_inr: number;
  monthly_fixed_cost_inr: number;
  unit_selling_price_inr: number;
  unit_variable_cost_inr: number;
  expected_monthly_units: number;
  annual_interest_rate_pct: number;
  tenure_months: number;
}

export interface FinancialEvaluation {
  sector: 'manufacturing' | 'service';
  area_type: 'rural' | 'urban';
  is_special_category: boolean;
  capex_inr: number;
  monthly_fixed_cost_inr: number;
  working_capital_3m_inr: number;
  total_project_cost_inr: number;
  max_pmegp_cap_inr: number;
  eligible_project_cost_inr: number;
  excess_funding_required_inr: number;
  contribution_per_unit_inr: number;
  gross_margin_pct: number;
  breakeven_units_monthly: number;
  expected_monthly_units: number;
  monthly_revenue_inr: number;
  monthly_variable_cost_inr: number;
  monthly_operating_profit_inr: number;
  own_contribution_pct: number;
  own_contribution_inr: number;
  govt_subsidy_pct: number;
  govt_subsidy_inr: number;
  bank_loan_sanction_inr: number;
  effective_principal_post_lockin_inr: number;
  lock_in_note: string;
  annual_interest_rate_pct: number;
  tenure_months: number;
  monthly_emi_inr: number;
  total_interest_inr: number;
  total_repayment_inr: number;
  net_monthly_surplus_after_emi_inr: number;
  mudra_tier: string;
  mudra_scheme_code: string;
  mudra_note: string;
  risk_flags: string[];
  is_healthy: boolean;
}

export interface StressTestResponse {
  extracted_inputs: UnitEconomicsInput;
  assumptions: string[];
  financials: FinancialEvaluation;
  advice_text: string;
  language: Language;
  pii_redacted_counts: PIIRedactedCounts;
}

export interface RecalculateResponse {
  extracted_inputs: UnitEconomicsInput;
  financials: FinancialEvaluation;
  language: Language;
  advice_text?: string;
  pii_redacted_counts?: PIIRedactedCounts;
}

export interface SchemeRecord {
  scheme_code: string;
  scheme_name: string;
  category: 'loan' | 'subsidy' | 'compliance';
  target_segment: string;
  max_limit_inr: number | null;
  summary_en: string;
  summary_hi: string;
  summary_ta: string;
  eligibility_rules: Record<string, unknown>;
  documents_required: string[];
  official_portal: string;
  score?: number;
  score_breakdown?: Record<string, unknown>;
}

export interface SchemeMatchResponse {
  schemes: SchemeRecord[];
  grounded_answer: string;
  checklist: string[];
  retrieval_mode: 'pgvector' | 'memory_embedding' | 'keyword_fallback';
  pii_redacted_counts: PIIRedactedCounts;
}

export interface LoanPitchResponse {
  regional_language: 'hi' | 'ta';
  regional_markdown: string;
  english_markdown: string;
  printable_title: string;
  pii_redacted_counts: PIIRedactedCounts;
}

export interface LedgerEntry {
  id: number;
  founder_name: string;
  language_pref: Language;
  item_name: string;
  entry_type: 'sale' | 'expense';
  quantity: number;
  unit_price_inr: number;
  total_inr: number;
  raw_ocr_text: string;
  created_at: string;
}

export interface LedgerSummary {
  total_sales_inr: number;
  total_expenses_inr: number;
  net_profit_inr: number;
  entry_count: number;
}

export interface LedgerListResponse {
  workspace_id?: string;
  entries: LedgerEntry[];
  summary: LedgerSummary;
  db_mode: 'postgres' | 'fallback';
}

export interface LedgerOCRResponse extends LedgerListResponse {
  raw_text: string;
  added_entries: LedgerEntry[];
  pii_redacted_counts: PIIRedactedCounts;
}

export interface PitchDraftState {
  founderName: string;
  businessSummary: string;
  financials: FinancialEvaluation;
  recommendedSchemes: string[];
}
