import type { Candle, ClosedTrade, SymbolCode, Timeframe } from '../types/trading';
import { SYMBOL_SPECS } from './risk';

function mulberry32(seed: number) {
  let t = seed >>> 0;
  return function () {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function timeframeToSeconds(tf: Timeframe): number {
  switch (tf) {
    case 'M5':
      return 300;
    case 'M15':
      return 900;
    case 'H1':
      return 3600;
    case 'H4':
      return 14400;
  }
}

function hashKey(symbol: SymbolCode, tf: Timeframe): number {
  const s = `${symbol}-${tf}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function generateHistoricalCandles(
  symbol: SymbolCode,
  tf: Timeframe,
  count = 240,
  endTimeSec?: number
): Candle[] {
  const spec = SYMBOL_SPECS[symbol];
  const stepSec = timeframeToSeconds(tf);
  const tfMult =
    tf === 'M5' ? 0.65 : tf === 'M15' ? 1.0 : tf === 'H1' ? 1.9 : 3.2;
  const volUnit = spec.atrTypical * tfMult;
  const rand = mulberry32(hashKey(symbol, tf));

  const nowSec =
    endTimeSec ?? Math.floor(Date.now() / 1000 / stepSec) * stepSec;
  const startTime = nowSec - (count - 1) * stepSec;

  const candles: Candle[] = [];
  let price = spec.basePrice;

  for (let i = 0; i < count; i++) {
    const t = startTime + i * stepSec;
    const utcHour = new Date(t * 1000).getUTCHours();

    // Multi-regime deterministic waves: Asian range -> London sweep/expansion -> Trend -> Reversion
    const phase = i % 96;
    let regimeDrift = 0;
    let volScale = 0.85;

    if (utcHour >= 0 && utcHour < 7) {
      // Tighter Asian range consolidation
      regimeDrift = Math.sin(i * 0.45) * volUnit * 0.14;
      volScale = 0.55;
    } else if (phase >= 28 && phase < 56) {
      // Strong trending leg
      regimeDrift = volUnit * 0.32;
      volScale = 1.25;
    } else if (phase >= 56 && phase < 76) {
      // Pullback / bearish sweep leg
      regimeDrift = -volUnit * 0.28;
      volScale = 1.15;
    } else {
      // Mean reverting oscillation
      regimeDrift = Math.cos(i * 0.35) * volUnit * 0.18;
      volScale = 0.9;
    }

    // Occasional FVG impulse bar
    const impulse =
      i % 23 === 0 ? volUnit * 1.45 * (rand() > 0.45 ? 1 : -1) : 0;

    const noise = (rand() - 0.5) * volUnit * volScale * 1.3;
    const open = price;
    const close = Math.max(
      spec.point * 10,
      Number((open + regimeDrift + noise + impulse).toFixed(spec.digits))
    );

    const wickUp = rand() * volUnit * 0.65 * volScale;
    const wickDown = rand() * volUnit * 0.65 * volScale;
    const high = Number((Math.max(open, close) + wickUp).toFixed(spec.digits));
    const low = Number(
      Math.max(spec.point * 5, Math.min(open, close) - wickDown).toFixed(spec.digits)
    );
    const volume = Math.round(
      (120 + rand() * 480) * (volScale + (Math.abs(impulse) > 0 ? 1.4 : 0))
    );

    candles.push({ time: t, open, high, low, close, volume });
    price = close;
  }

  return candles;
}

export function advanceMarketTick(
  candles: Candle[],
  symbol: SymbolCode,
  tf: Timeframe,
  tickCounter: number
): Candle[] {
  if (candles.length === 0) return candles;
  const spec = SYMBOL_SPECS[symbol];
  const stepSec = timeframeToSeconds(tf);
  const last = candles[candles.length - 1];

  const pseudoRand =
    Math.sin(tickCounter * 12.9898 + last.close * 78.233) * 43758.5453;
  const frac = pseudoRand - Math.floor(pseudoRand); // 0..1
  const delta = (frac - 0.492) * spec.atrTypical * 0.22;
  const nextClose = Number(
    Math.max(spec.point * 10, last.close + delta).toFixed(spec.digits)
  );

  // Every 8 simulated ticks, roll over to a new candle bar
  if (tickCounter % 8 === 0) {
    const newBar: Candle = {
      time: last.time + stepSec,
      open: last.close,
      high: Math.max(last.close, nextClose),
      low: Math.min(last.close, nextClose),
      close: nextClose,
      volume: 140 + Math.round(frac * 220),
    };
    return [...candles.slice(1), newBar];
  }

  const updatedLast: Candle = {
    ...last,
    close: nextClose,
    high: Math.max(last.high, nextClose),
    low: Math.min(last.low, nextClose),
    volume: last.volume + Math.round(12 + frac * 35),
  };

  return [...candles.slice(0, -1), updatedLast];
}

export function createSeedClosedTrades(): ClosedTrade[] {
  const now = Math.floor(Date.now() / 1000);
  return [
    {
      ticket: 881041,
      symbol: 'XAUUSD',
      side: 'BUY',
      volume: 0.14,
      openPrice: 2631.4,
      closePrice: 2642.8,
      sl: 2626.1,
      tp: 2642.8,
      openTime: now - 19800,
      closeTime: now - 16200,
      profit: 159.6,
      pips: 114.0,
      rrAchieved: 2.15,
      strategyId: 'smc_fvg',
      closeReason: 'TP',
    },
    {
      ticket: 881054,
      symbol: 'EURUSD',
      side: 'SELL',
      volume: 0.42,
      openPrice: 1.0612,
      closePrice: 1.0586,
      sl: 1.0626,
      tp: 1.0584,
      openTime: now - 15000,
      closeTime: now - 12400,
      profit: 109.2,
      pips: 26.0,
      rrAchieved: 1.86,
      strategyId: 'ema_adx',
      closeReason: 'TRAILING',
    },
    {
      ticket: 881068,
      symbol: 'XAUUSD',
      side: 'SELL',
      volume: 0.12,
      openPrice: 2646.9,
      closePrice: 2651.5,
      sl: 2651.5,
      tp: 2637.7,
      openTime: now - 11200,
      closeTime: now - 9400,
      profit: -55.2,
      pips: -46.0,
      rrAchieved: -1.0,
      strategyId: 'bb_rsi',
      closeReason: 'SL',
    },
    {
      ticket: 881079,
      symbol: 'GBPUSD',
      side: 'BUY',
      volume: 0.35,
      openPrice: 1.2618,
      closePrice: 1.2649,
      sl: 1.262,
      tp: 1.266,
      openTime: now - 8200,
      closeTime: now - 5400,
      profit: 108.5,
      pips: 31.0,
      rrAchieved: 1.72,
      strategyId: 'session_breakout',
      closeReason: 'PARTIAL',
    },
    {
      ticket: 881092,
      symbol: 'NAS100',
      side: 'BUY',
      volume: 0.2,
      openPrice: 20612.5,
      closePrice: 20684.0,
      sl: 20580.0,
      tp: 20684.0,
      openTime: now - 4800,
      closeTime: now - 2100,
      profit: 143.0,
      pips: 71.5,
      rrAchieved: 2.2,
      strategyId: 'ema_adx',
      closeReason: 'TP',
    },
  ];
}
