"""coinpopbit-futures-math: Deterministic perpetual futures math estimates.

Matches the calculator formulas on https://coinpopbit.com/.
Pure Python 3.9+ standard library only: no network access, no exchange defaults,
and no market data. Every output is an educational/planning estimate.
"""

from __future__ import annotations

import math
from typing import Any, Mapping, Optional, Sequence

__all__ = [
    "isolated_liquidation_price",
    "breakeven_price",
    "round_trip_fee",
    "position_size_by_risk",
    "average_entry_price",
    "risk_reward_ratio",
]

__version__ = "1.0.0"

_VALID_SIDES = frozenset(("long", "short"))
_VALID_STYLES = frozenset(("fee", "mmr", "add"))


def _assert_finite(value: Any, name: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{name} must be a finite number")
    num = float(value)
    if not math.isfinite(num):
        raise ValueError(f"{name} must be a finite number")
    return num


def _assert_side(side: str) -> bool:
    if side not in _VALID_SIDES:
        raise ValueError("side must be 'long' or 'short'")
    return side == "long"


def _assert_style(style: str) -> str:
    if style not in _VALID_STYLES:
        raise ValueError("style must be 'fee', 'mmr', or 'add'")
    return style


def _raw_isolated_liq(
    style: str,
    is_long: bool,
    entry_price: float,
    leverage: float,
    quantity: float,
    mmr: float,
    fee_rate: float,
    extra_margin: float,
) -> float:
    if style == "add":
        return (
            entry_price * (1.0 + mmr - 1.0 / leverage) - extra_margin / quantity
            if is_long
            else entry_price * (1.0 - mmr + 1.0 / leverage) + extra_margin / quantity
        )
    if style == "mmr":
        return (
            (entry_price * quantity - entry_price * quantity / leverage - extra_margin / (1.0 - fee_rate))
            / (quantity - quantity * mmr)
            if is_long
            else (entry_price * quantity + entry_price * quantity / leverage + extra_margin / (1.0 + fee_rate))
            / (quantity + quantity * mmr)
        )
    margin = entry_price * quantity / leverage + extra_margin
    return (
        (entry_price * quantity - margin) / (quantity * (1.0 - mmr - fee_rate))
        if is_long
        else (entry_price * quantity + margin) / (quantity * (1.0 + mmr + fee_rate))
    )


def isolated_liquidation_price(
    *,
    entry_price: float,
    leverage: float,
    notional: float,
    mmr: float,
    fee_rate: float = 0.0,
    extra_margin: float = 0.0,
    side: str = "long",
    style: str = "fee",
) -> dict[str, Any]:
    """Estimate isolated-margin liquidation price, bankruptcy price, margin, and max isolated loss."""
    is_long = _assert_side(side)
    st = _assert_style(style)
    e = _assert_finite(entry_price, "entry_price")
    lev = _assert_finite(leverage, "leverage")
    n = _assert_finite(notional, "notional")
    m = _assert_finite(mmr, "mmr")
    fee = _assert_finite(fee_rate, "fee_rate")
    x = _assert_finite(extra_margin, "extra_margin")

    if (
        not (e > 0.0)
        or not (lev >= 1.0)
        or not (n > 0.0)
        or x < 0.0
        or m < 0.0
        or fee < 0.0
        or fee >= 1.0
        or ((m + fee >= 1.0) if st == "fee" else (m >= 1.0))
    ):
        raise ValueError("Invalid isolated liquidation inputs")

    q = n / e
    raw_liq = _raw_isolated_liq(st, is_long, e, lev, q, m, fee, x)
    if not math.isfinite(raw_liq):
        raise ValueError("Liquidation price is not finite")
    if (raw_liq >= e) if is_long else (raw_liq <= e):
        raise ValueError(
            "Maintenance margin reaches or exceeds initial margin (liquidation on wrong side of entry)"
        )

    liq_price = raw_liq if raw_liq > 0.0 else 0.0
    raw_bk = (
        e * (1.0 - 1.0 / lev) - x / q
        if is_long
        else e * (1.0 + 1.0 / lev) + x / q
    )
    bk_price = raw_bk if raw_bk > 0.0 else 0.0
    distance_pct = (liq_price / e - 1.0) * 100.0 if liq_price > 0.0 else -100.0
    initial_margin = n / lev + x
    maintenance_margin = n * m

    return {
        "estimate": True,
        "style": st,
        "side": side,
        "quantity": q,
        "liquidation_price": liq_price,
        "bankruptcy_price": bk_price,
        "distance_pct": distance_pct,
        "initial_margin": initial_margin,
        "maintenance_margin": maintenance_margin,
        "max_isolated_loss": initial_margin,
    }


def breakeven_price(
    *,
    entry_price: float,
    open_fee_rate: float = 0.0,
    close_fee_rate: float = 0.0,
    funding_rate: float = 0.0,
    settlements: float = 0.0,
    funding_fraction: Optional[float] = None,
    side: str = "long",
) -> dict[str, Any]:
    """Estimate fee- and funding-inclusive breakeven exit price."""
    is_long = _assert_side(side)
    e = _assert_finite(entry_price, "entry_price")
    fo = _assert_finite(open_fee_rate, "open_fee_rate")
    fc = _assert_finite(close_fee_rate, "close_fee_rate")

    if not (e > 0.0) or fo < 0.0 or fc < 0.0 or fc >= 1.0:
        raise ValueError("Invalid breakeven inputs")

    if funding_fraction is not None:
        f_frac = _assert_finite(funding_fraction, "funding_fraction")
    else:
        fr = _assert_finite(funding_rate, "funding_rate")
        st_count = _assert_finite(settlements, "settlements")
        if st_count < 0.0:
            raise ValueError("settlements must be >= 0")
        f_frac = fr * st_count * (1.0 if is_long else -1.0)

    price = (
        e * (1.0 + fo + f_frac) / (1.0 - fc)
        if is_long
        else e * (1.0 - fo - f_frac) / (1.0 + fc)
    )
    if not math.isfinite(price) or not (price > 0.0):
        raise ValueError("Breakeven price is not positive and finite")

    return {
        "estimate": True,
        "side": side,
        "breakeven_price": price,
        "funding_fraction": f_frac,
        "move_pct": (price / e - 1.0) * 100.0,
    }


def round_trip_fee(
    *,
    entry_price: float,
    exit_price: float,
    notional: float,
    open_fee_rate: float = 0.0,
    close_fee_rate: float = 0.0,
) -> dict[str, Any]:
    """Estimate round-trip trading fees (entry notional * open_fee_rate + quantity * exit_price * close_fee_rate)."""
    e = _assert_finite(entry_price, "entry_price")
    p_exit = _assert_finite(exit_price, "exit_price")
    n = _assert_finite(notional, "notional")
    fo = _assert_finite(open_fee_rate, "open_fee_rate")
    fc = _assert_finite(close_fee_rate, "close_fee_rate")

    if not (e > 0.0) or not (p_exit > 0.0) or not (n > 0.0) or fo < 0.0 or fc < 0.0:
        raise ValueError("Invalid round-trip fee inputs")

    q = n / e
    open_fee = n * fo
    close_fee = q * p_exit * fc
    return {
        "estimate": True,
        "quantity": q,
        "open_fee": open_fee,
        "close_fee": close_fee,
        "total_fee": open_fee + close_fee,
    }


def position_size_by_risk(
    *,
    balance: float,
    risk_pct: float,
    entry_price: float,
    stop_price: float,
    leverage: float,
    open_fee_rate: float = 0.0,
    close_fee_rate: float = 0.0,
    mmr: float = 0.005,
    liquidation_fee_rate: Optional[float] = None,
    side: str = "long",
    style: str = "fee",
) -> dict[str, Any]:
    """Estimate risk-based position size with fees and a liquidation-before-stop check."""
    is_long = _assert_side(side)
    st = _assert_style(style)
    bal = _assert_finite(balance, "balance")
    rp = _assert_finite(risk_pct, "risk_pct")
    e = _assert_finite(entry_price, "entry_price")
    s = _assert_finite(stop_price, "stop_price")
    lev = _assert_finite(leverage, "leverage")
    fo = _assert_finite(open_fee_rate, "open_fee_rate")
    fc = _assert_finite(close_fee_rate, "close_fee_rate")
    m = _assert_finite(mmr, "mmr")
    liq_fee = fc if liquidation_fee_rate is None else _assert_finite(liquidation_fee_rate, "liquidation_fee_rate")

    risk_amount = bal * rp / 100.0
    per_unit = (e - s if is_long else s - e) + e * fo + s * fc

    if (
        not (risk_amount > 0.0)
        or not (e > 0.0)
        or not (s > 0.0)
        or not (lev >= 1.0)
        or fo < 0.0
        or fc < 0.0
        or not (per_unit > 0.0)
        or ((s >= e) if is_long else (s <= e))
        or m < 0.0
        or liq_fee < 0.0
        or liq_fee >= 1.0
        or ((m + liq_fee >= 1.0) if st == "fee" else (m >= 1.0))
    ):
        raise ValueError("Invalid position size inputs")

    q = risk_amount / per_unit
    notional = q * e
    margin = notional / lev
    stop_distance_pct = abs(e - s) / e * 100.0

    raw_liq = _raw_isolated_liq(st, is_long, e, lev, q, m, liq_fee, 0.0)
    wrong_side = not math.isfinite(raw_liq) or ((raw_liq >= e) if is_long else (raw_liq <= e))
    est_liq = raw_liq if (not wrong_side and raw_liq > 0.0) else None
    liq_before_stop = wrong_side or (raw_liq > 0.0 and ((raw_liq >= s) if is_long else (raw_liq <= s)))

    return {
        "estimate": True,
        "style": st,
        "side": side,
        "risk_amount": risk_amount,
        "quantity": q,
        "notional": notional,
        "margin": margin,
        "margin_of_balance": margin / bal,
        "stop_distance_pct": stop_distance_pct,
        "estimated_liquidation_price": est_liq,
        "liq_before_stop": liq_before_stop,
    }


def average_entry_price(
    buys: Sequence[Mapping[str, float]],
    *,
    new_price: Optional[float] = None,
    target_average: Optional[float] = None,
) -> dict[str, Any]:
    """Estimate weighted average entry price across buys, with optional target-average calculation."""
    if not isinstance(buys, Sequence) or isinstance(buys, (str, bytes)) or len(buys) == 0:
        raise ValueError("buys must be a non-empty sequence")

    total_qty = 0.0
    total_cost = 0.0
    for item in buys:
        if not isinstance(item, Mapping) or "price" not in item or "quantity" not in item:
            raise ValueError("Each buy must provide 'price' and 'quantity'")
        p = _assert_finite(item["price"], "buy.price")
        q = _assert_finite(item["quantity"], "buy.quantity")
        if not (p > 0.0) or not (q > 0.0):
            raise ValueError("Each buy price and quantity must be > 0")
        total_qty += q
        total_cost += p * q

    avg = total_cost / total_qty
    result: dict[str, Any] = {
        "estimate": True,
        "average_price": avg,
        "total_quantity": total_qty,
        "total_cost": total_cost,
        "additional_quantity": None,
        "additional_cost": None,
        "new_average_price": None,
    }

    if new_price is not None and target_average is not None:
        p_new = _assert_finite(new_price, "new_price")
        t_avg = _assert_finite(target_average, "target_average")
        if not (p_new > 0.0) or not (t_avg > 0.0) or not ((p_new < t_avg < avg) or (p_new > t_avg > avg)):
            raise ValueError("target_average must sit strictly between new_price and current average_price")
        add_qty = total_qty * (avg - t_avg) / (t_avg - p_new)
        add_cost = add_qty * p_new
        result["additional_quantity"] = add_qty
        result["additional_cost"] = add_cost
        result["new_average_price"] = (total_cost + add_cost) / (total_qty + add_qty)

    return result


def risk_reward_ratio(
    *,
    entry_price: float,
    stop_price: float,
    target_price: float,
    fee_rate: float = 0.0,
    side: str = "long",
) -> dict[str, Any]:
    """Estimate raw and fee-adjusted risk-to-reward ratio and breakeven win rate."""
    is_long = _assert_side(side)
    e = _assert_finite(entry_price, "entry_price")
    s = _assert_finite(stop_price, "stop_price")
    t = _assert_finite(target_price, "target_price")
    fee = _assert_finite(fee_rate, "fee_rate")

    valid_order = (s < e < t) if is_long else (t < e < s)
    if not (e > 0.0) or not (s > 0.0) or not (t > 0.0) or fee < 0.0 or not valid_order:
        raise ValueError("Invalid risk-reward inputs")

    risk = abs(e - s)
    reward = abs(t - e)
    ratio = reward / risk
    be_win = 1.0 / (1.0 + ratio)

    raw_fee_adj = (reward - (e * fee + t * fee)) / (risk + (e * fee + s * fee))
    fee_adj_ratio = raw_fee_adj if raw_fee_adj > 0.0 else None
    fee_adj_win = (1.0 / (1.0 + fee_adj_ratio)) if fee_adj_ratio is not None else 1.0

    return {
        "estimate": True,
        "side": side,
        "risk": risk,
        "reward": reward,
        "ratio": ratio,
        "breakeven_win_rate": be_win,
        "fee_adjusted_ratio": fee_adj_ratio,
        "fee_adjusted_breakeven_win_rate": fee_adj_win,
    }
