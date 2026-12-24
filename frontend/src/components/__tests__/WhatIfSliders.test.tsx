import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { UnitEconomicsInput } from '../../types/api';
import { WhatIfSliders } from '../WhatIfSliders';

const BASELINE: UnitEconomicsInput = {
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
};

describe('WhatIfSliders', () => {
  it('fires onChange when selling price slider moves', () => {
    const onChange = vi.fn();
    render(
      <WhatIfSliders
        language="en"
        inputs={BASELINE}
        baselineInputs={BASELINE}
        recalculating={false}
        refreshingAdvice={false}
        isModified={false}
        onChange={onChange}
        onReset={vi.fn()}
        onRefreshAdvice={vi.fn()}
      />
    );

    const slider = screen.getByLabelText(/selling price/i);
    fireEvent.change(slider, { target: { value: '180' } });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ unit_selling_price_inr: 180 })
    );
  });

  it('shows Reset button when modified and triggers onReset', () => {
    const onReset = vi.fn();
    render(
      <WhatIfSliders
        language="en"
        inputs={{ ...BASELINE, unit_selling_price_inr: 180 }}
        baselineInputs={BASELINE}
        recalculating={false}
        refreshingAdvice={false}
        isModified
        onChange={vi.fn()}
        onReset={onReset}
        onRefreshAdvice={vi.fn()}
      />
    );

    const resetBtn = screen.getByRole('button', { name: /reset/i });
    fireEvent.click(resetBtn);
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});
