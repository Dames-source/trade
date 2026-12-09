import type {
  AccountState,
  AccountType,
  ClosedTrade,
  JournalMetrics,
  Position,
  RiskConfig,
  SymbolCode,
  SymbolSpec,
} from '../types/trading';

export const SYMBOL_SPECS: Record<SymbolCode, SymbolSpec> = {
  XAUUSD: {
    code: 'XAUUSD',
    name: 'Gold Spot vs US Dollar',
    category: 'Metals',
    digits: 2,
    point: 0.01,
    pipSize: 0.1,
    contractSize: 100,
    volumeMin: 0.01,
    volumeMax: 50,
    volumeStep: 0.01,
    tickValue: 1.0,
    tickSize: 0.01,
    baseSpreadPoints: 18,
    basePrice: 2648.4,
    atrTypical: 4.2,
  },
  EURUSD: {
    code: 'EURUSD',
    name: 'Euro vs US Dollar',
    category: 'Forex',
    digits: 5,
    point: 0.00001,
    pipSize: 0.0001,
    contractSize: 100000,
    volumeMin: 0.01,
    volumeMax: 100,
    volumeStep: 0.01,
    tickValue: 1.0,
    tickSize: 0.00001,
    baseSpreadPoints: 9,
    basePrice: 1.0584,
    atrTypical: 0.0014,
  },
  GBPUSD: {
    code: 'GBPUSD',
    name: 'British Pound vs US Dollar',
    category: 'Forex',
    digits: 5,
    point: 0.00001,
    pipSize: 0.0001,
    contractSize: 100000,
    volumeMin: 0.01,
    volumeMax: 100,
    volumeStep: 0.01,
    tickValue: 1.0,
    tickSize: 0.00001,
    baseSpreadPoints: 12,
    basePrice: 1.2642,
    atrTypical: 0.0018,
  },
  USDJPY: {
    code: 'USDJPY',
    name: 'US Dollar vs Japanese Yen',
    category: 'Forex',
    digits: 3,
    point: 0.001,
    pipSize: 0.01,
    contractSize: 100000,
    volumeMin: 0.01,
    volumeMax: 100,
    volumeStep: 0.01,
    tickValue: 0.65,
    tickSize: 0.001,
    baseSpreadPoints: 11,
    basePrice: 154.32,
    atrTypical: 0.22,
  },
  US30: {
    code: 'US30',
    name: 'Dow Jones Industrial Average',
    category: 'Indices',
    digits: 1,
    point: 0.1,
    pipSize: 1.0,
    contractSize: 1,
    volumeMin: 0.01,
    volumeMax: 50,
    volumeStep: 0.01,
    tickValue: 0.1,
    tickSize: 0.1,
    baseSpreadPoints: 25,
    basePrice: 43420.0,
    atrTypical: 68.0,
  },
  NAS100: {
    code: 'NAS100',
    name: 'Nasdaq 100 Tech Index',
    category: 'Indices',
    digits: 1,
    point: 0.1,
    pipSize: 1.0,
    contractSize: 1,
    volumeMin: 0.01,
    volumeMax: 50,
    volumeStep: 0.01,
    tickValue: 0.1,
    tickSize: 0.1,
    baseSpreadPoints: 18,
    basePrice: 20680.0,
    atrTypical: 44.0,
  },
};

export function getAccountScaleMultiplier(accountType: AccountType): number {
  if (accountType === 'MICRO') return 0.1;
  if (accountType === 'CENT') return 0.01;
  return 1.0;
}

export function normalizeLots(rawLots: number, spec: SymbolSpec): number {
  if (!Number.isFinite(rawLots) || rawLots <= 0) {
    return spec.volumeMin;
  }
  const stepped = Math.floor(rawLots / spec.volumeStep + 1e-9) * spec.volumeStep;
  const clamped = Math.max(spec.volumeMin, Math.min(spec.volumeMax, stepped));
  return Number(clamped.toFixed(2));
}

export function calculateNormalizedLotSize(params: {
  equity: number;
  riskPercent: number;
  slDistancePrice: number;
  symbolSpec: SymbolSpec;
  accountType: AccountType;
  lotMultiplier?: number;
  fixedLotSize?: number;
}): number {
  const {
    equity,
    riskPercent,
    slDistancePrice,
    symbolSpec,
    accountType,
    lotMultiplier = 1.0,
    fixedLotSize = 0,
  } = params;

  if (fixedLotSize > 0) {
    return normalizeLots(fixedLotSize, symbolSpec);
  }

  if (equity <= 0 || riskPercent <= 0 || slDistancePrice <= 0) {
    return symbolSpec.volumeMin;
  }

  const riskMoney = equity * (riskPercent / 100);
  const slTicks = slDistancePrice / symbolSpec.tickSize;
  const effectiveTickValue = symbolSpec.tickValue * getAccountScaleMultiplier(accountType);

  if (slTicks <= 0 || effectiveTickValue <= 0) {
    return symbolSpec.volumeMin;
  }

  const rawLots = (riskMoney / (slTicks * effectiveTickValue)) * Math.max(0.1, lotMultiplier);
  return normalizeLots(rawLots, symbolSpec);
}

export function calculatePositionProfit(params: {
  side: 'BUY' | 'SELL';
  openPrice: number;
  closePrice: number;
  volume: number;
  symbolSpec: SymbolSpec;
  accountType: AccountType;
}): number {
  const { side, openPrice, closePrice, volume, symbolSpec, accountType } = params;
  const diff = side === 'BUY' ? closePrice - openPrice : openPrice - closePrice;
  const ticks = diff / symbolSpec.tickSize;
  const tickVal = symbolSpec.tickValue * getAccountScaleMultiplier(accountType);
  return Number((ticks * tickVal * volume).toFixed(2));
}

export function calculateRequiredMargin(params: {
  price: number;
  volume: number;
  symbolSpec: SymbolSpec;
  accountType: AccountType;
  leverage: number;
}): number {
  const { price, volume, symbolSpec, accountType, leverage } = params;
  const scale = getAccountScaleMultiplier(accountType);
  const notional = price * symbolSpec.contractSize * scale * volume;
  return Number((notional / Math.max(1, leverage)).toFixed(2));
}

export function evaluateKillSwitch(
  account: AccountState,
  risk: RiskConfig
): {
  triggered: boolean;
  reason: string | null;
  dailyDrawdownPct: number;
  maxDrawdownPct: number;
} {
  const dailyDrawdownPct =
    account.dailyStartBalance > 0
      ? Math.max(0, ((account.dailyStartBalance - account.equity) / account.dailyStartBalance) * 100)
      : 0;

  const maxDrawdownPct =
    account.peakEquity > 0
      ? Math.max(0, ((account.peakEquity - account.equity) / account.peakEquity) * 100)
      : 0;

  if (dailyDrawdownPct >= risk.dailyLossLimitPercent) {
    return {
      triggered: true,
      reason: `Daily loss limit hit (${dailyDrawdownPct.toFixed(2)}% >= ${risk.dailyLossLimitPercent.toFixed(2)}%)`,
      dailyDrawdownPct,
      maxDrawdownPct,
    };
  }

  if (maxDrawdownPct >= risk.maxDrawdownPercent) {
    return {
      triggered: true,
      reason: `Max equity drawdown ceiling hit (${maxDrawdownPct.toFixed(2)}% >= ${risk.maxDrawdownPercent.toFixed(2)}%)`,
      dailyDrawdownPct,
      maxDrawdownPct,
    };
  }

  return {
    triggered: false,
    reason: null,
    dailyDrawdownPct,
    maxDrawdownPct,
  };
}

export function checkExecutionGuards(params: {
  spreadPoints: number;
  utcHour: number;
  isNewsWindow?: boolean;
  risk: RiskConfig;
}): { allowed: boolean; blockReason: string | null } {
  const { spreadPoints, utcHour, isNewsWindow = false, risk } = params;

  if (spreadPoints > risk.maxSpreadPoints) {
    return {
      allowed: false,
      blockReason: `Spread ${spreadPoints.toFixed(0)} pts exceeds max guard (${risk.maxSpreadPoints} pts)`,
    };
  }

  if (risk.sessionFilterEnabled) {
    const { tradingStartHourUtc, tradingEndHourUtc } = risk;
    const inSession =
      tradingStartHourUtc <= tradingEndHourUtc
        ? utcHour >= tradingStartHourUtc && utcHour <= tradingEndHourUtc
        : utcHour >= tradingStartHourUtc || utcHour <= tradingEndHourUtc;

    if (!inSession) {
      return {
        allowed: false,
        blockReason: `Outside session window (${tradingStartHourUtc}:00-${tradingEndHourUtc}:00 UTC)`,
      };
    }
  }

  if (risk.newsBlackoutEnabled && isNewsWindow) {
    return {
      allowed: false,
      blockReason: `High-impact news blackout active (+/- ${risk.newsBlackoutMinutes}m)`,
    };
  }

  return { allowed: true, blockReason: null };
}

export function manageOpenPositionTick(params: {
  position: Position;
  bid: number;
  ask: number;
  currentAtr: number;
  spec: SymbolSpec;
  risk: RiskConfig;
  accountEquity?: number;
}): {
  updatedPosition: Position;
  partialCloseTrade: ClosedTrade | null;
  fullCloseTrade: ClosedTrade | null;
} {
  const { position, bid, ask, currentAtr, spec, risk, accountEquity } = params;
  const pos: Position = { ...position };
  const exitPrice = pos.side === 'BUY' ? bid : ask;
  const spread = Math.max(spec.point, ask - bid);
  pos.currentPrice = exitPrice;

  const initialSlDist = Math.max(
    spec.point * 10,
    pos.atrAtEntry > 0 ? pos.atrAtEntry * risk.atrSlMultiplier : Math.abs(pos.openPrice - pos.sl)
  );

  const favorableMove =
    pos.side === 'BUY' ? exitPrice - pos.openPrice : pos.openPrice - exitPrice;
  pos.rrCurrent = Number((favorableMove / initialSlDist).toFixed(2));

  // Check Stop Loss or Take Profit hit first
  if (pos.side === 'BUY') {
    if (pos.sl > 0 && bid <= pos.sl) {
      const profit = calculatePositionProfit({
        side: 'BUY',
        openPrice: pos.openPrice,
        closePrice: pos.sl,
        volume: pos.volume,
        symbolSpec: spec,
        accountType: risk.accountType,
      });
      const reason = pos.breakEvenApplied && pos.sl >= pos.openPrice ? (pos.sl > pos.openPrice + spread * 2 ? 'TRAILING' : 'BE') : 'SL';
      return {
        updatedPosition: pos,
        partialCloseTrade: null,
        fullCloseTrade: {
          ticket: pos.ticket,
          symbol: pos.symbol,
          side: pos.side,
          volume: pos.volume,
          openPrice: pos.openPrice,
          closePrice: pos.sl,
          sl: pos.sl,
          tp: pos.tp,
          openTime: pos.openTime,
          closeTime: Math.floor(Date.now() / 1000),
          profit,
          pips: Number(((pos.sl - pos.openPrice) / spec.pipSize).toFixed(1)),
          rrAchieved: Number(((pos.sl - pos.openPrice) / initialSlDist).toFixed(2)),
          strategyId: pos.strategyId,
          closeReason: reason,
        },
      };
    }
    if (pos.tp > 0 && bid >= pos.tp) {
      const profit = calculatePositionProfit({
        side: 'BUY',
        openPrice: pos.openPrice,
        closePrice: pos.tp,
        volume: pos.volume,
        symbolSpec: spec,
        accountType: risk.accountType,
      });
      return {
        updatedPosition: pos,
        partialCloseTrade: null,
        fullCloseTrade: {
          ticket: pos.ticket,
          symbol: pos.symbol,
          side: pos.side,
          volume: pos.volume,
          openPrice: pos.openPrice,
          closePrice: pos.tp,
          sl: pos.sl,
          tp: pos.tp,
          openTime: pos.openTime,
          closeTime: Math.floor(Date.now() / 1000),
          profit,
          pips: Number(((pos.tp - pos.openPrice) / spec.pipSize).toFixed(1)),
          rrAchieved: Number(((pos.tp - pos.openPrice) / initialSlDist).toFixed(2)),
          strategyId: pos.strategyId,
          closeReason: 'TP',
        },
      };
    }
  } else {
    if (pos.sl > 0 && ask >= pos.sl) {
      const profit = calculatePositionProfit({
        side: 'SELL',
        openPrice: pos.openPrice,
        closePrice: pos.sl,
        volume: pos.volume,
        symbolSpec: spec,
        accountType: risk.accountType,
      });
      const reason = pos.breakEvenApplied && pos.sl <= pos.openPrice ? (pos.sl < pos.openPrice - spread * 2 ? 'TRAILING' : 'BE') : 'SL';
      return {
        updatedPosition: pos,
        partialCloseTrade: null,
        fullCloseTrade: {
          ticket: pos.ticket,
          symbol: pos.symbol,
          side: pos.side,
          volume: pos.volume,
          openPrice: pos.openPrice,
          closePrice: pos.sl,
          sl: pos.sl,
          tp: pos.tp,
          openTime: pos.openTime,
          closeTime: Math.floor(Date.now() / 1000),
          profit,
          pips: Number(((pos.openPrice - pos.sl) / spec.pipSize).toFixed(1)),
          rrAchieved: Number(((pos.openPrice - pos.sl) / initialSlDist).toFixed(2)),
          strategyId: pos.strategyId,
          closeReason: reason,
        },
      };
    }
    if (pos.tp > 0 && ask <= pos.tp) {
      const profit = calculatePositionProfit({
        side: 'SELL',
        openPrice: pos.openPrice,
        closePrice: pos.tp,
        volume: pos.volume,
        symbolSpec: spec,
        accountType: risk.accountType,
      });
      return {
        updatedPosition: pos,
        partialCloseTrade: null,
        fullCloseTrade: {
          ticket: pos.ticket,
          symbol: pos.symbol,
          side: pos.side,
          volume: pos.volume,
          openPrice: pos.openPrice,
          closePrice: pos.tp,
          sl: pos.sl,
          tp: pos.tp,
          openTime: pos.openTime,
          closeTime: Math.floor(Date.now() / 1000),
          profit,
          pips: Number(((pos.openPrice - pos.tp) / spec.pipSize).toFixed(1)),
          rrAchieved: Number(((pos.openPrice - pos.tp) / initialSlDist).toFixed(2)),
          strategyId: pos.strategyId,
          closeReason: 'TP',
        },
      };
    }
  }

  // Active Per-Trade Loss Cut: close immediately when floating loss breaches maxLossPerTradePct
  if (risk.autoCloseOnLoss && risk.maxLossPerTradePct > 0) {
    const livePnl = calculatePositionProfit({
      side: pos.side,
      openPrice: pos.openPrice,
      closePrice: exitPrice,
      volume: pos.volume,
      symbolSpec: spec,
      accountType: risk.accountType,
    });
    const refEquity = accountEquity && accountEquity > 0 ? accountEquity : 10000;
    const maxLossMoney = refEquity * (risk.maxLossPerTradePct / 100);
    if (livePnl <= -maxLossMoney) {
      return {
        updatedPosition: pos,
        partialCloseTrade: null,
        fullCloseTrade: {
          ticket: pos.ticket,
          symbol: pos.symbol,
          side: pos.side,
          volume: pos.volume,
          openPrice: pos.openPrice,
          closePrice: exitPrice,
          sl: pos.sl,
          tp: pos.tp,
          openTime: pos.openTime,
          closeTime: Math.floor(Date.now() / 1000),
          profit: livePnl,
          pips: Number(
            (
              ((pos.side === 'BUY' ? exitPrice - pos.openPrice : pos.openPrice - exitPrice) /
                spec.pipSize)
            ).toFixed(1)
          ),
          rrAchieved: pos.rrCurrent,
          strategyId: pos.strategyId,
          closeReason: 'LOSS_CUT',
        },
      };
    }
  }

  let partialCloseTrade: ClosedTrade | null = null;

  // 1. Break-Even trigger at 1:1 RR (moves SL to entry + spread)
  if (risk.enableBreakEven && !pos.breakEvenApplied && pos.rrCurrent >= risk.breakEvenRr) {
    if (pos.side === 'BUY') {
      const beSl = Number((pos.openPrice + spread).toFixed(spec.digits));
      if (beSl > pos.sl) {
        pos.sl = beSl;
        pos.breakEvenApplied = true;
      }
    } else {
      const beSl = Number((pos.openPrice - spread).toFixed(spec.digits));
      if (pos.sl === 0 || beSl < pos.sl) {
        pos.sl = beSl;
        pos.breakEvenApplied = true;
      }
    }
  }

  // 2. Partial Close (50% volume at 1:1.5 RR)
  if (
    risk.enablePartialClose &&
    !pos.partialClosed &&
    pos.rrCurrent >= risk.partialCloseRr &&
    pos.volume >= spec.volumeMin * 2
  ) {
    const closeVol = normalizeLots(pos.volume * (risk.partialClosePct / 100), spec);
    const remainVol = normalizeLots(pos.volume - closeVol, spec);
    if (closeVol >= spec.volumeMin && remainVol >= spec.volumeMin) {
      const partialProfit = calculatePositionProfit({
        side: pos.side,
        openPrice: pos.openPrice,
        closePrice: exitPrice,
        volume: closeVol,
        symbolSpec: spec,
        accountType: risk.accountType,
      });
      pos.volume = remainVol;
      pos.partialClosed = true;
      partialCloseTrade = {
        ticket: pos.ticket * 10 + 1,
        symbol: pos.symbol,
        side: pos.side,
        volume: closeVol,
        openPrice: pos.openPrice,
        closePrice: exitPrice,
        sl: pos.sl,
        tp: pos.tp,
        openTime: pos.openTime,
        closeTime: Math.floor(Date.now() / 1000),
        profit: partialProfit,
        pips: Number(
          ((pos.side === 'BUY' ? exitPrice - pos.openPrice : pos.openPrice - exitPrice) / spec.pipSize).toFixed(1)
        ),
        rrAchieved: pos.rrCurrent,
        strategyId: pos.strategyId,
        closeReason: 'PARTIAL',
      };
    }
  }

  // 3. ATR Trailing Stop for runners
  if (risk.enableAtrTrailing && currentAtr > 0 && pos.rrCurrent >= 1.0) {
    const trailDist = currentAtr * risk.atrTrailingMult;
    if (pos.side === 'BUY') {
      const candidateSl = Number((bid - trailDist).toFixed(spec.digits));
      if (candidateSl > pos.sl && candidateSl > pos.openPrice) {
        pos.sl = candidateSl;
      }
    } else {
      const candidateSl = Number((ask + trailDist).toFixed(spec.digits));
      if ((pos.sl === 0 || candidateSl < pos.sl) && candidateSl < pos.openPrice) {
        pos.sl = candidateSl;
      }
    }
  }

  pos.profit = calculatePositionProfit({
    side: pos.side,
    openPrice: pos.openPrice,
    closePrice: exitPrice,
    volume: pos.volume,
    symbolSpec: spec,
    accountType: risk.accountType,
  });

  return {
    updatedPosition: pos,
    partialCloseTrade,
    fullCloseTrade: null,
  };
}

export function computeJournalMetrics(
  trades: ClosedTrade[],
  initialBalance: number
): JournalMetrics {
  if (trades.length === 0) {
    return {
      totalTrades: 0,
      winningTrades: 0,
      losingTrades: 0,
      winRate: 0,
      profitFactor: 0,
      sharpeRatio: 0,
      maxDrawdownPct: 0,
      netProfit: 0,
      grossProfit: 0,
      grossLoss: 0,
      expectancy: 0,
      avgWin: 0,
      avgLoss: 0,
    };
  }

  let grossProfit = 0;
  let grossLoss = 0;
  let winningTrades = 0;
  let losingTrades = 0;

  let equity = initialBalance;
  let peak = initialBalance;
  let maxDrawdownPct = 0;
  const returns: number[] = [];

  for (const t of trades) {
    if (t.profit >= 0) {
      grossProfit += t.profit;
      winningTrades++;
    } else {
      grossLoss += Math.abs(t.profit);
      losingTrades++;
    }
    const prevEq = equity;
    equity += t.profit;
    if (prevEq > 0) {
      returns.push(t.profit / prevEq);
    }
    if (equity > peak) peak = equity;
    if (peak > 0) {
      const dd = ((peak - equity) / peak) * 100;
      if (dd > maxDrawdownPct) maxDrawdownPct = dd;
    }
  }

  const netProfit = grossProfit - grossLoss;
  const winRate = (winningTrades / trades.length) * 100;
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 9.99 : 0;
  const avgWin = winningTrades > 0 ? grossProfit / winningTrades : 0;
  const avgLoss = losingTrades > 0 ? grossLoss / losingTrades : 0;
  const expectancy = netProfit / trades.length;

  let sharpeRatio = 0;
  if (returns.length >= 2) {
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
    const variance =
      returns.reduce((acc, r) => acc + (r - mean) * (r - mean), 0) / (returns.length - 1);
    const std = Math.sqrt(variance);
    if (std > 0) {
      // Annualize assuming ~252 trading periods
      sharpeRatio = (mean / std) * Math.sqrt(Math.min(252, returns.length * 4));
    }
  }

  return {
    totalTrades: trades.length,
    winningTrades,
    losingTrades,
    winRate: Number(winRate.toFixed(1)),
    profitFactor: Number(profitFactor.toFixed(2)),
    sharpeRatio: Number(sharpeRatio.toFixed(2)),
    maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
    netProfit: Number(netProfit.toFixed(2)),
    grossProfit: Number(grossProfit.toFixed(2)),
    grossLoss: Number(grossLoss.toFixed(2)),
    expectancy: Number(expectancy.toFixed(2)),
    avgWin: Number(avgWin.toFixed(2)),
    avgLoss: Number(avgLoss.toFixed(2)),
  };
}
