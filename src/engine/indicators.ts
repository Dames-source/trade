import type { Candle, FairValueGap, OrderBlock } from '../types/trading';

export function computeEMA(values: number[], period: number): (number | null)[] {
  const result: (number | null)[] = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) {
    return result;
  }

  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += values[i];
  }
  let ema = sum / period;
  result[period - 1] = ema;

  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    result[i] = ema;
  }

  return result;
}

export function computeSMA(values: number[], period: number): (number | null)[] {
  const result: (number | null)[] = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) {
    return result;
  }

  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) {
      sum -= values[i - period];
    }
    if (i >= period - 1) {
      result[i] = sum / period;
    }
  }

  return result;
}

export function computeBollingerBands(
  closes: number[],
  period: number,
  stdDevMult: number
): {
  upper: (number | null)[];
  middle: (number | null)[];
  lower: (number | null)[];
  bandwidthPct: (number | null)[];
} {
  const middle = computeSMA(closes, period);
  const upper: (number | null)[] = new Array(closes.length).fill(null);
  const lower: (number | null)[] = new Array(closes.length).fill(null);
  const bandwidthPct: (number | null)[] = new Array(closes.length).fill(null);

  for (let i = period - 1; i < closes.length; i++) {
    const mean = middle[i];
    if (mean === null) continue;

    let sqSum = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const diff = closes[j] - mean;
      sqSum += diff * diff;
    }
    const stdDev = Math.sqrt(sqSum / period);
    const u = mean + stdDevMult * stdDev;
    const l = mean - stdDevMult * stdDev;

    upper[i] = u;
    lower[i] = l;
    bandwidthPct[i] = mean > 0 ? ((u - l) / mean) * 100 : 0;
  }

  return { upper, middle, lower, bandwidthPct };
}

export function computeRSI(closes: number[], period = 14): (number | null)[] {
  const result: (number | null)[] = new Array(closes.length).fill(null);
  if (closes.length <= period || period <= 0) {
    return result;
  }

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const change = closes[i] - closes[i - 1];
    if (change > 0) gainSum += change;
    else lossSum += Math.abs(change);
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  result[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const change = closes[i] - closes[i - 1];
    const gain = change > 0 ? change : 0;
    const loss = change < 0 ? Math.abs(change) : 0;

    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;

    if (avgLoss === 0) {
      result[i] = 100;
    } else {
      const rs = avgGain / avgLoss;
      result[i] = 100 - 100 / (1 + rs);
    }
  }

  return result;
}

export function computeATR(candles: Candle[], period = 14): (number | null)[] {
  const result: (number | null)[] = new Array(candles.length).fill(null);
  if (candles.length <= period || period <= 0) {
    return result;
  }

  const tr: number[] = new Array(candles.length).fill(0);
  tr[0] = candles[0].high - candles[0].low;
  for (let i = 1; i < candles.length; i++) {
    const highLow = candles[i].high - candles[i].low;
    const highPrevClose = Math.abs(candles[i].high - candles[i - 1].close);
    const lowPrevClose = Math.abs(candles[i].low - candles[i - 1].close);
    tr[i] = Math.max(highLow, highPrevClose, lowPrevClose);
  }

  let sum = 0;
  for (let i = 1; i <= period; i++) {
    sum += tr[i];
  }
  let atr = sum / period;
  result[period] = atr;

  for (let i = period + 1; i < candles.length; i++) {
    atr = (atr * (period - 1) + tr[i]) / period;
    result[i] = atr;
  }

  return result;
}

export function computeADX(
  candles: Candle[],
  period = 14
): {
  adx: (number | null)[];
  plusDi: (number | null)[];
  minusDi: (number | null)[];
} {
  const len = candles.length;
  const adx: (number | null)[] = new Array(len).fill(null);
  const plusDi: (number | null)[] = new Array(len).fill(null);
  const minusDi: (number | null)[] = new Array(len).fill(null);

  if (len <= period * 2 || period <= 0) {
    return { adx, plusDi, minusDi };
  }

  const tr: number[] = new Array(len).fill(0);
  const plusDm: number[] = new Array(len).fill(0);
  const minusDm: number[] = new Array(len).fill(0);

  for (let i = 1; i < len; i++) {
    const upMove = candles[i].high - candles[i - 1].high;
    const downMove = candles[i - 1].low - candles[i].low;

    plusDm[i] = upMove > downMove && upMove > 0 ? upMove : 0;
    minusDm[i] = downMove > upMove && downMove > 0 ? downMove : 0;

    tr[i] = Math.max(
      candles[i].high - candles[i].low,
      Math.abs(candles[i].high - candles[i - 1].close),
      Math.abs(candles[i].low - candles[i - 1].close)
    );
  }

  let smoothTr = 0;
  let smoothPlusDm = 0;
  let smoothMinusDm = 0;
  for (let i = 1; i <= period; i++) {
    smoothTr += tr[i];
    smoothPlusDm += plusDm[i];
    smoothMinusDm += minusDm[i];
  }

  const dxValues: number[] = new Array(len).fill(0);

  for (let i = period; i < len; i++) {
    if (i > period) {
      smoothTr = smoothTr - smoothTr / period + tr[i];
      smoothPlusDm = smoothPlusDm - smoothPlusDm / period + plusDm[i];
      smoothMinusDm = smoothMinusDm - smoothMinusDm / period + minusDm[i];
    }

    const pDi = smoothTr > 0 ? (100 * smoothPlusDm) / smoothTr : 0;
    const mDi = smoothTr > 0 ? (100 * smoothMinusDm) / smoothTr : 0;
    plusDi[i] = pDi;
    minusDi[i] = mDi;

    const diSum = pDi + mDi;
    dxValues[i] = diSum > 0 ? (100 * Math.abs(pDi - mDi)) / diSum : 0;
  }

  let dxSum = 0;
  for (let i = period; i < period * 2; i++) {
    dxSum += dxValues[i];
  }
  let adxVal = dxSum / period;
  adx[period * 2 - 1] = adxVal;

  for (let i = period * 2; i < len; i++) {
    adxVal = (adxVal * (period - 1) + dxValues[i]) / period;
    adx[i] = adxVal;
  }

  return { adx, plusDi, minusDi };
}

export function detectFVGs(candles: Candle[], minGapSize: number): FairValueGap[] {
  const fvgs: FairValueGap[] = [];
  if (candles.length < 3) return fvgs;

  for (let i = 2; i < candles.length; i++) {
    const c0 = candles[i - 2];
    const c2 = candles[i];

    // Bullish FVG: gap between candle[i-2].high and candle[i].low
    if (c2.low > c0.high && c2.low - c0.high >= minGapSize) {
      let mitigated = false;
      for (let j = i + 1; j < candles.length; j++) {
        if (candles[j].low <= c0.high) {
          mitigated = true;
          break;
        }
      }
      fvgs.push({
        id: `fvg-bull-${c2.time}`,
        type: 'BULLISH',
        top: c2.low,
        bottom: c0.high,
        startIndex: i - 1,
        startTime: candles[i - 1].time,
        mitigated,
      });
    }

    // Bearish FVG: gap between candle[i].high and candle[i-2].low
    if (c2.high < c0.low && c0.low - c2.high >= minGapSize) {
      let mitigated = false;
      for (let j = i + 1; j < candles.length; j++) {
        if (candles[j].high >= c0.low) {
          mitigated = true;
          break;
        }
      }
      fvgs.push({
        id: `fvg-bear-${c2.time}`,
        type: 'BEARISH',
        top: c0.low,
        bottom: c2.high,
        startIndex: i - 1,
        startTime: candles[i - 1].time,
        mitigated,
      });
    }
  }

  return fvgs;
}

export function detectOrderBlocks(candles: Candle[], atrValues: (number | null)[]): OrderBlock[] {
  const obs: OrderBlock[] = [];
  if (candles.length < 4) return obs;

  for (let i = 2; i < candles.length - 1; i++) {
    const prev = candles[i - 1];
    const curr = candles[i];
    const atr = atrValues[i] ?? Math.abs(curr.high - curr.low);
    const body = Math.abs(curr.close - curr.open);

    // Bullish OB: bearish candle followed by strong bullish displacement
    if (prev.close < prev.open && curr.close > curr.open && body > atr * 1.15 && curr.close > prev.high) {
      obs.push({
        id: `ob-bull-${prev.time}`,
        type: 'BULLISH',
        high: prev.high,
        low: prev.low,
        index: i - 1,
        time: prev.time,
      });
    }

    // Bearish OB: bullish candle followed by strong bearish displacement
    if (prev.close > prev.open && curr.close < curr.open && body > atr * 1.15 && curr.close < prev.low) {
      obs.push({
        id: `ob-bear-${prev.time}`,
        type: 'BEARISH',
        high: prev.high,
        low: prev.low,
        index: i - 1,
        time: prev.time,
      });
    }
  }

  return obs;
}
