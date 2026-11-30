from decimal import Decimal

import pytest

from nexus.modules.business.metrics import calculate_business_kpis


def test_calculate_business_kpis() -> None:
    result = calculate_business_kpis(
        revenue=1000,
        cost_of_goods_sold=400,
        operating_expenses=200,
        orders=10,
        customers=5,
        new_customers=2,
        marketing_spend=100,
        retained_customers=3,
        starting_customers=4,
        previous_revenue=800,
    )
    assert result.gross_profit == Decimal("600")
    assert result.gross_margin == Decimal("0.6")
    assert result.operating_profit == Decimal("400")
    assert result.average_order_value == Decimal("100")
    assert result.average_revenue_per_customer == Decimal("200")
    assert result.customer_acquisition_cost == Decimal("50")
    assert result.customer_retention_rate == Decimal("0.75")
    assert result.revenue_growth == Decimal("0.25")


def test_zero_denominators_return_none() -> None:
    result = calculate_business_kpis(
        revenue=0,
        cost_of_goods_sold=0,
        operating_expenses=0,
        orders=0,
        customers=0,
        new_customers=0,
        marketing_spend=0,
        retained_customers=0,
        starting_customers=0,
        previous_revenue=0,
    )
    assert result.gross_margin is None
    assert result.average_order_value is None
    assert result.average_revenue_per_customer is None
    assert result.customer_acquisition_cost is None
    assert result.customer_retention_rate is None
    assert result.revenue_growth is None


def test_invalid_business_inputs_are_rejected() -> None:
    with pytest.raises(ValueError):
        calculate_business_kpis(
            revenue=-1,
            cost_of_goods_sold=0,
            operating_expenses=0,
            orders=1,
            customers=1,
            new_customers=1,
            marketing_spend=0,
            retained_customers=0,
            starting_customers=1,
        )
