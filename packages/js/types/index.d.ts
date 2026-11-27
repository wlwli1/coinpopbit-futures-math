export type PositionSide = 'long' | 'short';
export type LiquidationStyle = 'fee' | 'mmr' | 'add';

export interface IsolatedLiquidationInput {
  side?: PositionSide;
  entryPrice: number;
  leverage: number;
  notional: number;
  mmr: number;
  feeRate?: number;
  extraMargin?: number;
  style?: LiquidationStyle;
}

export interface IsolatedLiquidationResult {
  estimate: true;
  style: LiquidationStyle;
  side: PositionSide;
  quantity: number;
  liquidationPrice: number;
  bankruptcyPrice: number;
  distancePct: number;
  initialMargin: number;
  maintenanceMargin: number;
  maxIsolatedLoss: number;
}

export interface BreakevenInput {
  side?: PositionSide;
  entryPrice: number;
  openFeeRate?: number;
  closeFeeRate?: number;
  fundingRate?: number;
  settlements?: number;
  fundingFraction?: number;
}

export interface BreakevenResult {
  estimate: true;
  side: PositionSide;
  breakevenPrice: number;
  fundingFraction: number;
  movePct: number;
}

export interface RoundTripFeeInput {
  entryPrice: number;
  exitPrice: number;
  notional: number;
  openFeeRate?: number;
  closeFeeRate?: number;
}

export interface RoundTripFeeResult {
  estimate: true;
  quantity: number;
  openFee: number;
  closeFee: number;
  totalFee: number;
}

export interface PositionSizeInput {
  side?: PositionSide;
  balance: number;
  riskPct: number;
  entryPrice: number;
  stopPrice: number;
  leverage: number;
  openFeeRate?: number;
  closeFeeRate?: number;
  mmr?: number;
  liquidationFeeRate?: number;
  style?: LiquidationStyle;
}

export interface PositionSizeResult {
  estimate: true;
  style: LiquidationStyle;
  side: PositionSide;
  riskAmount: number;
  quantity: number;
  notional: number;
  margin: number;
  marginOfBalance: number;
  stopDistancePct: number;
  estimatedLiquidationPrice: number | null;
  liqBeforeStop: boolean;
}

export interface BuyEntry {
  price: number;
  quantity: number;
}

export interface TargetAverageOptions {
  newPrice?: number;
  targetAverage?: number;
}

export interface AverageEntryResult {
  estimate: true;
  averagePrice: number;
  totalQuantity: number;
  totalCost: number;
  additionalQuantity: number | null;
  additionalCost: number | null;
  newAveragePrice: number | null;
}

export interface RiskRewardInput {
  side?: PositionSide;
  entryPrice: number;
  stopPrice: number;
  targetPrice: number;
  feeRate?: number;
}

export interface RiskRewardResult {
  estimate: true;
  side: PositionSide;
  risk: number;
  reward: number;
  ratio: number;
  breakevenWinRate: number;
  feeAdjustedRatio: number | null;
  feeAdjustedBreakevenWinRate: number;
}

export function isolatedLiquidationPrice(input: IsolatedLiquidationInput): IsolatedLiquidationResult;
export function breakevenPrice(input: BreakevenInput): BreakevenResult;
export function roundTripFee(input: RoundTripFeeInput): RoundTripFeeResult;
export function positionSizeByRisk(input: PositionSizeInput): PositionSizeResult;
export function averageEntryPrice(buys: BuyEntry[], options?: TargetAverageOptions): AverageEntryResult;
export function riskRewardRatio(input: RiskRewardInput): RiskRewardResult;
