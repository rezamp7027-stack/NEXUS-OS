"""Business KPI calculations using Decimal to avoid binary-float rounding drift."""

from dataclasses import dataclass
from decimal import Decimal
from typing import TypeAlias

Numeric: TypeAlias = Decimal | int | float | str


def _decimal(value: Numeric, field: str) -> Decimal:
    try:
        result = Decimal(str(value))
    except Exception as error:
        raise ValueError(f"{field} must be numeric") from error
    if not result.is_finite():
        raise ValueError(f"{field} must be finite")
    return result


def _count(value: int, field: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ValueError(f"{field} must be a non-negative integer")
    return value


def _ratio(numerator: Decimal, denominator: Decimal) -> Decimal | None:
    return numerator / denominator if denominator else None


@dataclass(frozen=True)
class BusinessKPIs:
    revenue: Decimal
    cost_of_goods_sold: Decimal
    gross_profit: Decimal
    gross_margin: Decimal | None
    operating_expenses: Decimal
    operating_profit: Decimal
    operating_margin: Decimal | None
    average_order_value: Decimal | None
    average_revenue_per_customer: Decimal | None
    customer_acquisition_cost: Decimal | None
    customer_retention_rate: Decimal | None
    revenue_growth: Decimal | None


def calculate_business_kpis(
    *,
    revenue: Numeric,
    cost_of_goods_sold: Numeric,
    operating_expenses: Numeric,
    orders: int,
    customers: int,
    new_customers: int,
    marketing_spend: Numeric,
    retained_customers: int,
    starting_customers: int,
    previous_revenue: Numeric | None = None,
) -> BusinessKPIs:
    """Calculate core commercial KPIs; rates are fractions (0.25 = 25%)."""
    revenue_value = _decimal(revenue, "revenue")
    cogs_value = _decimal(cost_of_goods_sold, "cost_of_goods_sold")
    expenses_value = _decimal(operating_expenses, "operating_expenses")
    marketing_value = _decimal(marketing_spend, "marketing_spend")
    if min(revenue_value, cogs_value, expenses_value, marketing_value) < 0:
        raise ValueError("revenue and cost inputs must be non-negative")

    orders_count = _count(orders, "orders")
    customers_count = _count(customers, "customers")
    new_customers_count = _count(new_customers, "new_customers")
    retained_count = _count(retained_customers, "retained_customers")
    starting_count = _count(starting_customers, "starting_customers")
    if retained_count > starting_count:
        raise ValueError("retained_customers cannot exceed starting_customers")

    gross_profit = revenue_value - cogs_value
    operating_profit = gross_profit - expenses_value
    growth = None
    if previous_revenue is not None:
        previous_value = _decimal(previous_revenue, "previous_revenue")
        if previous_value < 0:
            raise ValueError("previous_revenue must be non-negative")
        if previous_value:
            growth = (revenue_value - previous_value) / previous_value

    return BusinessKPIs(
        revenue=revenue_value,
        cost_of_goods_sold=cogs_value,
        gross_profit=gross_profit,
        gross_margin=_ratio(gross_profit, revenue_value),
        operating_expenses=expenses_value,
        operating_profit=operating_profit,
        operating_margin=_ratio(operating_profit, revenue_value),
        average_order_value=_ratio(revenue_value, Decimal(orders_count)),
        average_revenue_per_customer=_ratio(revenue_value, Decimal(customers_count)),
        customer_acquisition_cost=_ratio(marketing_value, Decimal(new_customers_count)),
        customer_retention_rate=_ratio(Decimal(retained_count), Decimal(starting_count)),
        revenue_growth=growth,
    )
