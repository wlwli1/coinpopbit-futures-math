import json
import math
import pathlib
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "packages" / "python" / "src"))

from coinpopbit_futures_math import (  # noqa: E402
    average_entry_price,
    breakeven_price,
    isolated_liquidation_price,
    position_size_by_risk,
    risk_reward_ratio,
    round_trip_fee,
)

VECTORS = json.loads((ROOT / "tests" / "vectors.json").read_text(encoding="utf-8"))
TOL = float(VECTORS.get("tolerance", 1e-9))

CAMEL_TO_SNAKE = {
    "entryPrice": "entry_price",
    "feeRate": "fee_rate",
    "extraMargin": "extra_margin",
    "openFeeRate": "open_fee_rate",
    "closeFeeRate": "close_fee_rate",
    "fundingRate": "funding_rate",
    "fundingFraction": "funding_fraction",
    "exitPrice": "exit_price",
    "riskPct": "risk_pct",
    "stopPrice": "stop_price",
    "liquidationFeeRate": "liquidation_fee_rate",
    "targetPrice": "target_price",
    "newPrice": "new_price",
    "targetAverage": "target_average",
    "liquidationPrice": "liquidation_price",
    "bankruptcyPrice": "bankruptcy_price",
    "distancePct": "distance_pct",
    "initialMargin": "initial_margin",
    "maintenanceMargin": "maintenance_margin",
    "maxIsolatedLoss": "max_isolated_loss",
    "breakevenPrice": "breakeven_price",
    "movePct": "move_pct",
    "openFee": "open_fee",
    "closeFee": "close_fee",
    "totalFee": "total_fee",
    "riskAmount": "risk_amount",
    "marginOfBalance": "margin_of_balance",
    "stopDistancePct": "stop_distance_pct",
    "estimatedLiquidationPrice": "estimated_liquidation_price",
    "liqBeforeStop": "liq_before_stop",
    "averagePrice": "average_price",
    "totalQuantity": "total_quantity",
    "totalCost": "total_cost",
    "additionalQuantity": "additional_quantity",
    "additionalCost": "additional_cost",
    "newAveragePrice": "new_average_price",
    "breakevenWinRate": "breakeven_win_rate",
    "feeAdjustedRatio": "fee_adjusted_ratio",
    "feeAdjustedBreakevenWinRate": "fee_adjusted_breakeven_win_rate",
}


def to_snake_dict(d):
    return {CAMEL_TO_SNAKE.get(k, k): v for k, v in d.items()}


class SharedVectorsTest(unittest.TestCase):
    def assert_close(self, actual, expected, label):
        if isinstance(expected, (int, float)) and not isinstance(expected, bool):
            self.assertIsInstance(actual, (int, float), f"{label}: expected number")
            self.assertFalse(isinstance(actual, bool), f"{label}: unexpected bool")
            self.assertTrue(
                math.isclose(actual, expected, rel_tol=TOL, abs_tol=TOL),
                f"{label}: actual={actual} vs expected={expected} (tol={TOL})",
            )
        else:
            self.assertEqual(actual, expected, f"{label}: actual={actual} vs expected={expected}")

    def _run_suite(self, suite_name, fn, cases, invoke):
        for tc in cases:
            label = f"{suite_name} :: {tc['name']}"
            with self.subTest(case=label):
                if tc.get("expectError"):
                    with self.assertRaises(ValueError):
                        invoke(fn, tc)
                else:
                    out = invoke(fn, tc)
                    self.assertTrue(out["estimate"], f"{label}: estimate flag must be True")
                    for k, v in tc["expected"].items():
                        py_k = CAMEL_TO_SNAKE.get(k, k)
                        self.assert_close(out[py_k], v, f"{label}.{py_k}")

    def test_isolated_liquidation_price(self):
        self._run_suite(
            "isolated_liquidation_price",
            isolated_liquidation_price,
            VECTORS["isolatedLiquidationPrice"],
            lambda fn, tc: fn(**to_snake_dict(tc["input"])),
        )

    def test_breakeven_price(self):
        self._run_suite(
            "breakeven_price",
            breakeven_price,
            VECTORS["breakevenPrice"],
            lambda fn, tc: fn(**to_snake_dict(tc["input"])),
        )

    def test_round_trip_fee(self):
        self._run_suite(
            "round_trip_fee",
            round_trip_fee,
            VECTORS["roundTripFee"],
            lambda fn, tc: fn(**to_snake_dict(tc["input"])),
        )

    def test_position_size_by_risk(self):
        self._run_suite(
            "position_size_by_risk",
            position_size_by_risk,
            VECTORS["positionSizeByRisk"],
            lambda fn, tc: fn(**to_snake_dict(tc["input"])),
        )

    def test_average_entry_price(self):
        self._run_suite(
            "average_entry_price",
            average_entry_price,
            VECTORS["averageEntryPrice"],
            lambda fn, tc: fn(tc["buys"], **to_snake_dict(tc.get("options", {}))),
        )

    def test_risk_reward_ratio(self):
        self._run_suite(
            "risk_reward_ratio",
            risk_reward_ratio,
            VECTORS["riskRewardRatio"],
            lambda fn, tc: fn(**to_snake_dict(tc["input"])),
        )


if __name__ == "__main__":
    unittest.main()
