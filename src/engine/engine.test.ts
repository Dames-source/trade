import test from 'node:test';
import assert from 'node:assert/strict';

import {
  computeADX,
  computeATR,
  computeBollingerBands,
  computeEMA,
  computeRSI,
} from './indicators';
import {
  calculateNormalizedLotSize,
  checkExecutionGuards,
  computeJournalMetrics,
  evaluateKillSwitch,
  manageOpenPositionTick,
  SYMBOL_SPECS,
} from './risk';
import { generateHistoricalCandles } from './marketData';
import {
  DEFAULT_RISK_CONFIG,
  DEFAULT_STRATEGY_CONFIG,
  computeQuantitativeRegime,
  scanStrategiesAtBar,
  selectAutoTradeSignal,
  selectAutoTradesForBar,
} from './strategies';
import { runStrategyBacktest } from './backtester';
import { generateMql5ExpertAdvisor, generatePythonMt5Bridge } from './codeGenerators';
import type { AccountState, ClosedTrade, Position } from '../types/trading';

test('indicators compute expected EMA, ATR, RSI, Bollinger Bands, and ADX lengths and ranges', () => {
  const candles = generateHistoricalCandles('XAUUSD', 'M15', 140);
  const closes = candles.map((c) => c.close);

  const ema9 = computeEMA(closes, 9);
  const atr = computeATR(candles, 14);
  const rsi = computeRSI(closes, 14);
  const bb = computeBollingerBands(closes, 20, 2.5);
  const { adx } = computeADX(candles, 14);

  assert.equal(ema9.length, 140);
  assert.equal(ema9[7], null);
  assert.ok(ema9[139] !== null && Number.isFinite(ema9[139]));

  const lastAtr = atr[139];
  assert.ok(lastAtr !== null && lastAtr > 0);

  const lastRsi = rsi[139];
  assert.ok(lastRsi !== null && lastRsi >= 0 && lastRsi <= 100);

  const lastUpper = bb.upper[139];
  const lastLower = bb.lower[139];
  assert.ok(lastUpper !== null && lastLower !== null && lastUpper > lastLower);

  const lastAdx = adx[139];
  assert.ok(lastAdx !== null && lastAdx >= 0 && lastAdx <= 100);
});

test('lot size normalizer accurately scales across Standard, Micro, and Cent accounts', () => {
  const xau = SYMBOL_SPECS.XAUUSD;
  const stdLots = calculateNormalizedLotSize({
    equity: 10000,
    riskPercent: 1.0,
    slDistancePrice: 5.0, // 500 ticks * $1.00 = $500 risk per 1.00 lot -> 0.20 lots for $100 risk
    symbolSpec: xau,
    accountType: 'STANDARD',
  });
  assert.equal(stdLots, 0.2);

  const microLots = calculateNormalizedLotSize({
    equity: 1000,
    riskPercent: 1.0,
    slDistancePrice: 5.0, // $10 risk, tickValue 0.1 -> 0.20 micro lots
    symbolSpec: xau,
    accountType: 'MICRO',
  });
  assert.equal(microLots, 0.2);

  const centLots = calculateNormalizedLotSize({
    equity: 10000, // 10,000 USC ($100)
    riskPercent: 1.0, // 100 USC risk
    slDistancePrice: 5.0, // tickValue 0.01 USC -> 20.00 cent lots
    symbolSpec: xau,
    accountType: 'CENT',
  });
  assert.equal(centLots, 20.0);

  const boostedLots = calculateNormalizedLotSize({
    equity: 10000,
    riskPercent: 1.0,
    slDistancePrice: 5.0,
    symbolSpec: xau,
    accountType: 'STANDARD',
    lotMultiplier: 2.5,
  });
  assert.equal(boostedLots, 0.5);

  const fixedLots = calculateNormalizedLotSize({
    equity: 10000,
    riskPercent: 1.0,
    slDistancePrice: 5.0,
    symbolSpec: xau,
    accountType: 'STANDARD',
    lotMultiplier: 2.0,
    fixedLotSize: 0.75,
  });
  assert.equal(fixedLots, 0.75);
});

test('kill-switch triggers on daily loss limit and max drawdown ceiling', () => {
  const baseAccount: AccountState = {
    balance: 10000,
    equity: 10000,
    margin: 200,
    freeMargin: 9800,
    marginLevel: 5000,
    dailyStartBalance: 10000,
    peakEquity: 10500,
    currency: 'USD',
    killSwitchTriggered: false,
    killSwitchReason: null,
    autoTradingEnabled: true,
    leverage: 500,
  };

  const safe = evaluateKillSwitch(baseAccount, DEFAULT_RISK_CONFIG);
  assert.equal(safe.triggered, false);

  const dailyHit = evaluateKillSwitch(
    { ...baseAccount, equity: 9690 }, // -3.1% daily loss
    DEFAULT_RISK_CONFIG
  );
  assert.equal(dailyHit.triggered, true);
  assert.match(dailyHit.reason ?? '', /Daily loss limit/);

  const maxDdHit = evaluateKillSwitch(
    { ...baseAccount, dailyStartBalance: 9600, equity: 9600, peakEquity: 10500 }, // 8.57% from peak
    DEFAULT_RISK_CONFIG
  );
  assert.equal(maxDdHit.triggered, true);
  assert.match(maxDdHit.reason ?? '', /Max equity drawdown/);
});

test('execution guards block excessive spread and out-of-session entries', () => {
  const spreadBlocked = checkExecutionGuards({
    spreadPoints: 48,
    utcHour: 14,
    risk: DEFAULT_RISK_CONFIG,
  });
  assert.equal(spreadBlocked.allowed, false);

  const sessionBlocked = checkExecutionGuards({
    spreadPoints: 15,
    utcHour: 3, // Outside 6..21 UTC
    risk: DEFAULT_RISK_CONFIG,
  });
  assert.equal(sessionBlocked.allowed, false);

  const valid = checkExecutionGuards({
    spreadPoints: 15,
    utcHour: 14,
    risk: DEFAULT_RISK_CONFIG,
  });
  assert.equal(valid.allowed, true);
});

test('position manager executes Break-Even at 1:1 RR and Partial Close at 1:1.5 RR', () => {
  const xau = SYMBOL_SPECS.XAUUSD;
  const pos: Position = {
    ticket: 1001,
    symbol: 'XAUUSD',
    side: 'BUY',
    volume: 0.4,
    initialVolume: 0.4,
    openPrice: 2640.0,
    currentPrice: 2640.0,
    sl: 2635.0,
    tp: 2655.0,
    openTime: 1700000000,
    magic: 550901,
    strategyId: 'ema_adx',
    comment: 'Aegis:ema_adx',
    profit: 0,
    swap: 0,
    commission: 0,
    breakEvenApplied: false,
    partialClosed: false,
    rrCurrent: 0,
    atrAtEntry: 3.33, // 3.33 * 1.5 = ~5.0 SL distance
  };

  // Price hits +1.6R (2648.0) -> should trigger both Break-Even and 50% Partial Close
  const res = manageOpenPositionTick({
    position: pos,
    bid: 2648.0,
    ask: 2648.18,
    currentAtr: 3.33,
    spec: xau,
    risk: DEFAULT_RISK_CONFIG,
  });

  assert.equal(res.updatedPosition.breakEvenApplied, true);
  assert.ok(res.updatedPosition.sl >= pos.openPrice);
  assert.equal(res.updatedPosition.partialClosed, true);
  assert.equal(res.updatedPosition.volume, 0.2);
  assert.ok(res.partialCloseTrade !== null);
  assert.equal(res.partialCloseTrade?.volume, 0.2);
  assert.ok((res.partialCloseTrade?.profit ?? 0) > 0);
});

test('backtester and journal analytics produce valid non-NaN statistics', () => {
  const result = runStrategyBacktest({
    symbol: 'XAUUSD',
    timeframe: 'M15',
    initialBalance: 10000,
    barsCount: 240,
    strategies: DEFAULT_STRATEGY_CONFIG,
    risk: DEFAULT_RISK_CONFIG,
  });

  assert.equal(result.equityCurve.length, 240 - 60);
  assert.ok(Number.isFinite(result.metrics.winRate));
  assert.ok(Number.isFinite(result.metrics.profitFactor));
  assert.ok(Number.isFinite(result.metrics.sharpeRatio));
  assert.ok(Number.isFinite(result.metrics.maxDrawdownPct));
  assert.equal(result.strategyBreakdown.length, 4);

  const sampleTrades: ClosedTrade[] = [
    {
      ticket: 1,
      symbol: 'XAUUSD',
      side: 'BUY',
      volume: 0.1,
      openPrice: 2640,
      closePrice: 2650,
      sl: 2635,
      tp: 2650,
      openTime: 1000,
      closeTime: 2000,
      profit: 100,
      pips: 100,
      rrAchieved: 2,
      strategyId: 'ema_adx',
      closeReason: 'TP',
    },
    {
      ticket: 2,
      symbol: 'XAUUSD',
      side: 'SELL',
      volume: 0.1,
      openPrice: 2650,
      closePrice: 2655,
      sl: 2655,
      tp: 2640,
      openTime: 3000,
      closeTime: 4000,
      profit: -50,
      pips: -50,
      rrAchieved: -1,
      strategyId: 'bb_rsi',
      closeReason: 'SL',
    },
  ];
  const m = computeJournalMetrics(sampleTrades, 10000);
  assert.equal(m.winRate, 50);
  assert.equal(m.profitFactor, 2.0);
  assert.equal(m.netProfit, 50);
});

test('strategy scanner and quantitative regime run cleanly across symbols', () => {
  const candles = generateHistoricalCandles('EURUSD', 'M15', 160);
  const regime = computeQuantitativeRegime(candles);
  assert.ok(['Strong Trend', 'Ranging', 'Erratic Chop'].includes(regime.regime));
  const sigs = scanStrategiesAtBar({
    candles,
    barIndex: 159,
    symbol: 'EURUSD',
    equity: 10000,
    strategies: DEFAULT_STRATEGY_CONFIG,
    risk: DEFAULT_RISK_CONFIG,
  });
  assert.ok(Array.isArray(sigs));
});

test('MQL5 EA and Python MT5 bridge generators reflect live risk and strategy settings', () => {
  const customRisk = {
    ...DEFAULT_RISK_CONFIG,
    accountType: 'CENT' as const,
    riskPercentPerTrade: 1.75,
    dailyLossLimitPercent: 4.5,
  };
  const mq5 = generateMql5ExpertAdvisor({
    symbol: 'XAUUSD',
    timeframe: 'M15',
    strategies: DEFAULT_STRATEGY_CONFIG,
    risk: customRisk,
  });
  assert.match(mq5, /ACCOUNT_CENT/);
  assert.match(mq5, /InpRiskPercent\s+=\s+1\.75/);
  assert.match(mq5, /InpDailyLossLimitPct\s+=\s+4\.50/);
  assert.match(mq5, /InpTradeOnNewBarOnly\s+=\s+true/);
  assert.match(mq5, /InpShowChartHud\s+=\s+true/);
  assert.match(mq5, /SYMBOL_VOLUME_MIN/);
  assert.match(mq5, /SYMBOL_TRADE_TICK_VALUE/);
  assert.match(mq5, /SYMBOL_TRADE_STOPS_LEVEL/);
  assert.match(mq5, /OrderCalcMargin/);
  assert.match(mq5, /ResultRetcodeDescription/);
  assert.match(mq5, /MQL_TRADE_ALLOWED/);
  assert.match(mq5, /UpdateChartHud\(\)/);
  assert.match(mq5, /bullPullback/);
  assert.match(mq5, /ORDER_TIME_GTC/);
  assert.match(mq5, /#include <Trade\\Trade\.mqh>/);

  const py = generatePythonMt5Bridge({
    symbol: 'XAUUSD',
    timeframe: 'M15',
    strategies: DEFAULT_STRATEGY_CONFIG,
    risk: customRisk,
    wsUrl: 'ws://localhost:3000/ws/mt5-bridge',
  });
  assert.match(py, /import MetaTrader5 as mt5/);
  assert.match(py, /RISK_PERCENT = 1\.75/);
  assert.match(py, /ACCOUNT_TYPE = "CENT"/);

  const eurMq5 = generateMql5ExpertAdvisor({
    symbol: 'EURUSD',
    timeframe: 'M15',
    strategies: DEFAULT_STRATEGY_CONFIG,
    risk: DEFAULT_RISK_CONFIG,
  });
  assert.match(eurMq5, /AegisMT5_EURUSD_EA\.mq5/);
  assert.match(eurMq5, /Configured for EURUSD \(M15\)/);
  assert.match(eurMq5, /digits >= 4 \? 80\.0 : 30\.0/);
  assert.match(eurMq5, /InpLotMultiplier\s+=\s+2\.00/);
  assert.match(eurMq5, /InpMaxConcurrentTrades\s+=\s+6/);
  assert.match(eurMq5, /InpAutoCloseOnLoss\s+=\s+true/);
  assert.match(eurMq5, /CloseLosingOppositePositions/);

  const eurPy = generatePythonMt5Bridge({
    symbol: 'EURUSD',
    timeframe: 'M15',
    strategies: DEFAULT_STRATEGY_CONFIG,
    risk: DEFAULT_RISK_CONFIG,
    wsUrl: 'ws://localhost:3000/ws/mt5-bridge',
  });
  assert.match(eurPy, /SYMBOL = "EURUSD"/);
  assert.match(eurPy, /LOT_MULTIPLIER = 2\.00/);
  assert.match(eurPy, /AUTO_CLOSE_ON_LOSS = True/);
});

test('selectAutoTradeSignal enforces autoTradingEnabled, kill-switch, regime pause, and duplicate protection', () => {
  const sampleSignals = [
    {
      id: 'sig-1',
      symbol: 'XAUUSD' as const,
      strategyId: 'ema_adx' as const,
      strategyName: 'EMA+ADX Trend',
      side: 'BUY' as const,
      entryPrice: 2650,
      sl: 2644,
      tp: 2663,
      confidence: 88,
      reason: 'Trend aligned',
      timestamp: 1700000900,
      lotSize: 0.16,
    },
    {
      id: 'sig-2',
      symbol: 'XAUUSD' as const,
      strategyId: 'smc_fvg' as const,
      strategyName: 'SMC/ICT FVG',
      side: 'BUY' as const,
      entryPrice: 2650,
      sl: 2645,
      tp: 2664,
      confidence: 91,
      reason: 'Sweep + FVG',
      timestamp: 1700000900,
      lotSize: 0.2,
    },
  ];

  // Blocked when autoTradingEnabled is false
  assert.equal(
    selectAutoTradeSignal({
      signals: sampleSignals,
      openPositions: [],
      killSwitchTriggered: false,
      autoTradingEnabled: false,
      regimePauseEntries: false,
      executionGuardAllowed: true,
      lastAutoBarTime: 0,
      currentBarTime: 1700000900,
    }),
    null
  );

  // Blocked when Erratic Chop pauses entries
  assert.equal(
    selectAutoTradeSignal({
      signals: sampleSignals,
      openPositions: [],
      killSwitchTriggered: false,
      autoTradingEnabled: true,
      regimePauseEntries: true,
      executionGuardAllowed: true,
      lastAutoBarTime: 0,
      currentBarTime: 1700000900,
    }),
    null
  );

  // Picks highest-confidence non-duplicate signal when enabled
  const picked = selectAutoTradeSignal({
    signals: sampleSignals,
    openPositions: [{ symbol: 'XAUUSD', strategyId: 'smc_fvg' }],
    killSwitchTriggered: false,
    autoTradingEnabled: true,
    regimePauseEntries: false,
    executionGuardAllowed: true,
    lastAutoBarTime: 0,
    currentBarTime: 1700000900,
  });
  assert.equal(picked?.strategyId, 'ema_adx');

  // Multi-trade batch selector opens multiple qualifying signals concurrently on the same bar
  const batch = selectAutoTradesForBar({
    signals: sampleSignals,
    openPositions: [{ symbol: 'XAUUSD', strategyId: 'smc_fvg' }],
    maxConcurrentPositions: 6,
    maxTradesPerStrategy: 3,
    killSwitchTriggered: false,
    autoTradingEnabled: true,
    regimePauseEntries: false,
    executionGuardAllowed: true,
    lastAutoBarTime: 0,
    currentBarTime: 1700000900,
  });
  assert.equal(batch.length, 2);
});

test('manageOpenPositionTick closes losing trade immediately via LOSS_CUT when loss breaches maxLossPerTradePct', () => {
  const eur = SYMBOL_SPECS.EURUSD;
  const pos: Position = {
    ticket: 2002,
    symbol: 'EURUSD',
    side: 'BUY',
    volume: 1.0,
    initialVolume: 1.0,
    openPrice: 1.06,
    currentPrice: 1.06,
    sl: 1.055, // 50 pips SL
    tp: 1.07,
    openTime: 1700000000,
    magic: 550901,
    strategyId: 'ema_adx',
    comment: 'Aegis:ema_adx',
    profit: 0,
    swap: 0,
    commission: 0,
    breakEvenApplied: false,
    partialClosed: false,
    rrCurrent: 0,
    atrAtEntry: 0.0012,
  };

  // Price drops 20 pips (-$200 on 1.0 lot EURUSD = -2.0% of $10,000 equity >= 1.5% cap) before SL 1.055 is hit
  const res = manageOpenPositionTick({
    position: pos,
    bid: 1.058,
    ask: 1.05809,
    currentAtr: 0.0012,
    spec: eur,
    risk: DEFAULT_RISK_CONFIG,
    accountEquity: 10000,
  });

  assert.ok(res.fullCloseTrade !== null);
  assert.equal(res.fullCloseTrade?.closeReason, 'LOSS_CUT');
  assert.ok((res.fullCloseTrade?.profit ?? 0) <= -150);
});

