import { Loader2, RotateCcw, SlidersHorizontal, Sparkles } from 'lucide-react';
import { formatINR } from '../lib/api';
import { COPY } from '../lib/i18n';
import type { Language, UnitEconomicsInput } from '../types/api';

interface WhatIfSlidersProps {
  language: Language;
  inputs: UnitEconomicsInput;
  baselineInputs: UnitEconomicsInput;
  recalculating: boolean;
  refreshingAdvice: boolean;
  isModified: boolean;
  onChange: (next: UnitEconomicsInput) => void;
  onReset: () => void;
  onRefreshAdvice: () => void;
}

type NumericField =
  | 'expected_monthly_units'
  | 'unit_selling_price_inr'
  | 'unit_variable_cost_inr'
  | 'capex_inr'
  | 'monthly_fixed_cost_inr'
  | 'tenure_months'
  | 'annual_interest_rate_pct';

interface SliderConfig {
  key: NumericField;
  min: number;
  baseMax: number;
  step: number;
  format: (value: number, t: (typeof COPY)[Language]) => string;
}

const SLIDER_CONFIGS: SliderConfig[] = [
  {
    key: 'expected_monthly_units',
    min: 10,
    baseMax: 2000,
    step: 10,
    format: (v, t) => `${v.toLocaleString('en-IN')} ${t.advisor.unitsPerMonth}`,
  },
  {
    key: 'unit_selling_price_inr',
    min: 5,
    baseMax: 1000,
    step: 5,
    format: (v) => formatINR(v),
  },
  {
    key: 'unit_variable_cost_inr',
    min: 0,
    baseMax: 800,
    step: 5,
    format: (v) => formatINR(v),
  },
  {
    key: 'capex_inr',
    min: 10000,
    baseMax: 1500000,
    step: 10000,
    format: (v) => formatINR(v),
  },
  {
    key: 'monthly_fixed_cost_inr',
    min: 0,
    baseMax: 150000,
    step: 1000,
    format: (v) => formatINR(v),
  },
  {
    key: 'tenure_months',
    min: 6,
    baseMax: 84,
    step: 6,
    format: (v, t) => `${v} ${t.advisor.whatIf.monthsUnit}`,
  },
  {
    key: 'annual_interest_rate_pct',
    min: 0,
    baseMax: 30,
    step: 0.5,
    format: (v) => `${v}%`,
  },
];

function computeMax(cfg: SliderConfig, baselineVal: number): number {
  if (cfg.key === 'tenure_months' || cfg.key === 'annual_interest_rate_pct') {
    return cfg.baseMax;
  }
  return Math.max(cfg.baseMax, Math.ceil((baselineVal * 2.5) / cfg.step) * cfg.step);
}

export function WhatIfSliders({
  language,
  inputs,
  baselineInputs,
  recalculating,
  refreshingAdvice,
  isModified,
  onChange,
  onReset,
  onRefreshAdvice,
}: WhatIfSlidersProps) {
  const t = COPY[language];
  const w = t.advisor.whatIf;

  const labelByKey: Record<NumericField, string> = {
    expected_monthly_units: w.monthlyUnits,
    unit_selling_price_inr: w.sellingPrice,
    unit_variable_cost_inr: w.variableCost,
    capex_inr: w.capex,
    monthly_fixed_cost_inr: w.fixedCost,
    tenure_months: w.tenureMonths,
    annual_interest_rate_pct: w.interestRate,
  };

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <SlidersHorizontal className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
            <span>{w.title}</span>
            {isModified && (
              <span className="rounded-full bg-amber-100 dark:bg-amber-950 border border-amber-300 dark:border-amber-700 px-2.5 py-0.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
                {w.modifiedBadge}
              </span>
            )}
            {recalculating && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {w.recalculating}
              </span>
            )}
          </h3>
          <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            {w.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {isModified && (
            <>
              <button
                type="button"
                onClick={onReset}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-3 text-xs font-semibold text-slate-800 dark:text-slate-200 transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{w.resetBtn}</span>
              </button>
              <button
                type="button"
                onClick={onRefreshAdvice}
                disabled={refreshingAdvice}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 px-3.5 text-xs font-semibold text-white transition-colors"
              >
                {refreshingAdvice ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>{w.refreshingAdvice}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{w.refreshAdviceBtn}</span>
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Category & Location Levers */}
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400">
          <span>{w.areaLabel}:</span>
          {(['rural', 'urban'] as const).map((area) => (
            <button
              key={area}
              type="button"
              onClick={() => onChange({ ...inputs, area_type: area })}
              className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold transition-colors ${
                inputs.area_type === area
                  ? 'bg-emerald-700 border-emerald-700 text-white'
                  : 'bg-slate-50 dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              {area === 'rural' ? w.areaRural : w.areaUrban}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400">
          <span>{w.sectorLabel}:</span>
          {(['manufacturing', 'service'] as const).map((sec) => (
            <button
              key={sec}
              type="button"
              onClick={() => onChange({ ...inputs, sector: sec })}
              className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold transition-colors ${
                inputs.sector === sec
                  ? 'bg-emerald-700 border-emerald-700 text-white'
                  : 'bg-slate-50 dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              {sec === 'manufacturing' ? w.sectorMfg : w.sectorService}
            </button>
          ))}
        </div>

        <label className="min-h-[36px] inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={inputs.is_special_category}
            onChange={(e) => onChange({ ...inputs, is_special_category: e.target.checked })}
            className="h-4 w-4 accent-emerald-700 rounded"
          />
          <span>{w.specialCategory}</span>
        </label>
      </div>

      {/* Numeric Sliders */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {SLIDER_CONFIGS.map((cfg) => {
          const val = inputs[cfg.key];
          const max = computeMax(cfg, baselineInputs[cfg.key]);
          const id = `whatif-${cfg.key}`;
          return (
            <div
              key={cfg.key}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 p-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <label
                  htmlFor={id}
                  className="font-semibold text-slate-700 dark:text-slate-300"
                >
                  {labelByKey[cfg.key]}
                </label>
                <span className="font-bold text-emerald-800 dark:text-emerald-300 tabular-nums">
                  {cfg.format(val, t)}
                </span>
              </div>
              <input
                id={id}
                type="range"
                min={cfg.min}
                max={max}
                step={cfg.step}
                value={Math.min(max, Math.max(cfg.min, val))}
                onChange={(e) =>
                  onChange({
                    ...inputs,
                    [cfg.key]: Number(e.target.value),
                  })
                }
                className="w-full h-2 accent-emerald-700 cursor-pointer"
              />
              <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>{cfg.format(cfg.min, t)}</span>
                <span>{cfg.format(max, t)}</span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
