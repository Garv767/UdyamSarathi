import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../lib/api';
import type { FinancialEvaluation, StressTestResponse } from '../../types/api';
import { IdeaStressTestTab } from '../IdeaStressTestTab';

vi.mock('../../lib/api', async () => {
  const actual = await vi.importActual<typeof import('../../lib/api')>('../../lib/api');
  return {
    ...actual,
    runStressTest: vi.fn(),
    recalculateStressTest: vi.fn(),
  };
});

const SAMPLE_FINANCIALS: FinancialEvaluation = {
  sector: 'manufacturing',
  area_type: 'rural',
  is_special_category: true,
  capex_inr: 200000,
  monthly_fixed_cost_inr: 15000,
  working_capital_3m_inr: 153000,
  total_project_cost_inr: 353000,
  max_pmegp_cap_inr: 5000000,
  eligible_project_cost_inr: 353000,
  excess_funding_required_inr: 0,
  contribution_per_unit_inr: 60,
  gross_margin_pct: 50,
  breakeven_units_monthly: 250,
  expected_monthly_units: 600,
  monthly_revenue_inr: 72000,
  monthly_variable_cost_inr: 36000,
  monthly_operating_profit_inr: 21000,
  own_contribution_pct: 5,
  own_contribution_inr: 17650,
  govt_subsidy_pct: 35,
  govt_subsidy_inr: 123550,
  bank_loan_sanction_inr: 335350,
  effective_principal_post_lockin_inr: 211800,
  lock_in_note: 'EMI is calculated on full bank sanction; PMEGP subsidy is adjusted after the 3-year lock-in period.',
  annual_interest_rate_pct: 10.5,
  tenure_months: 60,
  monthly_emi_inr: 7208,
  total_interest_inr: 97130,
  total_repayment_inr: 432480,
  net_monthly_surplus_after_emi_inr: 13792,
  mudra_tier: 'Kishor (₹50,001 – ₹5,00,000)',
  mudra_scheme_code: 'PMMY_KISHOR',
  mudra_note: 'Collateral-free Kishor loan.',
  risk_flags: ['HEALTHY: Unit economics and EMI coverage look viable.'],
  is_healthy: true,
};

const BASE_RESPONSE: StressTestResponse = {
  extracted_inputs: {
    sector: 'manufacturing',
    area_type: 'rural',
    is_special_category: true,
    capex_inr: 200000,
    monthly_fixed_cost_inr: 15000,
    unit_selling_price_inr: 120,
    unit_variable_cost_inr: 60,
    expected_monthly_units: 600,
    annual_interest_rate_pct: 10.5,
    tenure_months: 60,
  },
  assumptions: ['Sample assumption'],
  financials: SAMPLE_FINANCIALS,
  advice_text: 'Your unit economics look healthy.',
  language: 'en',
  pii_redacted_counts: { aadhaar: 0, pan: 0, phone: 0 },
};

describe('IdeaStressTestTab What-If debounce', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    vi.mocked(api.runStressTest).mockResolvedValue(BASE_RESPONSE);
    vi.mocked(api.recalculateStressTest).mockResolvedValue({
      extracted_inputs: { ...BASE_RESPONSE.extracted_inputs, unit_selling_price_inr: 180 },
      financials: { ...SAMPLE_FINANCIALS, net_monthly_surplus_after_emi_inr: 49792 },
      language: 'en',
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('collapses rapid slider changes into a single debounced recalculate call', async () => {
    render(
      <IdeaStressTestTab
        language="en"
        onLanguageChange={vi.fn()}
        onSendToPitch={vi.fn()}
      />
    );

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'Village papad business idea' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /run viability check/i }));
      await Promise.resolve();
    });

    const priceSlider = screen.getByLabelText(/selling price/i);
    fireEvent.change(priceSlider, { target: { value: '140' } });
    fireEvent.change(priceSlider, { target: { value: '160' } });
    fireEvent.change(priceSlider, { target: { value: '180' } });

    // Before the 150ms debounce elapses, no call has fired
    expect(api.recalculateStressTest).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(160);
      await Promise.resolve();
    });

    expect(api.recalculateStressTest).toHaveBeenCalledTimes(1);
    expect(api.recalculateStressTest).toHaveBeenCalledWith(
      expect.objectContaining({
        inputs: expect.objectContaining({ unit_selling_price_inr: 180 }),
        refresh_advice: false,
      }),
      expect.any(AbortSignal)
    );
  });

  it('cancels pending recalculation when Reset is clicked within the debounce window', async () => {
    render(
      <IdeaStressTestTab
        language="en"
        onLanguageChange={vi.fn()}
        onSendToPitch={vi.fn()}
      />
    );

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'Village papad business idea' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /run viability check/i }));
      await Promise.resolve();
    });

    const priceSlider = screen.getByLabelText(/selling price/i);
    fireEvent.change(priceSlider, { target: { value: '180' } });

    fireEvent.click(screen.getByRole('button', { name: /reset/i }));

    await act(async () => {
      vi.advanceTimersByTime(300);
      await Promise.resolve();
    });

    expect(api.recalculateStressTest).not.toHaveBeenCalled();
  });
});
