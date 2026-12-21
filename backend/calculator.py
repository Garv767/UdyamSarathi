"""Deterministic financial viability calculator for Indian MSMEs.

All unit-economics, PMEGP subsidy, reducing-balance EMI, break-even, and Mudra
tier calculations live strictly in pure Python — never delegated to an LLM.
"""

from __future__ import annotations

import math
from typing import Literal

from pydantic import BaseModel, Field

PMEGP_MAX_CAP_MANUFACTURING_INR = 5_000_000.0
PMEGP_MAX_CAP_SERVICE_INR = 2_000_000.0

MUDRA_SHISHU_LIMIT_INR = 50_000.0
MUDRA_KISHOR_LIMIT_INR = 500_000.0
MUDRA_TARUN_LIMIT_INR = 1_000_000.0
MUDRA_TARUN_PLUS_LIMIT_INR = 2_000_000.0

LOCK_IN_NOTE = (
    "EMI is calculated on full bank sanction; PMEGP subsidy is adjusted "
    "after the 3-year lock-in period."
)


class UnitEconomicsInput(BaseModel):
    """Validated unit economics parameters for a micro-enterprise idea."""

    sector: Literal["manufacturing", "service"] = "manufacturing"
    area_type: Literal["rural", "urban"] = "rural"
    is_special_category: bool = Field(
        default=True,
        description="True for Women, SC/ST, OBC, Minority, PwD, or Ex-Servicemen.",
    )
    capex_inr: float = Field(gt=0, description="One-time machinery/setup capital cost in INR.")
    monthly_fixed_cost_inr: float = Field(
        ge=0, description="Monthly rent, salaries, utilities, and fixed overheads in INR."
    )
    unit_selling_price_inr: float = Field(gt=0, description="Selling price per unit in INR.")
    unit_variable_cost_inr: float = Field(
        ge=0, description="Direct material, packaging, and variable cost per unit in INR."
    )
    expected_monthly_units: int = Field(gt=0, description="Expected units sold per month.")
    annual_interest_rate_pct: float = Field(default=10.5, ge=0, le=30)
    tenure_months: int = Field(default=60, ge=6, le=84)


def _compute_reducing_balance_emi(
    principal: float, annual_interest_rate_pct: float, tenure_months: int
) -> float:
    """Compute standard monthly reducing-balance EMI; handles 0% interest cleanly."""
    if principal <= 0 or tenure_months <= 0:
        return 0.0
    if annual_interest_rate_pct == 0:
        return principal / tenure_months
    monthly_rate = (annual_interest_rate_pct / 100.0) / 12.0
    factor = (1.0 + monthly_rate) ** tenure_months
    return principal * monthly_rate * factor / (factor - 1.0)


def _match_mudra_tier(loan_amount_inr: float) -> tuple[str, str, str]:
    """Return (tier_label, scheme_code, eligibility_note) for a loan amount."""
    if loan_amount_inr <= MUDRA_SHISHU_LIMIT_INR:
        return (
            "Shishu (up to ₹50,000)",
            "PMMY_SHISHU",
            "Collateral-free Shishu micro-loan with 0% processing fee.",
        )
    if loan_amount_inr <= MUDRA_KISHOR_LIMIT_INR:
        return (
            "Kishor (₹50,001 – ₹5,00,000)",
            "PMMY_KISHOR",
            "Collateral-free Kishor loan (typical 0.5% processing fee; often waived for women).",
        )
    if loan_amount_inr <= MUDRA_TARUN_LIMIT_INR:
        return (
            "Tarun (₹5,00,001 – ₹10,00,000)",
            "PMMY_TARUN_PLUS",
            "Collateral-free Tarun loan for scaling micro-enterprises.",
        )
    if loan_amount_inr <= MUDRA_TARUN_PLUS_LIMIT_INR:
        return (
            "Tarun Plus (₹10,00,001 – ₹20,00,000)",
            "PMMY_TARUN_PLUS",
            "Strictly for repeat borrowers who successfully repaid a prior Tarun loan (CGFMU-backed).",
        )
    return (
        "Above Mudra ₹20L Cap (PMEGP + CGTMSE)",
        "PMEGP_NEW_UNIT",
        "Exceeds the ₹20,00,000 Mudra Tarun Plus ceiling; route through PMEGP with CGTMSE guarantee.",
    )


def evaluate_business_viability(data: UnitEconomicsInput) -> dict:
    """Run deterministic financial viability, PMEGP subsidy, EMI, and Mudra checks."""
    risk_flags: list[str] = []

    # 1. Working capital (3 months) & total project cost
    monthly_variable_total = data.unit_variable_cost_inr * data.expected_monthly_units
    working_capital_3m = (data.monthly_fixed_cost_inr + monthly_variable_total) * 3.0
    total_project_cost = data.capex_inr + working_capital_3m

    # 2. Unit economics & gross margin
    contribution_per_unit = data.unit_selling_price_inr - data.unit_variable_cost_inr
    gross_margin_pct = round((contribution_per_unit / data.unit_selling_price_inr) * 100.0, 2)

    monthly_revenue = data.unit_selling_price_inr * data.expected_monthly_units
    monthly_operating_profit = (contribution_per_unit * data.expected_monthly_units) - data.monthly_fixed_cost_inr

    # 3. Break-even units
    if contribution_per_unit <= 0:
        breakeven_units_monthly = -1
        risk_flags.append(
            "FATAL_FLAW: Unit selling price is less than or equal to unit variable cost. "
            "Every unit sold loses money — raise price or reduce raw material cost before taking a loan."
        )
    else:
        breakeven_units_monthly = math.ceil(data.monthly_fixed_cost_inr / contribution_per_unit)
        if breakeven_units_monthly > data.expected_monthly_units:
            risk_flags.append(
                f"WARNING: Break-even requires {breakeven_units_monthly} units/month, "
                f"which exceeds your expected volume of {data.expected_monthly_units} units/month."
            )

    # 4. PMEGP cap check
    max_pmegp_cap = (
        PMEGP_MAX_CAP_MANUFACTURING_INR
        if data.sector == "manufacturing"
        else PMEGP_MAX_CAP_SERVICE_INR
    )
    eligible_project_cost = min(total_project_cost, max_pmegp_cap)
    excess_funding_required = max(0.0, total_project_cost - max_pmegp_cap)
    if total_project_cost > max_pmegp_cap:
        risk_flags.append(
            f"CAP_EXCEEDED: Total project cost (₹{total_project_cost:,.2f}) exceeds the PMEGP "
            f"{data.sector} cap of ₹{max_pmegp_cap:,.2f}. The excess ₹{excess_funding_required:,.2f} "
            "must be funded separately."
        )

    # 5. PMEGP subsidy & own contribution
    if data.is_special_category:
        own_contribution_pct = 5.0
        govt_subsidy_pct = 35.0 if data.area_type == "rural" else 25.0
    else:
        own_contribution_pct = 10.0
        govt_subsidy_pct = 25.0 if data.area_type == "rural" else 15.0

    own_contribution_inr = eligible_project_cost * (own_contribution_pct / 100.0)
    govt_subsidy_inr = eligible_project_cost * (govt_subsidy_pct / 100.0)
    bank_loan_sanction_inr = eligible_project_cost - own_contribution_inr
    effective_principal_post_lockin_inr = bank_loan_sanction_inr - govt_subsidy_inr

    # 6. Reducing-balance EMI on FULL bank sanction
    monthly_emi = _compute_reducing_balance_emi(
        bank_loan_sanction_inr, data.annual_interest_rate_pct, data.tenure_months
    )
    total_repayment = monthly_emi * data.tenure_months
    total_interest = max(0.0, total_repayment - bank_loan_sanction_inr)

    # 7. Net monthly surplus after EMI
    net_monthly_surplus_after_emi = monthly_operating_profit - monthly_emi
    if net_monthly_surplus_after_emi < 0:
        risk_flags.append(
            f"CASHFLOW_RISK: Expected monthly surplus after EMI is negative "
            f"(₹{net_monthly_surplus_after_emi:,.2f}). Consider higher sales volume, lower capex, "
            "or a longer repayment tenure."
        )

    # 8. Mudra tier matching (based on bank loan sanction amount)
    mudra_tier, mudra_scheme_code, mudra_note = _match_mudra_tier(bank_loan_sanction_inr)

    is_healthy = len(risk_flags) == 0
    if is_healthy:
        risk_flags.append("HEALTHY: Unit economics and EMI coverage look viable.")

    return {
        "sector": data.sector,
        "area_type": data.area_type,
        "is_special_category": data.is_special_category,
        "capex_inr": round(data.capex_inr, 2),
        "monthly_fixed_cost_inr": round(data.monthly_fixed_cost_inr, 2),
        "working_capital_3m_inr": round(working_capital_3m, 2),
        "total_project_cost_inr": round(total_project_cost, 2),
        "max_pmegp_cap_inr": round(max_pmegp_cap, 2),
        "eligible_project_cost_inr": round(eligible_project_cost, 2),
        "excess_funding_required_inr": round(excess_funding_required, 2),
        "contribution_per_unit_inr": round(contribution_per_unit, 2),
        "gross_margin_pct": gross_margin_pct,
        "breakeven_units_monthly": breakeven_units_monthly,
        "expected_monthly_units": data.expected_monthly_units,
        "monthly_revenue_inr": round(monthly_revenue, 2),
        "monthly_variable_cost_inr": round(monthly_variable_total, 2),
        "monthly_operating_profit_inr": round(monthly_operating_profit, 2),
        "own_contribution_pct": own_contribution_pct,
        "own_contribution_inr": round(own_contribution_inr, 2),
        "govt_subsidy_pct": govt_subsidy_pct,
        "govt_subsidy_inr": round(govt_subsidy_inr, 2),
        "bank_loan_sanction_inr": round(bank_loan_sanction_inr, 2),
        "effective_principal_post_lockin_inr": round(effective_principal_post_lockin_inr, 2),
        "lock_in_note": LOCK_IN_NOTE,
        "annual_interest_rate_pct": data.annual_interest_rate_pct,
        "tenure_months": data.tenure_months,
        "monthly_emi_inr": round(monthly_emi, 2),
        "total_interest_inr": round(total_interest, 2),
        "total_repayment_inr": round(total_repayment, 2),
        "net_monthly_surplus_after_emi_inr": round(net_monthly_surplus_after_emi, 2),
        "mudra_tier": mudra_tier,
        "mudra_scheme_code": mudra_scheme_code,
        "mudra_note": mudra_note,
        "risk_flags": risk_flags,
        "is_healthy": is_healthy,
    }
