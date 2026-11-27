/**
 * coinpopbit-futures-math — Deterministic perpetual futures math estimates.
 * Matches the formulas on https://coinpopbit.com/ calculators.
 * Pure math only: no network access, no exchange defaults, no market data.
 */

const VALID_SIDES = new Set(['long', 'short']);
const VALID_STYLES = new Set(['fee', 'mmr', 'add']);

function assertFinite(value, name) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new RangeError(`${name} must be a finite number`);
  }
}

function assertSide(side) {
  if (!VALID_SIDES.has(side)) {
    throw new RangeError(`side must be 'long' or 'short'`);
  }
  return side === 'long';
}

function assertStyle(style) {
  if (!VALID_STYLES.has(style)) {
    throw new RangeError(`style must be 'fee', 'mmr', or 'add'`);
  }
  return style;
}

/**
 * Raw isolated liquidation price before wrong-side / zero clamping.
 * Formula families:
 *   'fee': (E*q -/+ (E*q/L + X)) / (q * (1 -/+ mmr -/+ feeRate))
 *   'mmr': (E*q -/+ E*q/L -/+ X/(1 -/+ feeRate)) / (q * (1 -/+ mmr))
 *   'add': E * (1 +/- mmr -/+ 1/L) -/+ X/q
 */
function rawIsolatedLiq(style, isLong, E, L, q, mmr, feeRate, X) {
  if (style === 'add') {
    return isLong
      ? E * (1 + mmr - 1 / L) - X / q
      : E * (1 - mmr + 1 / L) + X / q;
  }
  if (style === 'mmr') {
    return isLong
      ? (E * q - (E * q) / L - X / (1 - feeRate)) / (q - q * mmr)
      : (E * q + (E * q) / L + X / (1 + feeRate)) / (q + q * mmr);
  }
  const M = (E * q) / L + X;
  return isLong
    ? (E * q - M) / (q * (1 - mmr - feeRate))
    : (E * q + M) / (q * (1 + mmr + feeRate));
}

/**
 * Estimate isolated-margin liquidation price, bankruptcy price, margin, and max isolated loss.
 */
export function isolatedLiquidationPrice({
  side = 'long',
  entryPrice,
  leverage,
  notional,
  mmr,
  feeRate = 0,
  extraMargin = 0,
  style = 'fee',
}) {
  const isLong = assertSide(side);
  const st = assertStyle(style);
  assertFinite(entryPrice, 'entryPrice');
  assertFinite(leverage, 'leverage');
  assertFinite(notional, 'notional');
  assertFinite(mmr, 'mmr');
  assertFinite(feeRate, 'feeRate');
  assertFinite(extraMargin, 'extraMargin');

  if (
    !(entryPrice > 0) ||
    !(leverage >= 1) ||
    !(notional > 0) ||
    extraMargin < 0 ||
    mmr < 0 ||
    feeRate < 0 ||
    feeRate >= 1 ||
    (st === 'fee' ? mmr + feeRate >= 1 : mmr >= 1)
  ) {
    throw new RangeError('Invalid isolated liquidation inputs');
  }

  const quantity = notional / entryPrice;
  const rawLiq = rawIsolatedLiq(st, isLong, entryPrice, leverage, quantity, mmr, feeRate, extraMargin);

  if (!Number.isFinite(rawLiq)) {
    throw new RangeError('Liquidation price is not finite');
  }
  if (isLong ? rawLiq >= entryPrice : rawLiq <= entryPrice) {
    throw new RangeError('Maintenance margin reaches or exceeds initial margin (liquidation on wrong side of entry)');
  }

  const liquidationPrice = rawLiq > 0 ? rawLiq : 0;
  const rawBk = isLong
    ? entryPrice * (1 - 1 / leverage) - extraMargin / quantity
    : entryPrice * (1 + 1 / leverage) + extraMargin / quantity;
  const bankruptcyPrice = rawBk > 0 ? rawBk : 0;
  const distancePct = liquidationPrice > 0 ? (liquidationPrice / entryPrice - 1) * 100 : -100;
  const initialMargin = notional / leverage + extraMargin;
  const maintenanceMargin = notional * mmr;
  // Isolated liquidation forfeits the entire committed isolated margin (initial + extra).
  const maxIsolatedLoss = initialMargin;

  return {
    estimate: true,
    style: st,
    side,
    quantity,
    liquidationPrice,
    bankruptcyPrice,
    distancePct,
    initialMargin,
    maintenanceMargin,
    maxIsolatedLoss,
  };
}

/**
 * Estimate fee- and funding-inclusive breakeven exit price.
 */
export function breakevenPrice({
  side = 'long',
  entryPrice,
  openFeeRate = 0,
  closeFeeRate = 0,
  fundingRate = 0,
  settlements = 0,
  fundingFraction,
}) {
  const isLong = assertSide(side);
  assertFinite(entryPrice, 'entryPrice');
  assertFinite(openFeeRate, 'openFeeRate');
  assertFinite(closeFeeRate, 'closeFeeRate');

  if (!(entryPrice > 0) || openFeeRate < 0 || closeFeeRate < 0 || closeFeeRate >= 1) {
    throw new RangeError('Invalid breakeven inputs');
  }

  let F;
  if (fundingFraction !== undefined) {
    assertFinite(fundingFraction, 'fundingFraction');
    F = fundingFraction;
  } else {
    assertFinite(fundingRate, 'fundingRate');
    assertFinite(settlements, 'settlements');
    if (settlements < 0) {
      throw new RangeError('settlements must be >= 0');
    }
    F = fundingRate * settlements * (isLong ? 1 : -1);
  }

  const price = isLong
    ? (entryPrice * (1 + openFeeRate + F)) / (1 - closeFeeRate)
    : (entryPrice * (1 - openFeeRate - F)) / (1 + closeFeeRate);

  if (!Number.isFinite(price) || !(price > 0)) {
    throw new RangeError('Breakeven price is not positive and finite');
  }

  const movePct = (price / entryPrice - 1) * 100;
  return {
    estimate: true,
    side,
    breakevenPrice: price,
    fundingFraction: F,
    movePct,
  };
}

/**
 * Estimate round-trip trading fees (entry notional * openFeeRate + quantity * exitPrice * closeFeeRate).
 */
export function roundTripFee({
  entryPrice,
  exitPrice,
  notional,
  openFeeRate = 0,
  closeFeeRate = 0,
}) {
  assertFinite(entryPrice, 'entryPrice');
  assertFinite(exitPrice, 'exitPrice');
  assertFinite(notional, 'notional');
  assertFinite(openFeeRate, 'openFeeRate');
  assertFinite(closeFeeRate, 'closeFeeRate');

  if (!(entryPrice > 0) || !(exitPrice > 0) || !(notional > 0) || openFeeRate < 0 || closeFeeRate < 0) {
    throw new RangeError('Invalid round-trip fee inputs');
  }

  const quantity = notional / entryPrice;
  const openFee = notional * openFeeRate;
  const closeFee = quantity * exitPrice * closeFeeRate;
  const totalFee = openFee + closeFee;

  return {
    estimate: true,
    quantity,
    openFee,
    closeFee,
    totalFee,
  };
}

/**
 * Estimate risk-based position size with entry and stop-exit fees, plus liquidation-before-stop check.
 */
export function positionSizeByRisk({
  side = 'long',
  balance,
  riskPct,
  entryPrice,
  stopPrice,
  leverage,
  openFeeRate = 0,
  closeFeeRate = 0,
  mmr = 0.005,
  liquidationFeeRate = closeFeeRate,
  style = 'fee',
}) {
  const isLong = assertSide(side);
  const st = assertStyle(style);
  assertFinite(balance, 'balance');
  assertFinite(riskPct, 'riskPct');
  assertFinite(entryPrice, 'entryPrice');
  assertFinite(stopPrice, 'stopPrice');
  assertFinite(leverage, 'leverage');
  assertFinite(openFeeRate, 'openFeeRate');
  assertFinite(closeFeeRate, 'closeFeeRate');
  assertFinite(mmr, 'mmr');
  assertFinite(liquidationFeeRate, 'liquidationFeeRate');

  const riskAmount = (balance * riskPct) / 100;
  const perUnitLoss = (isLong ? entryPrice - stopPrice : stopPrice - entryPrice)
    + entryPrice * openFeeRate
    + stopPrice * closeFeeRate;

  if (
    !(riskAmount > 0) ||
    !(entryPrice > 0) ||
    !(stopPrice > 0) ||
    !(leverage >= 1) ||
    openFeeRate < 0 ||
    closeFeeRate < 0 ||
    !(perUnitLoss > 0) ||
    (isLong ? stopPrice >= entryPrice : stopPrice <= entryPrice) ||
    mmr < 0 ||
    liquidationFeeRate < 0 ||
    liquidationFeeRate >= 1 ||
    (st === 'fee' ? mmr + liquidationFeeRate >= 1 : mmr >= 1)
  ) {
    throw new RangeError('Invalid position size inputs');
  }

  const quantity = riskAmount / perUnitLoss;
  const notional = quantity * entryPrice;
  const margin = notional / leverage;
  const stopDistancePct = (Math.abs(entryPrice - stopPrice) / entryPrice) * 100;

  const rawLiq = rawIsolatedLiq(st, isLong, entryPrice, leverage, quantity, mmr, liquidationFeeRate, 0);
  const wrongSide = !Number.isFinite(rawLiq) || (isLong ? rawLiq >= entryPrice : rawLiq <= entryPrice);
  const estimatedLiquidationPrice = !wrongSide && rawLiq > 0 ? rawLiq : null;
  const liqBeforeStop = wrongSide || (rawLiq > 0 && (isLong ? rawLiq >= stopPrice : rawLiq <= stopPrice));

  return {
    estimate: true,
    style: st,
    side,
    riskAmount,
    quantity,
    notional,
    margin,
    marginOfBalance: margin / balance,
    stopDistancePct,
    estimatedLiquidationPrice,
    liqBeforeStop,
  };
}

/**
 * Estimate weighted average entry price across buys, with optional target-average add calculation.
 */
export function averageEntryPrice(buys, options = {}) {
  if (!Array.isArray(buys) || buys.length === 0) {
    throw new RangeError('buys must be a non-empty array');
  }

  let totalQuantity = 0;
  let totalCost = 0;
  for (const item of buys) {
    if (!item || typeof item !== 'object') {
      throw new RangeError('Each buy must be an object with price and quantity');
    }
    const { price, quantity } = item;
    assertFinite(price, 'buy.price');
    assertFinite(quantity, 'buy.quantity');
    if (!(price > 0) || !(quantity > 0)) {
      throw new RangeError('Each buy price and quantity must be > 0');
    }
    totalQuantity += quantity;
    totalCost += price * quantity;
  }

  const avg = totalCost / totalQuantity;
  const result = {
    estimate: true,
    averagePrice: avg,
    totalQuantity,
    totalCost,
    additionalQuantity: null,
    additionalCost: null,
    newAveragePrice: null,
  };

  if (options && options.newPrice !== undefined && options.targetAverage !== undefined) {
    const P = options.newPrice;
    const T = options.targetAverage;
    assertFinite(P, 'newPrice');
    assertFinite(T, 'targetAverage');
    if (!(P > 0) || !(T > 0) || !((P < T && T < avg) || (P > T && T > avg))) {
      throw new RangeError('targetAverage must sit strictly between newPrice and current averagePrice');
    }
    const addQty = (totalQuantity * (avg - T)) / (T - P);
    const addCost = addQty * P;
    result.additionalQuantity = addQty;
    result.additionalCost = addCost;
    result.newAveragePrice = (totalCost + addCost) / (totalQuantity + addQty);
  }

  return result;
}

/**
 * Estimate raw and fee-adjusted risk-to-reward ratio and breakeven win rate.
 */
export function riskRewardRatio({
  side = 'long',
  entryPrice,
  stopPrice,
  targetPrice,
  feeRate = 0,
}) {
  const isLong = assertSide(side);
  assertFinite(entryPrice, 'entryPrice');
  assertFinite(stopPrice, 'stopPrice');
  assertFinite(targetPrice, 'targetPrice');
  assertFinite(feeRate, 'feeRate');

  if (
    !(entryPrice > 0) ||
    !(stopPrice > 0) ||
    !(targetPrice > 0) ||
    feeRate < 0 ||
    (isLong ? !(stopPrice < entryPrice && targetPrice > entryPrice) : !(stopPrice > entryPrice && targetPrice < entryPrice))
  ) {
    throw new RangeError('Invalid risk-reward inputs');
  }

  const risk = Math.abs(entryPrice - stopPrice);
  const reward = Math.abs(targetPrice - entryPrice);
  const ratio = reward / risk;
  const breakevenWinRate = 1 / (1 + ratio);

  const rawFeeAdjusted = (reward - (entryPrice * feeRate + targetPrice * feeRate))
    / (risk + (entryPrice * feeRate + stopPrice * feeRate));
  const feeAdjustedRatio = rawFeeAdjusted > 0 ? rawFeeAdjusted : null;
  const feeAdjustedBreakevenWinRate = feeAdjustedRatio !== null ? 1 / (1 + feeAdjustedRatio) : 1;

  return {
    estimate: true,
    side,
    risk,
    reward,
    ratio,
    breakevenWinRate,
    feeAdjustedRatio,
    feeAdjustedBreakevenWinRate,
  };
}
