import type { FinancialEvaluation, SchemeRecord } from '../types/api';
import { formatINR } from './api';

const AADHAAR_RE = /(?<!\d)[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}(?!\d)/g;
const PAN_RE = /\b[A-Z]{5}\d{4}[A-Z]\b/gi;
const PHONE_RE = /(?<!\d)(?:(?:\+91|91)[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/g;

/** Safety client-side PII redaction before placing any summary into a wa.me link. */
export function redactClientPii(text: string): string {
  return text
    .replace(AADHAAR_RE, '[REDACTED_AADHAAR]')
    .replace(PAN_RE, '[REDACTED_PAN]')
    .replace(PHONE_RE, '[REDACTED_PHONE]');
}

export function buildStressTestWhatsAppUrl(
  financials: FinancialEvaluation,
  summaryText?: string
): string {
  const cleanSummary = summaryText
    ? redactClientPii(summaryText.trim().slice(0, 180))
    : '';
  const statusLine = financials.is_healthy
    ? 'Status: HEALTHY (Viable)'
    : `Alerts: ${financials.risk_flags.join(' | ')}`;

  const lines = [
    '*UdyamSarathi — Business Viability Pack (PII-Protected)*',
    cleanSummary ? `Idea: ${cleanSummary}` : '',
    `Total Project Cost: ${formatINR(financials.total_project_cost_inr)}`,
    `3-Mo Working Capital: ${formatINR(financials.working_capital_3m_inr)}`,
    `Break-Even: ${financials.breakeven_units_monthly < 0 ? 'Unviable (<=0 margin)' : `${financials.breakeven_units_monthly} units/mo`}`,
    `PMEGP Subsidy (${financials.govt_subsidy_pct}%): ${formatINR(financials.govt_subsidy_inr)}`,
    `Own Contribution (${financials.own_contribution_pct}%): ${formatINR(financials.own_contribution_inr)}`,
    `Est. Monthly EMI: ${formatINR(financials.monthly_emi_inr)}`,
    `Net Surplus / mo: ${formatINR(financials.net_monthly_surplus_after_emi_inr)}`,
    `Mudra Tier: ${financials.mudra_tier}`,
    statusLine,
    'Note: Calculated deterministically in Python. EMI is on full sanction; subsidy adjusts after 3-year lock-in.',
  ].filter(Boolean);

  return `https://wa.me/?text=${encodeURIComponent(redactClientPii(lines.join('\n')))}`;
}

export function buildSchemesChecklistWhatsAppUrl(
  schemes: SchemeRecord[],
  checklist: string[],
  checkedMap: Record<string, boolean>
): string {
  const lines = [
    '*UdyamSarathi — Bank Mitra & Document Checklist*',
    '',
    '*Matched Schemes:*',
    ...schemes.map((s) => `• ${s.scheme_name} (${s.official_portal})`),
    '',
    '*Documents Checklist:*',
    ...checklist.map((doc) => `${checkedMap[doc] ? '[x]' : '[ ]'} ${doc}`),
  ];
  return `https://wa.me/?text=${encodeURIComponent(redactClientPii(lines.join('\n')))}`;
}
