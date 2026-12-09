import type {
  Candle,
  ChartOverlays,
  MarketRegime,
  RegimeAnalysis,
  RiskConfig,
  SignalCandidate,
  StrategyConfig,
  StrategyId,
  SymbolCode,
} from '../types/trading';
import {
  computeADX,
  computeATR,
  computeBollingerBands,
  computeEMA,
  computeRSI,
  detectFVGs,
  detectOrderBlocks,
} from './indicators';
import { calculateNormalizedLotSize, SYMBOL_SPECS } from './risk';

export const STRATEGY_META: Record<
  StrategyId,
  { name: string; shortName: string; idealRegime: MarketRegime; description: string }
> = {
  ema_adx: {
    name: 'EMA Ribbon + ADX Momentum Trend',
    shortName: 'EMA+ADX Trend',
    idealRegime: 'Strong Trend',
    description:
      'Enters on 9/21/55 EMA ribbon alignment confirmed by ADX(14) trend strength and H1/H4 directional bias.',
  },
  smc_fvg: {
    name: 'SMC / ICT Liquidity Sweep & FVG',
    shortName: 'SMC/ICT FVG',
    idealRegime: 'Strong Trend',
    description:
      'Captures Asian/London session high/low liquidity sweeps followed by Fair Value Gap imbalances and Order Blocks.',
  },
  bb_rsi: {
    name: 'Bollinger Band + RSI Divergence',
    shortName: 'BB+RSI Reversion',
    idealRegime: 'Ranging',
    description:
      'Fades statistical extremes at 2.5 SD Bollinger Bands with RSI divergence confirmation when ADX signals range.',
  },
  session_breakout: {
    name: 'London / NY Session Breakout',
    shortName: 'Session Breakout',
    idealRegime: 'Strong Trend',
    description:
      'Stages Buy-Stop / Sell-Stop brackets around pre-session consolidation ranges with ATR volatility expansion filters.',
  },
};

export const DEFAULT_STRATEGY_CONFIG: StrategyConfig = {
  ema_adx: {
    enabled: true,
    fastEma: 9,
    midEma: 21,
    slowEma: 55,
    adxPeriod: 14,
    adxThreshold: 25,
    requireHtfAlignment: true,
    rrRatio: 2.2,
  },
  smc_fvg: {
    enabled: true,
    asianStartHour: 0,
    asianEndHour: 6,
    londonStartHour: 7,
    londonEndHour: 11,
    minFvgAtrMult: 0.3,
    requireSweep: true,
    rrRatio: 2.8,
  },
  bb_rsi: {
    enabled: true,
    bbPeriod: 20,
    bbStdDev: 2.5,
    rsiPeriod: 14,
    rsiOversold: 30,
    rsiOverbought: 70,
    maxAdxForRange: 23,
    rrRatio: 1.8,
  },
  session_breakout: {
    enabled: true,
    rangeLookbackBars: 16,
    atrExpansionMult: 1.15,
    pendingBufferPoints: 15,
    nyStartHour: 13,
    nyEndHour: 17,
    rrRatio: 2.0,
  },
};

export const DEFAULT_RISK_CONFIG: RiskConfig = {
  accountType: 'STANDARD',
  riskPercentPerTrade: 1.0,
  dailyLossLimitPercent: 3.0,
  maxDrawdownPercent: 8.0,
  atrPeriod: 14,
  atrSlMultiplier: 1.5,
  atrTpMultiplier: 3.0,
  enableBreakEven: true,
  breakEvenRr: 1.0,
  enablePartialClose: true,
  partialCloseRr: 1.5,
  partialClosePct: 50,
  enableAtrTrailing: true,
  atrTrailingMult: 1.2,
  maxSpreadPoints: 35,
  slippagePoints: 10,
  magicNumber: 550901,
  lotMultiplier: 2.0,
  fixedLotSize: 0,
  maxConcurrentTrades: 6,
  maxTradesPerStrategy: 3,
  autoCloseOnLoss: true,
  maxLossPerTradePct: 1.5,
  closeOnOppositeSignal: true,
  sessionFilterEnabled: true,
  tradingStartHourUtc: 6,
  tradingEndHourUtc: 21,
  newsBlackoutEnabled: true,
  newsBlackoutMinutes: 30,
};

export function inferHigherTimeframeBias(candles: Candle[]): 'BULLISH' | 'BEARISH' | 'NEUTRAL' {
  if (candles.length < 60) return 'NEUTRAL';
  const closes = candles.map((c) => c.close);
  const ema50 = computeEMA(closes, 50);
  const ema20 = computeEMA(closes, 20);
  const last = candles.length - 1;
  const e20 = ema20[last];
  const e50 = ema50[last];
  if (e20 === null || e50 === null) return 'NEUTRAL';
  const diffPct = ((e20 - e50) / e50) * 100;
  if (diffPct > 0.04) return 'BULLISH';
  if (diffPct < -0.04) return 'BEARISH';
  return 'NEUTRAL';
}

export function computeChartOverlays(
  candles: Candle[],
  strategies: StrategyConfig,
  risk: RiskConfig
): ChartOverlays {
  const closes = candles.map((c) => c.close);
  const emaFast = computeEMA(closes, strategies.ema_adx.fastEma);
  const emaMid = computeEMA(closes, strategies.ema_adx.midEma);
  const emaSlow = computeEMA(closes, strategies.ema_adx.slowEma);
  const bb = computeBollingerBands(closes, strategies.bb_rsi.bbPeriod, strategies.bb_rsi.bbStdDev);
  const rsi = computeRSI(closes, strategies.bb_rsi.rsiPeriod);
  const { adx } = computeADX(candles, strategies.ema_adx.adxPeriod);
  const atr = computeATR(candles, risk.atrPeriod);

  const lastAtr = atr[atr.length - 1] ?? (candles[candles.length - 1]?.high - candles[candles.length - 1]?.low || 1);
  const fvgs = detectFVGs(candles, lastAtr * strategies.smc_fvg.minFvgAtrMult).slice(-8);
  const orderBlocks = detectOrderBlocks(candles, atr).slice(-6);

  // Asian session range from recent candles
  let asianHigh = -Infinity;
  let asianLow = Infinity;
  let startTime = 0;
  let endTime = 0;
  for (let i = Math.max(0, candles.length - 96); i < candles.length; i++) {
    const h = new Date(candles[i].time * 1000).getUTCHours();
    if (h >= strategies.smc_fvg.asianStartHour && h <= strategies.smc_fvg.asianEndHour) {
      if (startTime === 0) startTime = candles[i].time;
      endTime = candles[i].time;
      if (candles[i].high > asianHigh) asianHigh = candles[i].high;
      if (candles[i].low < asianLow) asianLow = candles[i].low;
    }
  }
  const asianRange =
    Number.isFinite(asianHigh) && Number.isFinite(asianLow) && asianHigh > asianLow
      ? { high: asianHigh, low: asianLow, startTime, endTime }
      : null;

  return {
    emaFast,
    emaMid,
    emaSlow,
    bbUpper: bb.upper,
    bbMiddle: bb.middle,
    bbLower: bb.lower,
    rsi,
    adx,
    atr,
    fvgs,
    orderBlocks,
    asianRange,
    htfBias: inferHigherTimeframeBias(candles),
  };
}

export function scanStrategiesAtBar(params: {
  candles: Candle[];
  barIndex: number;
  symbol: SymbolCode;
  equity: number;
  strategies: StrategyConfig;
  risk: RiskConfig;
  overlays?: ChartOverlays;
}): SignalCandidate[] {
  const { candles, barIndex, symbol, equity, strategies, risk } = params;
  if (barIndex < 60 || barIndex >= candles.length) return [];

  const slice = candles.slice(0, barIndex + 1);
  const ov = params.overlays ?? computeChartOverlays(slice, strategies, risk);
  const spec = SYMBOL_SPECS[symbol];
  const bar = slice[barIndex];
  const prevBar = slice[barIndex - 1];
  const atrVal = ov.atr[barIndex] ?? spec.atrTypical;
  const slDist = Math.max(spec.point * 25, atrVal * risk.atrSlMultiplier);

  const signals: SignalCandidate[] = [];

  // 1. EMA Ribbon + ADX Momentum Trend
  if (strategies.ema_adx.enabled) {
    const ef = ov.emaFast[barIndex];
    const em = ov.emaMid[barIndex];
    const es = ov.emaSlow[barIndex];
    const efPrev = ov.emaFast[barIndex - 1];
    const emPrev = ov.emaMid[barIndex - 1];
    const adxVal = ov.adx[barIndex];

    if (ef !== null && em !== null && es !== null && efPrev !== null && emPrev !== null && adxVal !== null) {
      const bullishRibbon = ef > em && em > es && bar.close > ef;
      const bearishRibbon = ef < em && em < es && bar.close < ef;
      const momentumFresh =
        (efPrev <= emPrev && ef > em) ||
        (prevBar.low <= em && bar.close > ef) ||
        (efPrev >= emPrev && ef < em) ||
        (prevBar.high >= em && bar.close < ef);

      const htfOkBuy = !strategies.ema_adx.requireHtfAlignment || ov.htfBias !== 'BEARISH';
      const htfOkSell = !strategies.ema_adx.requireHtfAlignment || ov.htfBias !== 'BULLISH';

      if (adxVal >= strategies.ema_adx.adxThreshold && momentumFresh) {
        if (bullishRibbon && htfOkBuy) {
          const tpDist = slDist * strategies.ema_adx.rrRatio;
          signals.push({
            id: `sig-ema-${bar.time}-buy`,
            symbol,
            strategyId: 'ema_adx',
            strategyName: STRATEGY_META.ema_adx.shortName,
            side: 'BUY',
            entryPrice: bar.close,
            sl: Number((bar.close - slDist).toFixed(spec.digits)),
            tp: Number((bar.close + tpDist).toFixed(spec.digits)),
            confidence: Math.min(96, Math.round(64 + (adxVal - 20) * 1.1)),
            reason: `9/21/55 EMA bullish alignment · ADX ${adxVal.toFixed(1)} · HTF ${ov.htfBias}`,
            timestamp: bar.time,
            lotSize: calculateNormalizedLotSize({
              equity,
              riskPercent: risk.riskPercentPerTrade,
              slDistancePrice: slDist,
              symbolSpec: spec,
              accountType: risk.accountType,
              lotMultiplier: risk.lotMultiplier,
              fixedLotSize: risk.fixedLotSize,
            }),
          });
        } else if (bearishRibbon && htfOkSell) {
          const tpDist = slDist * strategies.ema_adx.rrRatio;
          signals.push({
            id: `sig-ema-${bar.time}-sell`,
            symbol,
            strategyId: 'ema_adx',
            strategyName: STRATEGY_META.ema_adx.shortName,
            side: 'SELL',
            entryPrice: bar.close,
            sl: Number((bar.close + slDist).toFixed(spec.digits)),
            tp: Number((bar.close - tpDist).toFixed(spec.digits)),
            confidence: Math.min(96, Math.round(64 + (adxVal - 20) * 1.1)),
            reason: `9/21/55 EMA bearish alignment · ADX ${adxVal.toFixed(1)} · HTF ${ov.htfBias}`,
            timestamp: bar.time,
            lotSize: calculateNormalizedLotSize({
              equity,
              riskPercent: risk.riskPercentPerTrade,
              slDistancePrice: slDist,
              symbolSpec: spec,
              accountType: risk.accountType,
              lotMultiplier: risk.lotMultiplier,
              fixedLotSize: risk.fixedLotSize,
            }),
          });
        }
      }
    }
  }

  // 2. SMC / ICT Liquidity Sweep & Fair Value Gap
  if (strategies.smc_fvg.enabled && ov.asianRange) {
    const recentSweepLow =
      slice.slice(-6).some((c) => c.low < ov.asianRange!.low && c.close > ov.asianRange!.low);
    const recentSweepHigh =
      slice.slice(-6).some((c) => c.high > ov.asianRange!.high && c.close < ov.asianRange!.high);

    const activeBullFvg = ov.fvgs.find(
      (f) => f.type === 'BULLISH' && !f.mitigated && bar.low <= f.top && bar.close >= f.bottom
    );
    const activeBearFvg = ov.fvgs.find(
      (f) => f.type === 'BEARISH' && !f.mitigated && bar.high >= f.bottom && bar.close <= f.top
    );

    if (activeBullFvg && (!strategies.smc_fvg.requireSweep || recentSweepLow)) {
      const fvgSl = Math.min(bar.close - slDist * 0.85, activeBullFvg.bottom - atrVal * 0.35);
      const actualSlDist = Math.max(spec.point * 20, bar.close - fvgSl);
      signals.push({
        id: `sig-smc-${bar.time}-buy`,
        symbol,
        strategyId: 'smc_fvg',
        strategyName: STRATEGY_META.smc_fvg.shortName,
        side: 'BUY',
        entryPrice: bar.close,
        sl: Number(fvgSl.toFixed(spec.digits)),
        tp: Number((bar.close + actualSlDist * strategies.smc_fvg.rrRatio).toFixed(spec.digits)),
        confidence: recentSweepLow ? 89 : 76,
        reason: `${recentSweepLow ? 'Liquidity sweep below session low + ' : ''}Bullish FVG mitigation`,
        timestamp: bar.time,
        lotSize: calculateNormalizedLotSize({
          equity,
          riskPercent: risk.riskPercentPerTrade,
          slDistancePrice: actualSlDist,
          symbolSpec: spec,
          accountType: risk.accountType,
          lotMultiplier: risk.lotMultiplier,
          fixedLotSize: risk.fixedLotSize,
        }),
      });
    } else if (activeBearFvg && (!strategies.smc_fvg.requireSweep || recentSweepHigh)) {
      const fvgSl = Math.max(bar.close + slDist * 0.85, activeBearFvg.top + atrVal * 0.35);
      const actualSlDist = Math.max(spec.point * 20, fvgSl - bar.close);
      signals.push({
        id: `sig-smc-${bar.time}-sell`,
        symbol,
        strategyId: 'smc_fvg',
        strategyName: STRATEGY_META.smc_fvg.shortName,
        side: 'SELL',
        entryPrice: bar.close,
        sl: Number(fvgSl.toFixed(spec.digits)),
        tp: Number((bar.close - actualSlDist * strategies.smc_fvg.rrRatio).toFixed(spec.digits)),
        confidence: recentSweepHigh ? 89 : 76,
        reason: `${recentSweepHigh ? 'Liquidity sweep above session high + ' : ''}Bearish FVG mitigation`,
        timestamp: bar.time,
        lotSize: calculateNormalizedLotSize({
          equity,
          riskPercent: risk.riskPercentPerTrade,
          slDistancePrice: actualSlDist,
          symbolSpec: spec,
          accountType: risk.accountType,
          lotMultiplier: risk.lotMultiplier,
          fixedLotSize: risk.fixedLotSize,
        }),
      });
    }
  }

  // 3. Bollinger Band (2.5 SD) + RSI Divergence Mean Reversion
  if (strategies.bb_rsi.enabled) {
    const bbU = ov.bbUpper[barIndex];
    const bbL = ov.bbLower[barIndex];
    const bbM = ov.bbMiddle[barIndex];
    const rsiNow = ov.rsi[barIndex];
    const rsiPrev5 = ov.rsi[barIndex - 5];
    const adxVal = ov.adx[barIndex] ?? 18;

    if (bbU !== null && bbL !== null && bbM !== null && rsiNow !== null && rsiPrev5 !== null) {
      if (adxVal <= strategies.bb_rsi.maxAdxForRange) {
        const bullDivergence =
          bar.low <= bbL &&
          bar.close > bar.open &&
          rsiNow <= strategies.bb_rsi.rsiOversold + 8 &&
          (bar.low <= slice[barIndex - 5].low ? rsiNow > rsiPrev5 : true);

        const bearDivergence =
          bar.high >= bbU &&
          bar.close < bar.open &&
          rsiNow >= strategies.bb_rsi.rsiOverbought - 8 &&
          (bar.high >= slice[barIndex - 5].high ? rsiNow < rsiPrev5 : true);

        if (bullDivergence) {
          const tp = Math.max(bbM, bar.close + slDist * strategies.bb_rsi.rrRatio);
          signals.push({
            id: `sig-bb-${bar.time}-buy`,
            symbol,
            strategyId: 'bb_rsi',
            strategyName: STRATEGY_META.bb_rsi.shortName,
            side: 'BUY',
            entryPrice: bar.close,
            sl: Number((bar.close - slDist).toFixed(spec.digits)),
            tp: Number(tp.toFixed(spec.digits)),
            confidence: 82,
            reason: `2.5 SD Lower Band rejection · RSI(${rsiNow.toFixed(1)}) bullish divergence · ADX ${adxVal.toFixed(1)}`,
            timestamp: bar.time,
            lotSize: calculateNormalizedLotSize({
              equity,
              riskPercent: risk.riskPercentPerTrade,
              slDistancePrice: slDist,
              symbolSpec: spec,
              accountType: risk.accountType,
              lotMultiplier: risk.lotMultiplier,
              fixedLotSize: risk.fixedLotSize,
            }),
          });
        } else if (bearDivergence) {
          const tp = Math.min(bbM, bar.close - slDist * strategies.bb_rsi.rrRatio);
          signals.push({
            id: `sig-bb-${bar.time}-sell`,
            symbol,
            strategyId: 'bb_rsi',
            strategyName: STRATEGY_META.bb_rsi.shortName,
            side: 'SELL',
            entryPrice: bar.close,
            sl: Number((bar.close + slDist).toFixed(spec.digits)),
            tp: Number(tp.toFixed(spec.digits)),
            confidence: 82,
            reason: `2.5 SD Upper Band rejection · RSI(${rsiNow.toFixed(1)}) bearish divergence · ADX ${adxVal.toFixed(1)}`,
            timestamp: bar.time,
            lotSize: calculateNormalizedLotSize({
              equity,
              riskPercent: risk.riskPercentPerTrade,
              slDistancePrice: slDist,
              symbolSpec: spec,
              accountType: risk.accountType,
              lotMultiplier: risk.lotMultiplier,
              fixedLotSize: risk.fixedLotSize,
            }),
          });
        }
      }
    }
  }

  // 4. London / NY Session Breakout
  if (strategies.session_breakout.enabled) {
    const lookback = Math.max(6, strategies.session_breakout.rangeLookbackBars);
    const windowBars = slice.slice(-lookback - 1, -1);
    if (windowBars.length >= 6) {
      const rangeHigh = Math.max(...windowBars.map((b) => b.high));
      const rangeLow = Math.min(...windowBars.map((b) => b.low));
      const curRange = bar.high - bar.low;
      const expansionOk = curRange >= atrVal * strategies.session_breakout.atrExpansionMult;
      const buffer = strategies.session_breakout.pendingBufferPoints * spec.point;

      if (expansionOk && bar.close > rangeHigh) {
        const entry = Number((rangeHigh + buffer).toFixed(spec.digits));
        signals.push({
          id: `sig-brk-${bar.time}-buy`,
          symbol,
          strategyId: 'session_breakout',
          strategyName: STRATEGY_META.session_breakout.shortName,
          side: 'BUY',
          entryPrice: bar.close,
          sl: Number((bar.close - slDist).toFixed(spec.digits)),
          tp: Number((bar.close + slDist * strategies.session_breakout.rrRatio).toFixed(spec.digits)),
          confidence: 84,
          reason: `Breakout above ${lookback}-bar consolidation (${entry.toFixed(spec.digits)}) with ATR expansion`,
          timestamp: bar.time,
          lotSize: calculateNormalizedLotSize({
            equity,
            riskPercent: risk.riskPercentPerTrade,
            slDistancePrice: slDist,
            symbolSpec: spec,
            accountType: risk.accountType,
            lotMultiplier: risk.lotMultiplier,
            fixedLotSize: risk.fixedLotSize,
          }),
        });
      } else if (expansionOk && bar.close < rangeLow) {
        const entry = Number((rangeLow - buffer).toFixed(spec.digits));
        signals.push({
          id: `sig-brk-${bar.time}-sell`,
          symbol,
          strategyId: 'session_breakout',
          strategyName: STRATEGY_META.session_breakout.shortName,
          side: 'SELL',
          entryPrice: bar.close,
          sl: Number((bar.close + slDist).toFixed(spec.digits)),
          tp: Number((bar.close - slDist * strategies.session_breakout.rrRatio).toFixed(spec.digits)),
          confidence: 84,
          reason: `Breakdown below ${lookback}-bar consolidation (${entry.toFixed(spec.digits)}) with ATR expansion`,
          timestamp: bar.time,
          lotSize: calculateNormalizedLotSize({
            equity,
            riskPercent: risk.riskPercentPerTrade,
            slDistancePrice: slDist,
            symbolSpec: spec,
            accountType: risk.accountType,
            lotMultiplier: risk.lotMultiplier,
            fixedLotSize: risk.fixedLotSize,
          }),
        });
      }
    }
  }

  return signals;
}

export function computeQuantitativeRegime(candles: Candle[]): RegimeAnalysis {
  const closes = candles.map((c) => c.close);
  const { adx } = computeADX(candles, 14);
  const atr = computeATR(candles, 14);
  const bb = computeBollingerBands(closes, 20, 2.5);
  const htfBias = inferHigherTimeframeBias(candles);

  const lastIdx = candles.length - 1;
  const adxVal = adx[lastIdx] ?? 20;
  const atrNow = atr[lastIdx] ?? 1;
  const recentAtrs = atr.slice(-30).filter((v): v is number => v !== null);
  const atrAvg =
    recentAtrs.length > 0 ? recentAtrs.reduce((a, b) => a + b, 0) / recentAtrs.length : atrNow;
  const atrRatio = atrAvg > 0 ? atrNow / atrAvg : 1;
  const bbWidthPct = bb.bandwidthPct[lastIdx] ?? 0.5;

  // Detect chop via alternating candle directional flips
  const last12 = candles.slice(-12);
  let flips = 0;
  for (let i = 1; i < last12.length; i++) {
    const prevDir = last12[i - 1].close >= last12[i - 1].open;
    const curDir = last12[i].close >= last12[i].open;
    if (prevDir !== curDir) flips++;
  }

  let regime: MarketRegime = 'Ranging';
  let recommendedStrategies: StrategyId[] = ['bb_rsi'];
  let pauseEntries = false;
  let summary = '';

  if (flips >= 8 && adxVal < 21 && atrRatio > 1.35) {
    regime = 'Erratic Chop';
    recommendedStrategies = [];
    pauseEntries = true;
    summary = `High bar-to-bar whipsaw (${flips}/11 flips) with weak ADX (${adxVal.toFixed(1)}) and elevated volatility (${atrRatio.toFixed(2)}x ATR). Entries paused.`;
  } else if (adxVal >= 25) {
    regime = 'Strong Trend';
    recommendedStrategies = ['ema_adx', 'smc_fvg', 'session_breakout'];
    summary = `Directional trend confirmed (ADX ${adxVal.toFixed(1)}, HTF bias ${htfBias}). Momentum ribbon, SMC FVG, and breakout modules prioritized.`;
  } else {
    regime = 'Ranging';
    recommendedStrategies = ['bb_rsi', 'smc_fvg'];
    summary = `Low-ADX range compression (ADX ${adxVal.toFixed(1)}, BB width ${bbWidthPct.toFixed(2)}%). Mean-reversion BB+RSI and liquidity sweep setups prioritized.`;
  }

  return {
    regime,
    confidence: Math.min(95, Math.round(65 + Math.abs(adxVal - 22) * 1.4)),
    source: 'Quantitative',
    summary,
    recommendedStrategies,
    pauseEntries,
    metrics: {
      adx: Number(adxVal.toFixed(1)),
      atrRatio: Number(atrRatio.toFixed(2)),
      bbWidthPct: Number(bbWidthPct.toFixed(2)),
      trendBias: htfBias,
    },
    analyzedAt: Date.now(),
  };
}

export function selectAutoTradesForBar(params: {
  signals: SignalCandidate[];
  openPositions: { symbol: SymbolCode; strategyId: StrategyId }[];
  maxConcurrentPositions?: number;
  maxTradesPerStrategy?: number;
  killSwitchTriggered: boolean;
  autoTradingEnabled: boolean;
  regimePauseEntries: boolean;
  executionGuardAllowed: boolean;
  lastAutoBarTime: number;
  currentBarTime: number;
}): SignalCandidate[] {
  const {
    signals,
    openPositions,
    maxConcurrentPositions = 6,
    maxTradesPerStrategy = 3,
    killSwitchTriggered,
    autoTradingEnabled,
    regimePauseEntries,
    executionGuardAllowed,
    lastAutoBarTime,
    currentBarTime,
  } = params;

  if (
    !autoTradingEnabled ||
    killSwitchTriggered ||
    regimePauseEntries ||
    !executionGuardAllowed ||
    openPositions.length >= maxConcurrentPositions ||
    lastAutoBarTime === currentBarTime ||
    signals.length === 0
  ) {
    return [];
  }

  const remainingSlots = maxConcurrentPositions - openPositions.length;
  const strategyCounts = new Map<string, number>();
  for (const pos of openPositions) {
    const key = `${pos.symbol}:${pos.strategyId}`;
    strategyCounts.set(key, (strategyCounts.get(key) ?? 0) + 1);
  }

  const sorted = [...signals].sort((a, b) => b.confidence - a.confidence);
  const picked: SignalCandidate[] = [];

  for (const sig of sorted) {
    if (picked.length >= remainingSlots) break;
    const key = `${sig.symbol}:${sig.strategyId}`;
    const count = strategyCounts.get(key) ?? 0;
    if (count >= maxTradesPerStrategy) continue;
    picked.push(sig);
    strategyCounts.set(key, count + 1);
  }

  return picked;
}

export function selectAutoTradeSignal(params: {
  signals: SignalCandidate[];
  openPositions: { symbol: SymbolCode; strategyId: StrategyId }[];
  maxConcurrentPositions?: number;
  killSwitchTriggered: boolean;
  autoTradingEnabled: boolean;
  regimePauseEntries: boolean;
  executionGuardAllowed: boolean;
  lastAutoBarTime: number;
  currentBarTime: number;
}): SignalCandidate | null {
  const picked = selectAutoTradesForBar({
    ...params,
    maxTradesPerStrategy: 1,
  });
  return picked[0] ?? null;
}


