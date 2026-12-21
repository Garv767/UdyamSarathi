"""Unit tests for deterministic MSME financial calculator."""

from __future__ import annotations

import math
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from calculator import UnitEconomicsInput, evaluate_business_viability


def test_healthy_rural_special_category_manufacturing():
    data = UnitEconomicsInput(
        sector="manufacturing",
        area_type="rural",
        is_special_category=True,
        capex_inr=200_000,
        monthly_fixed_cost_inr=15_000,
        unit_selling_price_inr=120,
        unit_variable_cost_inr=60,
        expected_monthly_units=600,
        annual_interest_rate_pct=10.5,
        tenure_months=60,
    )
    res = evaluate_business_viability(data)

    # Working capital (3m) = (15000 + 60*600) * 3 = 153000
    assert res["working_capital_3m_inr"] == 153_000.0
    assert res["total_project_cost_inr"] == 353_000.0
    assert res["contribution_per_unit_inr"] == 60.0
    assert res["gross_margin_pct"] == 50.0
    assert res["breakeven_units_monthly"] == math.ceil(15_000 / 60)
    assert res["govt_subsidy_pct"] == 35.0
    assert res["own_contribution_pct"] == 5.0
    assert res["own_contribution_inr"] == pytest.approx(17_650.0)
    assert res["govt_subsidy_inr"] == pytest.approx(123_550.0)
    assert res["bank_loan_sanction_inr"] == pytest.approx(335_350.0)
    assert res["effective_principal_post_lockin_inr"] == pytest.approx(211_800.0)
    assert "3-year lock-in" in res["lock_in_note"]
    assert res["net_monthly_surplus_after_emi_inr"] > 0
    assert res["mudra_scheme_code"] == "PMMY_KISHOR"
    assert res["is_healthy"] is True
    assert res["risk_flags"] == ["HEALTHY: Unit economics and EMI coverage look viable."]


def test_urban_general_category_service():
    data = UnitEconomicsInput(
        sector="service",
        area_type="urban",
        is_special_category=False,
        capex_inr=150_000,
        monthly_fixed_cost_inr=20_000,
        unit_selling_price_inr=400,
        unit_variable_cost_inr=150,
        expected_monthly_units=200,
        annual_interest_rate_pct=11.0,
        tenure_months=48,
    )
    res = evaluate_business_viability(data)

    assert res["max_pmegp_cap_inr"] == 2_000_000.0
    assert res["own_contribution_pct"] == 10.0
    assert res["govt_subsidy_pct"] == 15.0
    assert res["mudra_scheme_code"] == "PMMY_KISHOR"
    assert res["is_healthy"] is True


def test_zero_interest_emi():
    data = UnitEconomicsInput(
        sector="service",
        area_type="rural",
        is_special_category=True,
        capex_inr=40_000,
        monthly_fixed_cost_inr=2_000,
        unit_selling_price_inr=100,
        unit_variable_cost_inr=40,
        expected_monthly_units=100,
        annual_interest_rate_pct=0.0,
        tenure_months=12,
    )
    res = evaluate_business_viability(data)
    expected_emi = res["bank_loan_sanction_inr"] / 12.0
    assert res["monthly_emi_inr"] == pytest.approx(expected_emi, rel=1e-4)
    assert res["total_interest_inr"] == 0.0


@pytest.mark.parametrize("selling_price,var_cost", [(50, 50), (40, 60)])
def test_fatal_flaw_non_positive_contribution(selling_price: float, var_cost: float):
    data = UnitEconomicsInput(
        sector="manufacturing",
        area_type="rural",
        is_special_category=True,
        capex_inr=100_000,
        monthly_fixed_cost_inr=10_000,
        unit_selling_price_inr=selling_price,
        unit_variable_cost_inr=var_cost,
        expected_monthly_units=500,
    )
    res = evaluate_business_viability(data)
    assert res["breakeven_units_monthly"] == -1
    assert any(flag.startswith("FATAL_FLAW") for flag in res["risk_flags"])
    assert any(flag.startswith("CASHFLOW_RISK") for flag in res["risk_flags"])
    assert res["is_healthy"] is False


def test_breakeven_exceeds_expected_units_warning():
    data = UnitEconomicsInput(
        sector="manufacturing",
        area_type="urban",
        is_special_category=True,
        capex_inr=100_000,
        monthly_fixed_cost_inr=50_000,
        unit_selling_price_inr=100,
        unit_variable_cost_inr=50,
        expected_monthly_units=800,  # break-even is 1000
    )
    res = evaluate_business_viability(data)
    assert res["breakeven_units_monthly"] == 1000
    assert any(flag.startswith("WARNING") for flag in res["risk_flags"])
    assert any(flag.startswith("CASHFLOW_RISK") for flag in res["risk_flags"])


def test_pmegp_cap_exceeded_service_and_manufacturing():
    service_data = UnitEconomicsInput(
        sector="service",
        area_type="urban",
        is_special_category=False,
        capex_inr=2_500_000,
        monthly_fixed_cost_inr=50_000,
        unit_selling_price_inr=1000,
        unit_variable_cost_inr=200,
        expected_monthly_units=200,
    )
    s_res = evaluate_business_viability(service_data)
    assert s_res["eligible_project_cost_inr"] == 2_000_000.0
    assert s_res["excess_funding_required_inr"] > 0
    assert any(flag.startswith("CAP_EXCEEDED") for flag in s_res["risk_flags"])

    mfg_data = UnitEconomicsInput(
        sector="manufacturing",
        area_type="rural",
        is_special_category=True,
        capex_inr=5_500_000,
        monthly_fixed_cost_inr=100_000,
        unit_selling_price_inr=500,
        unit_variable_cost_inr=200,
        expected_monthly_units=500,
    )
    m_res = evaluate_business_viability(mfg_data)
    assert m_res["eligible_project_cost_inr"] == 5_000_000.0
    assert any(flag.startswith("CAP_EXCEEDED") for flag in m_res["risk_flags"])


def test_mudra_tier_boundaries():
    # Shishu (<= 50,000 sanction)
    shishu = evaluate_business_viability(
        UnitEconomicsInput(
            capex_inr=30_000,
            monthly_fixed_cost_inr=1_000,
            unit_selling_price_inr=100,
            unit_variable_cost_inr=40,
            expected_monthly_units=50,
            is_special_category=True,
        )
    )
    assert shishu["bank_loan_sanction_inr"] <= 50_000
    assert shishu["mudra_tier"].startswith("Shishu")

    # Kishor (50,001 - 500,000)
    kishor = evaluate_business_viability(
        UnitEconomicsInput(
            capex_inr=200_000,
            monthly_fixed_cost_inr=5_000,
            unit_selling_price_inr=100,
            unit_variable_cost_inr=40,
            expected_monthly_units=100,
        )
    )
    assert 50_000 < kishor["bank_loan_sanction_inr"] <= 500_000
    assert kishor["mudra_tier"].startswith("Kishor")

    # Tarun (500,001 - 1,000,000)
    tarun = evaluate_business_viability(
        UnitEconomicsInput(
            capex_inr=600_000,
            monthly_fixed_cost_inr=10_000,
            unit_selling_price_inr=200,
            unit_variable_cost_inr=80,
            expected_monthly_units=200,
        )
    )
    assert 500_000 < tarun["bank_loan_sanction_inr"] <= 1_000_000
    assert tarun["mudra_tier"].startswith("Tarun (")

    # Tarun Plus (1,000,001 - 2,000,000)
    tarun_plus = evaluate_business_viability(
        UnitEconomicsInput(
            capex_inr=1_200_000,
            monthly_fixed_cost_inr=20_000,
            unit_selling_price_inr=500,
            unit_variable_cost_inr=200,
            expected_monthly_units=200,
        )
    )
    assert 1_000_000 < tarun_plus["bank_loan_sanction_inr"] <= 2_000_000
    assert tarun_plus["mudra_tier"].startswith("Tarun Plus")

    # Above Mudra 20L Cap
    above = evaluate_business_viability(
        UnitEconomicsInput(
            sector="manufacturing",
            capex_inr=3_000_000,
            monthly_fixed_cost_inr=50_000,
            unit_selling_price_inr=500,
            unit_variable_cost_inr=200,
            expected_monthly_units=500,
        )
    )
    assert above["bank_loan_sanction_inr"] > 2_000_000
    assert "Above Mudra" in above["mudra_tier"]
