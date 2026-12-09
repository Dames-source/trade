import type {
  AccountState,
  BacktestPoint,
  BacktestResult,
  ClosedTrade,
  Position,
  RiskConfig,
  StrategyConfig,
  StrategyId,
  StrategyStat,
  SymbolCode,
  Timeframe,
} from '../types/trading';
import { generateHistoricalCandles } from './marketData';
import {
  calculatePositionProfit,
  computeJournalMetrics,
  evaluateKillSwitch,
  manageOpenPositionTick,
  SYMBOL_SPECS,
} from './risk';
import { computeChartOverlays, scanStrategiesAtBar, STRATEGY_META } from './strategies';

export function runStrategyBacktest(params: {
  symbol: SymbolCode;
  timeframe: Timeframe;
  initialBalance: number;
  barsCount?: number;
  strategies: StrategyConfig;
  risk: RiskConfig;
}): BacktestResult {
  const { symbol, timeframe, initialBalance, barsCount = 260, strategies, risk } = params;
  const spec = SYMBOL_SPECS[symbol];
  const candles = generateHistoricalCandles(symbol, timeframe, barsCount);
  const overlays = computeChartOverlays(candles, strategies, risk);

  let balance = initialBalance;
  let peakEquity = initialBalance;
  let dailyStartBalance = initialBalance;
  let lastDay = -1;
  let nextTicket = 900100;
  let openPositions: Position[] = [];
  const closedTrades: ClosedTrade[] = [];
  const equityCurve: BacktestPoint[] = [];
  let killSwitchHit = false;

  const spreadPrice = spec.baseSpreadPoints * spec.point;

  for (let i = 60; i < candles.length; i++) {
    const bar = candles[i];
    const day = Math.floor(bar.time / 86400);
    if (day !== lastDay) {
      lastDay = day;
      dailyStartBalance = balance;
    }

    const bid = bar.close;
    const ask = bar.close + spreadPrice;
    const atrNow = overlays.atr[i] ?? spec.atrTypical;

    // Manage existing open positions against bar high/low/close
    const remaining: Position[] = [];
    for (const pos of openPositions) {
      // Simulate intra-bar adverse/favorable prices conservatively
      const testBid = pos.side === 'BUY' ? bar.low : bar.high;
      const testAsk = testBid + spreadPrice;

      let res = manageOpenPositionTick({
        position: pos,
        bid: testBid,
        ask: testAsk,
        currentAtr: atrNow,
        spec,
        risk,
        accountEquity: balance,
      });

      if (!res.fullCloseTrade) {
        const favBid = pos.side === 'BUY' ? bar.high : bar.low;
        const favAsk = favBid + spreadPrice;
        res = manageOpenPositionTick({
          position: res.updatedPosition,
          bid: favBid,
          ask: favAsk,
          currentAtr: atrNow,
          spec,
          risk,
          accountEquity: balance,
        });
      }

      if (res.partialCloseTrade) {
        const partial = { ...res.partialCloseTrade, closeTime: bar.time };
        closedTrades.push(partial);
        balance += partial.profit;
      }

      if (res.fullCloseTrade) {
        const closed = { ...res.fullCloseTrade, closeTime: bar.time };
        closedTrades.push(closed);
        balance += closed.profit;
      } else {
        // Re-evaluate floating P&L at bar close
        const closePnl = calculatePositionProfit({
          side: res.updatedPosition.side,
          openPrice: res.updatedPosition.openPrice,
          closePrice: res.updatedPosition.side === 'BUY' ? bid : ask,
          volume: res.updatedPosition.volume,
          symbolSpec: spec,
          accountType: risk.accountType,
        });
        remaining.push({
          ...res.updatedPosition,
          currentPrice: res.updatedPosition.side === 'BUY' ? bid : ask,
          profit: closePnl,
        });
      }
    }
    openPositions = remaining;

    const floating = openPositions.reduce((s, p) => s + p.profit, 0);
    const equity = balance + floating;
    if (equity > peakEquity) peakEquity = equity;

    const accSnapshot: AccountState = {
      balance,
      equity,
      margin: 0,
      freeMargin: equity,
      marginLevel: 1000,
      dailyStartBalance,
      peakEquity,
      currency: risk.accountType === 'CENT' ? 'USC' : 'USD',
      killSwitchTriggered: killSwitchHit,
      killSwitchReason: null,
      autoTradingEnabled: !killSwitchHit,
      leverage: 500,
    };

    const ks = evaluateKillSwitch(accSnapshot, risk);
    if (ks.triggered && !killSwitchHit) {
      killSwitchHit = true;
      for (const pos of openPositions) {
        const closePrice = pos.side === 'BUY' ? bid : ask;
        const profit = calculatePositionProfit({
          side: pos.side,
          openPrice: pos.openPrice,
          closePrice,
          volume: pos.volume,
          symbolSpec: spec,
          accountType: risk.accountType,
        });
        balance += profit;
        closedTrades.push({
          ticket: pos.ticket,
          symbol,
          side: pos.side,
          volume: pos.volume,
          openPrice: pos.openPrice,
          closePrice,
          sl: pos.sl,
          tp: pos.tp,
          openTime: pos.openTime,
          closeTime: bar.time,
          profit,
          pips: Number(
            (((pos.side === 'BUY' ? closePrice - pos.openPrice : pos.openPrice - closePrice) / spec.pipSize)).toFixed(1)
          ),
          rrAchieved: pos.rrCurrent,
          strategyId: pos.strategyId,
          closeReason: 'KILL_SWITCH',
        });
      }
      openPositions = [];
    }

    // Look for new entries (supports multiple concurrent trades up to maxConcurrentTrades)
    const maxConcurrent = Math.max(1, risk.maxConcurrentTrades || 4);
    const maxPerStrategy = Math.max(1, risk.maxTradesPerStrategy || 2);
    if (!killSwitchHit && openPositions.length < maxConcurrent) {
      const candidates = scanStrategiesAtBar({
        candles,
        barIndex: i,
        symbol,
        equity,
        strategies,
        risk,
        overlays,
      });

      for (const candidate of candidates) {
        if (openPositions.length >= maxConcurrent) break;
        const stratCount = openPositions.filter((p) => p.strategyId === candidate.strategyId).length;
        if (stratCount >= maxPerStrategy) continue;
        const entryPrice = candidate.side === 'BUY' ? ask : bid;
        openPositions.push({
          ticket: nextTicket++,
          symbol,
          side: candidate.side === 'SELL' || candidate.side === 'SELL_STOP' ? 'SELL' : 'BUY',
          volume: candidate.lotSize,
          initialVolume: candidate.lotSize,
          openPrice: entryPrice,
          currentPrice: entryPrice,
          sl: candidate.sl,
          tp: candidate.tp,
          openTime: bar.time,
          magic: risk.magicNumber,
          strategyId: candidate.strategyId,
          comment: `Aegis:${candidate.strategyId}`,
          profit: 0,
          swap: 0,
          commission: 0,
          breakEvenApplied: false,
          partialClosed: false,
          rrCurrent: 0,
          atrAtEntry: atrNow,
        });
      }
    }

    const endEquity = balance + openPositions.reduce((s, p) => s + p.profit, 0);
    const ddPct = peakEquity > 0 ? Math.max(0, ((peakEquity - endEquity) / peakEquity) * 100) : 0;
    equityCurve.push({
      time: bar.time,
      equity: Number(endEquity.toFixed(2)),
      balance: Number(balance.toFixed(2)),
      drawdownPct: Number(ddPct.toFixed(2)),
    });
  }

  // Close remaining open positions at final bar close
  const lastBar = candles[candles.length - 1];
  for (const pos of openPositions) {
    const closePrice = pos.side === 'BUY' ? lastBar.close : lastBar.close + spreadPrice;
    const profit = calculatePositionProfit({
      side: pos.side,
      openPrice: pos.openPrice,
      closePrice,
      volume: pos.volume,
      symbolSpec: spec,
      accountType: risk.accountType,
    });
    balance += profit;
    closedTrades.push({
      ticket: pos.ticket,
      symbol,
      side: pos.side,
      volume: pos.volume,
      openPrice: pos.openPrice,
      closePrice,
      sl: pos.sl,
      tp: pos.tp,
      openTime: pos.openTime,
      closeTime: lastBar.time,
      profit,
      pips: Number(
        (((pos.side === 'BUY' ? closePrice - pos.openPrice : pos.openPrice - closePrice) / spec.pipSize)).toFixed(1)
      ),
      rrAchieved: pos.rrCurrent,
      strategyId: pos.strategyId,
      closeReason: 'MANUAL',
    });
  }

  const metrics = computeJournalMetrics(closedTrades, initialBalance);

  const strategyIds: StrategyId[] = ['ema_adx', 'smc_fvg', 'bb_rsi', 'session_breakout'];
  const strategyBreakdown: StrategyStat[] = strategyIds.map((sid) => {
    const sTrades = closedTrades.filter((t) => t.strategyId === sid);
    const sMetrics = computeJournalMetrics(sTrades, initialBalance);
    return {
      strategyId: sid,
      label: STRATEGY_META[sid].shortName,
      trades: sTrades.length,
      winRate: sMetrics.winRate,
      netProfit: sMetrics.netProfit,
      profitFactor: sMetrics.profitFactor,
    };
  });

  return {
    symbol,
    timeframe,
    barsTested: candles.length,
    initialBalance,
    finalBalance: Number(balance.toFixed(2)),
    equityCurve,
    trades: closedTrades,
    metrics,
    strategyBreakdown,
    killSwitchHit,
  };
}
