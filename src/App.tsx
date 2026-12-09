import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Code2,
  Menu,
  Sliders,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  AccountState,
  AccountType,
  Candle,
  ClosedTrade,
  PendingOrder,
  Position,
  RegimeAnalysis,
  RiskConfig,
  SignalCandidate,
  StrategyConfig,
  SymbolCode,
  Timeframe,
} from './types/trading';
import {
  advanceMarketTick,
  createSeedClosedTrades,
  generateHistoricalCandles,
} from './engine/marketData';
import {
  calculateNormalizedLotSize,
  calculatePositionProfit,
  calculateRequiredMargin,
  checkExecutionGuards,
  evaluateKillSwitch,
  manageOpenPositionTick,
  normalizeLots,
  SYMBOL_SPECS,
} from './engine/risk';
import {
  computeChartOverlays,
  computeQuantitativeRegime,
  DEFAULT_RISK_CONFIG,
  DEFAULT_STRATEGY_CONFIG,
  scanStrategiesAtBar,
  selectAutoTradesForBar,
} from './engine/strategies';
import { TerminalView } from './components/TerminalView';
import { StrategiesRiskView } from './components/StrategiesRiskView';
import { BacktesterView } from './components/BacktesterView';
import { JournalView } from './components/JournalView';
import { CodeExportView } from './components/CodeExportView';

type NavView = 'terminal' | 'strategies' | 'backtester' | 'journal' | 'export';

const ALL_SYMBOLS: SymbolCode[] = [
  'EURUSD',
  'XAUUSD',
  'GBPUSD',
  'USDJPY',
  'US30',
  'NAS100',
];

function createInitialAccount(accountType: AccountType): AccountState {
  const baseBalance = accountType === 'MICRO' ? 2500 : accountType === 'CENT' ? 50000 : 10000;
  return {
    balance: baseBalance,
    equity: baseBalance,
    margin: 0,
    freeMargin: baseBalance,
    marginLevel: 0,
    dailyStartBalance: baseBalance,
    peakEquity: baseBalance,
    currency: accountType === 'CENT' ? 'USC' : 'USD',
    killSwitchTriggered: false,
    killSwitchReason: null,
    autoTradingEnabled: true,
    leverage: 500,
  };
}

function createInitialPositions(
  candlesBySymbol: Record<SymbolCode, Candle[]>,
  accountType: AccountType
): Position[] {
  const xauCandles = candlesBySymbol.XAUUSD;
  const eurCandles = candlesBySymbol.EURUSD;
  const xauLast = xauCandles[xauCandles.length - 1]?.close ?? SYMBOL_SPECS.XAUUSD.basePrice;
  const eurLast = eurCandles[eurCandles.length - 1]?.close ?? SYMBOL_SPECS.EURUSD.basePrice;

  const xauEntry = Number((xauLast - 1.8).toFixed(2));
  const eurEntry = Number((eurLast + 0.00045).toFixed(5));
  const xauVol = accountType === 'CENT' ? 12.0 : 0.2;
  const eurVol = accountType === 'CENT' ? 25.0 : 0.35;

  return [
    {
      ticket: 710402,
      symbol: 'EURUSD',
      side: 'SELL',
      volume: eurVol,
      initialVolume: eurVol,
      openPrice: eurEntry,
      currentPrice: eurLast,
      sl: Number((eurEntry + 0.0018).toFixed(5)),
      tp: Number((eurEntry - 0.0036).toFixed(5)),
      openTime: Math.floor(Date.now() / 1000) - 1800,
      magic: DEFAULT_RISK_CONFIG.magicNumber,
      strategyId: 'ema_adx',
      comment: 'Aegis:ema_adx',
      profit: calculatePositionProfit({
        side: 'SELL',
        openPrice: eurEntry,
        closePrice: eurLast,
        volume: eurVol,
        symbolSpec: SYMBOL_SPECS.EURUSD,
        accountType,
      }),
      swap: 0,
      commission: 0,
      breakEvenApplied: false,
      partialClosed: false,
      rrCurrent: Number(((eurEntry - eurLast) / 0.0018).toFixed(2)),
      atrAtEntry: 0.0012,
    },
    {
      ticket: 710401,
      symbol: 'XAUUSD',
      side: 'BUY',
      volume: xauVol,
      initialVolume: xauVol,
      openPrice: xauEntry,
      currentPrice: xauLast,
      sl: Number((xauEntry - 5.2).toFixed(2)),
      tp: Number((xauEntry + 11.4).toFixed(2)),
      openTime: Math.floor(Date.now() / 1000) - 2400,
      magic: DEFAULT_RISK_CONFIG.magicNumber,
      strategyId: 'smc_fvg',
      comment: 'Aegis:smc_fvg',
      profit: calculatePositionProfit({
        side: 'BUY',
        openPrice: xauEntry,
        closePrice: xauLast,
        volume: xauVol,
        symbolSpec: SYMBOL_SPECS.XAUUSD,
        accountType,
      }),
      swap: 0,
      commission: 0,
      breakEvenApplied: false,
      partialClosed: false,
      rrCurrent: Number(((xauLast - xauEntry) / 5.2).toFixed(2)),
      atrAtEntry: 3.45,
    },
  ];
}

export default function App() {
  const [activeView, setActiveView] = useState<NavView>('terminal');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [symbol, setSymbol] = useState<SymbolCode>('EURUSD');
  const [timeframe, setTimeframe] = useState<Timeframe>('M15');
  const [strategies, setStrategies] = useState<StrategyConfig>(DEFAULT_STRATEGY_CONFIG);
  const [risk, setRisk] = useState<RiskConfig>(DEFAULT_RISK_CONFIG);

  const [candlesBySymbol, setCandlesBySymbol] = useState<Record<SymbolCode, Candle[]>>(() => ({
    XAUUSD: generateHistoricalCandles('XAUUSD', 'M15', 160),
    EURUSD: generateHistoricalCandles('EURUSD', 'M15', 160),
    GBPUSD: generateHistoricalCandles('GBPUSD', 'M15', 160),
    USDJPY: generateHistoricalCandles('USDJPY', 'M15', 160),
    US30: generateHistoricalCandles('US30', 'M15', 160),
    NAS100: generateHistoricalCandles('NAS100', 'M15', 160),
  }));

  const [account, setAccount] = useState<AccountState>(() => createInitialAccount('STANDARD'));
  const [positions, setPositions] = useState<Position[]>(() =>
    createInitialPositions(
      {
        XAUUSD: generateHistoricalCandles('XAUUSD', 'M15', 160),
        EURUSD: generateHistoricalCandles('EURUSD', 'M15', 160),
        GBPUSD: generateHistoricalCandles('GBPUSD', 'M15', 160),
        USDJPY: generateHistoricalCandles('USDJPY', 'M15', 160),
        US30: generateHistoricalCandles('US30', 'M15', 160),
        NAS100: generateHistoricalCandles('NAS100', 'M15', 160),
      },
      'STANDARD'
    )
  );
  const [pendingOrders, setPendingOrders] = useState<PendingOrder[]>([]);
  const [closedTrades, setClosedTrades] = useState<ClosedTrade[]>(() => createSeedClosedTrades());

  const [simRunning, setSimRunning] = useState(true);
  const [bridgeConnected, setBridgeConnected] = useState(false);
  const [regimeOverride, setRegimeOverride] = useState<RegimeAnalysis | null>(null);
  const [regimeLoading, setRegimeLoading] = useState(false);
  const [regimeError, setRegimeError] = useState<string | null>(null);
  const [autoRegimeSync, setAutoRegimeSync] = useState(false);

  const tickCounterRef = useRef(1);
  const nextTicketRef = useRef(710450);
  const lastAutoBarTimeRef = useRef(0);
  const equityRef = useRef(account.equity);
  equityRef.current = account.equity;

  const activeCandles = candlesBySymbol[symbol];

  const overlays = useMemo(
    () => computeChartOverlays(activeCandles, strategies, risk),
    [activeCandles, strategies, risk]
  );

  const quantRegime = useMemo(
    () => computeQuantitativeRegime(activeCandles),
    [activeCandles]
  );

  const activeRegime = regimeOverride ?? quantRegime;

  const liveSignals = useMemo(
    () =>
      scanStrategiesAtBar({
        candles: activeCandles,
        barIndex: activeCandles.length - 1,
        symbol,
        equity: account.equity,
        strategies,
        risk,
        overlays,
      }),
    [activeCandles, symbol, account.equity, strategies, risk, overlays]
  );

  // Switch timeframe regenerates candles for the active symbol
  const handleSelectTimeframe = useCallback(
    (tf: Timeframe) => {
      setTimeframe(tf);
      setRegimeOverride(null);
      setCandlesBySymbol((prev) => ({
        ...prev,
        [symbol]: generateHistoricalCandles(symbol, tf, 160),
      }));
    },
    [symbol]
  );

  const handleSelectSymbol = useCallback(
    (sym: SymbolCode) => {
      setSymbol(sym);
      setRegimeOverride(null);
      setCandlesBySymbol((prev) => ({
        ...prev,
        [sym]: generateHistoricalCandles(sym, timeframe, 160),
      }));
      setMobileNavOpen(false);
    },
    [timeframe]
  );

  // Live WebSocket bridge listener (/ws/dashboard)
  useEffect(() => {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws/dashboard`;
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(wsUrl);
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'bridge_status') {
            setBridgeConnected(Boolean(msg.connected));
          } else if (msg.type === 'mt5_telemetry' && msg.account) {
            setBridgeConnected(true);
            setAccount((prev) => ({
              ...prev,
              balance: Number(msg.account.balance ?? prev.balance),
              equity: Number(msg.account.equity ?? prev.equity),
              margin: Number(msg.account.margin ?? prev.margin),
              freeMargin: Number(msg.account.freeMargin ?? prev.freeMargin),
              marginLevel: Number(msg.account.marginLevel ?? prev.marginLevel),
              killSwitchTriggered: Boolean(msg.account.killSwitchTriggered),
            }));
            if (Array.isArray(msg.positions)) {
              setPositions(
                msg.positions.map((p: Position) => ({
                  ...p,
                  initialVolume: p.volume,
                  openTime: Math.floor(Date.now() / 1000),
                  swap: 0,
                  commission: 0,
                  breakEvenApplied: false,
                  partialClosed: false,
                  rrCurrent: 0,
                  atrAtEntry: 0,
                  strategyId: 'ema_adx',
                }))
              );
            }
          }
        } catch {
          // Ignore malformed WS payloads
        }
      };
    } catch {
      // Ignore WS connection errors in isolated environments
    }

    return () => {
      if (ws) ws.close();
    };
  }, []);

  // Recalculate account equity/margin whenever positions or balance change
  const syncAccountFromPositions = useCallback(
    (nextBalance: number, nextPositions: Position[], currentAcc: AccountState): AccountState => {
      const floating = nextPositions.reduce((s, p) => s + p.profit, 0);
      const nextEquity = Number((nextBalance + floating).toFixed(2));
      const usedMargin = nextPositions.reduce(
        (s, p) =>
          s +
          calculateRequiredMargin({
            price: p.openPrice,
            volume: p.volume,
            symbolSpec: SYMBOL_SPECS[p.symbol],
            accountType: risk.accountType,
            leverage: currentAcc.leverage,
          }),
        0
      );
      const nextPeak = Math.max(currentAcc.peakEquity, nextEquity);
      const nextAcc: AccountState = {
        ...currentAcc,
        balance: Number(nextBalance.toFixed(2)),
        equity: nextEquity,
        margin: Number(usedMargin.toFixed(2)),
        freeMargin: Number((nextEquity - usedMargin).toFixed(2)),
        marginLevel: usedMargin > 0 ? Number(((nextEquity / usedMargin) * 100).toFixed(1)) : 0,
        peakEquity: nextPeak,
      };
      return nextAcc;
    },
    [risk.accountType]
  );

  // Market tick simulator loop
  useEffect(() => {
    if (!simRunning || bridgeConnected) return;

    const timer = setInterval(() => {
      tickCounterRef.current += 1;
      const tickNum = tickCounterRef.current;

      setCandlesBySymbol((prevCandles) => {
        const updatedCandles: Record<SymbolCode, Candle[]> = { ...prevCandles };
        // Always tick the active symbol plus any symbol with open positions
        const symbolsToTick = new Set<SymbolCode>([symbol]);
        positions.forEach((p) => symbolsToTick.add(p.symbol));

        for (const sym of symbolsToTick) {
          updatedCandles[sym] = advanceMarketTick(prevCandles[sym], sym, timeframe, tickNum);
        }

        // Update open positions against latest candle prices
        let balanceDelta = 0;
        const newlyClosed: ClosedTrade[] = [];
        const remainingPositions: Position[] = [];

        for (const pos of positions) {
          const pSpec = SYMBOL_SPECS[pos.symbol];
          const pCandles = updatedCandles[pos.symbol];
          const lastBar = pCandles[pCandles.length - 1];
          const bid = lastBar?.close ?? pos.currentPrice;
          const ask = Number((bid + pSpec.baseSpreadPoints * pSpec.point).toFixed(pSpec.digits));

          const managed = manageOpenPositionTick({
            position: pos,
            bid,
            ask,
            currentAtr: pos.atrAtEntry || pSpec.atrTypical,
            spec: pSpec,
            risk,
            accountEquity: equityRef.current,
          });

          if (managed.partialCloseTrade) {
            newlyClosed.push(managed.partialCloseTrade);
            balanceDelta += managed.partialCloseTrade.profit;
          }
          if (managed.fullCloseTrade) {
            newlyClosed.push(managed.fullCloseTrade);
            balanceDelta += managed.fullCloseTrade.profit;
          } else {
            remainingPositions.push(managed.updatedPosition);
          }
        }

        if (newlyClosed.length > 0) {
          setClosedTrades((prev) => [...newlyClosed, ...prev]);
        }

        setAccount((prevAcc) => {
          const synced = syncAccountFromPositions(
            prevAcc.balance + balanceDelta,
            remainingPositions,
            prevAcc
          );
          const ks = evaluateKillSwitch(synced, risk);
          if (ks.triggered && !synced.killSwitchTriggered) {
            // Engage Kill-Switch: close all remaining positions immediately
            let ksDelta = 0;
            const ksTrades: ClosedTrade[] = remainingPositions.map((p) => {
              ksDelta += p.profit;
              return {
                ticket: p.ticket,
                symbol: p.symbol,
                side: p.side,
                volume: p.volume,
                openPrice: p.openPrice,
                closePrice: p.currentPrice,
                sl: p.sl,
                tp: p.tp,
                openTime: p.openTime,
                closeTime: Math.floor(Date.now() / 1000),
                profit: p.profit,
                pips: Number(
                  (
                    ((p.side === 'BUY' ? p.currentPrice - p.openPrice : p.openPrice - p.currentPrice) /
                      SYMBOL_SPECS[p.symbol].pipSize)
                  ).toFixed(1)
                ),
                rrAchieved: p.rrCurrent,
                strategyId: p.strategyId,
                closeReason: 'KILL_SWITCH',
              };
            });
            if (ksTrades.length > 0) {
              setClosedTrades((prev) => [...ksTrades, ...prev]);
            }
            setPositions([]);
            setPendingOrders([]);
            const finalBal = Number((synced.balance + ksDelta).toFixed(2));
            return {
              ...synced,
              balance: finalBal,
              equity: finalBal,
              margin: 0,
              freeMargin: finalBal,
              marginLevel: 0,
              killSwitchTriggered: true,
              killSwitchReason: ks.reason,
              autoTradingEnabled: false,
            };
          }
          setPositions(remainingPositions);
          return synced;
        });

        return updatedCandles;
      });
    }, 1500);

    return () => clearInterval(timer);
  }, [simRunning, bridgeConnected, symbol, timeframe, positions, risk, syncAccountFromPositions]);

  const handlePlaceOrder = (params: {
    side: 'BUY' | 'SELL';
    sl: number;
    tp: number;
    lotSize: number;
    strategyId: SignalCandidate['strategyId'];
    comment: string;
  }) => {
    if (account.killSwitchTriggered) return;
    const spec = SYMBOL_SPECS[symbol];
    const lastPrice = activeCandles[activeCandles.length - 1]?.close ?? spec.basePrice;
    const ask = Number((lastPrice + spec.baseSpreadPoints * spec.point).toFixed(spec.digits));
    const entry = params.side === 'BUY' ? ask : lastPrice;
    const atrNow = overlays.atr[overlays.atr.length - 1] ?? spec.atrTypical;

    if (bridgeConnected) {
      fetch('/api/bridge/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'OPEN_ORDER',
          symbol,
          side: params.side,
          volume: params.lotSize,
          sl: params.sl,
          tp: params.tp,
          comment: params.comment,
        }),
      }).catch(() => {});
    }

    const newPos: Position = {
      ticket: nextTicketRef.current++,
      symbol,
      side: params.side,
      volume: params.lotSize,
      initialVolume: params.lotSize,
      openPrice: entry,
      currentPrice: lastPrice,
      sl: params.sl,
      tp: params.tp,
      openTime: Math.floor(Date.now() / 1000),
      magic: risk.magicNumber,
      strategyId: params.strategyId,
      comment: params.comment,
      profit: calculatePositionProfit({
        side: params.side,
        openPrice: entry,
        closePrice: params.side === 'BUY' ? lastPrice : ask,
        volume: params.lotSize,
        symbolSpec: spec,
        accountType: risk.accountType,
      }),
      swap: 0,
      commission: 0,
      breakEvenApplied: false,
      partialClosed: false,
      rrCurrent: 0,
      atrAtEntry: atrNow,
    };

    const nextPositions = [newPos, ...positions];
    setPositions(nextPositions);
    setAccount((prev) => syncAccountFromPositions(prev.balance, nextPositions, prev));
  };

  const handlePlaceManualOrder = (side: 'BUY' | 'SELL') => {
    const spec = SYMBOL_SPECS[symbol];
    const lastPrice = activeCandles[activeCandles.length - 1]?.close ?? spec.basePrice;
    const atrNow = overlays.atr[overlays.atr.length - 1] ?? spec.atrTypical;
    const slDist = Math.max(spec.point * 25, atrNow * risk.atrSlMultiplier);
    const tpDist = slDist * (risk.atrTpMultiplier / Math.max(0.5, risk.atrSlMultiplier));
    const lots = calculateNormalizedLotSize({
      equity: account.equity,
      riskPercent: risk.riskPercentPerTrade,
      slDistancePrice: slDist,
      symbolSpec: spec,
      accountType: risk.accountType,
      lotMultiplier: risk.lotMultiplier,
      fixedLotSize: risk.fixedLotSize,
    });

    const sl =
      side === 'BUY'
        ? Number((lastPrice - slDist).toFixed(spec.digits))
        : Number((lastPrice + slDist).toFixed(spec.digits));
    const tp =
      side === 'BUY'
        ? Number((lastPrice + tpDist).toFixed(spec.digits))
        : Number((lastPrice - tpDist).toFixed(spec.digits));

    handlePlaceOrder({
      side,
      sl,
      tp,
      lotSize: lots,
      strategyId: 'ema_adx',
      comment: `Aegis:Manual_${side}`,
    });
  };

  const handleExecuteSignal = useCallback(
    (sig: SignalCandidate) => {
      const side: 'BUY' | 'SELL' = sig.side.startsWith('SELL') ? 'SELL' : 'BUY';
      handlePlaceOrder({
        side,
        sl: sig.sl,
        tp: sig.tp,
        lotSize: sig.lotSize,
        strategyId: sig.strategyId,
        comment: `Aegis:${sig.strategyId}`,
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [symbol, activeCandles, overlays.atr, risk, account.killSwitchTriggered, bridgeConnected, positions]
  );

  // Autonomous execution engine: opens multiple qualifying signals concurrently when Auto-Trade is ON
  useEffect(() => {
    const currentBar = activeCandles[activeCandles.length - 1];
    if (!currentBar) return;
    const spec = SYMBOL_SPECS[symbol];
    const guardEval = checkExecutionGuards({
      spreadPoints: spec.baseSpreadPoints,
      utcHour: new Date().getUTCHours(),
      risk,
    });

    const selectedList = selectAutoTradesForBar({
      signals: liveSignals,
      openPositions: positions,
      maxConcurrentPositions: risk.maxConcurrentTrades,
      maxTradesPerStrategy: risk.maxTradesPerStrategy,
      killSwitchTriggered: account.killSwitchTriggered,
      autoTradingEnabled: account.autoTradingEnabled,
      regimePauseEntries: autoRegimeSync && activeRegime.pauseEntries,
      executionGuardAllowed: guardEval.allowed,
      lastAutoBarTime: lastAutoBarTimeRef.current,
      currentBarTime: currentBar.time,
    });

    if (selectedList.length > 0) {
      lastAutoBarTimeRef.current = currentBar.time;
      const lastPrice = currentBar.close ?? spec.basePrice;
      const ask = Number((lastPrice + spec.baseSpreadPoints * spec.point).toFixed(spec.digits));
      const atrNow = overlays.atr[overlays.atr.length - 1] ?? spec.atrTypical;

      // Close losing opposite positions if closeOnOppositeSignal is active
      let workingPositions = [...positions];
      const oppClosedTrades: ClosedTrade[] = [];
      let oppDelta = 0;

      if (risk.closeOnOppositeSignal) {
        const incomingSides = new Set(
          selectedList.map((s) => (s.side.startsWith('SELL') ? 'SELL' : 'BUY'))
        );
        const kept: Position[] = [];
        for (const p of workingPositions) {
          const isOppLosing =
            p.symbol === symbol &&
            p.profit < 0 &&
            ((p.side === 'BUY' && incomingSides.has('SELL')) ||
              (p.side === 'SELL' && incomingSides.has('BUY')));
          if (isOppLosing) {
            oppDelta += p.profit;
            oppClosedTrades.push({
              ticket: p.ticket,
              symbol: p.symbol,
              side: p.side,
              volume: p.volume,
              openPrice: p.openPrice,
              closePrice: p.currentPrice,
              sl: p.sl,
              tp: p.tp,
              openTime: p.openTime,
              closeTime: Math.floor(Date.now() / 1000),
              profit: p.profit,
              pips: Number(
                (
                  ((p.side === 'BUY' ? p.currentPrice - p.openPrice : p.openPrice - p.currentPrice) /
                    spec.pipSize)
                ).toFixed(1)
              ),
              rrAchieved: p.rrCurrent,
              strategyId: p.strategyId,
              closeReason: 'LOSS_CUT',
            });
          } else {
            kept.push(p);
          }
        }
        workingPositions = kept;
      }

      const newlyOpened: Position[] = selectedList.map((sig) => {
        const side: 'BUY' | 'SELL' = sig.side.startsWith('SELL') ? 'SELL' : 'BUY';
        const entry = side === 'BUY' ? ask : lastPrice;
        if (bridgeConnected) {
          fetch('/api/bridge/command', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'OPEN_ORDER',
              symbol,
              side,
              volume: sig.lotSize,
              sl: sig.sl,
              tp: sig.tp,
              comment: `Aegis:${sig.strategyId}`,
            }),
          }).catch(() => {});
        }
        return {
          ticket: nextTicketRef.current++,
          symbol,
          side,
          volume: sig.lotSize,
          initialVolume: sig.lotSize,
          openPrice: entry,
          currentPrice: lastPrice,
          sl: sig.sl,
          tp: sig.tp,
          openTime: Math.floor(Date.now() / 1000),
          magic: risk.magicNumber,
          strategyId: sig.strategyId,
          comment: `Aegis:${sig.strategyId}`,
          profit: calculatePositionProfit({
            side,
            openPrice: entry,
            closePrice: side === 'BUY' ? lastPrice : ask,
            volume: sig.lotSize,
            symbolSpec: spec,
            accountType: risk.accountType,
          }),
          swap: 0,
          commission: 0,
          breakEvenApplied: false,
          partialClosed: false,
          rrCurrent: 0,
          atrAtEntry: atrNow,
        };
      });

      const nextPositions = [...newlyOpened, ...workingPositions];
      if (oppClosedTrades.length > 0) {
        setClosedTrades((prev) => [...oppClosedTrades, ...prev]);
      }
      setPositions(nextPositions);
      setAccount((prev) =>
        syncAccountFromPositions(prev.balance + oppDelta, nextPositions, prev)
      );
    }
  }, [
    activeCandles,
    symbol,
    overlays.atr,
    risk,
    liveSignals,
    positions,
    account.killSwitchTriggered,
    account.autoTradingEnabled,
    autoRegimeSync,
    activeRegime.pauseEntries,
    bridgeConnected,
    syncAccountFromPositions,
  ]);

  const handleMoveToBreakEven = (ticket: number) => {
    setPositions((prev) =>
      prev.map((p) => {
        if (p.ticket !== ticket) return p;
        const spec = SYMBOL_SPECS[p.symbol];
        const spread = spec.baseSpreadPoints * spec.point;
        const beSl =
          p.side === 'BUY'
            ? Number((p.openPrice + spread).toFixed(spec.digits))
            : Number((p.openPrice - spread).toFixed(spec.digits));
        return { ...p, sl: beSl, breakEvenApplied: true };
      })
    );
  };

  const handleMoveAllBreakEven = () => {
    setPositions((prev) =>
      prev.map((p) => {
        const spec = SYMBOL_SPECS[p.symbol];
        const spread = spec.baseSpreadPoints * spec.point;
        const beSl =
          p.side === 'BUY'
            ? Number((p.openPrice + spread).toFixed(spec.digits))
            : Number((p.openPrice - spread).toFixed(spec.digits));
        return { ...p, sl: beSl, breakEvenApplied: true };
      })
    );
  };

  const handlePartialClose = (ticket: number) => {
    const target = positions.find((p) => p.ticket === ticket);
    if (!target) return;
    const spec = SYMBOL_SPECS[target.symbol];
    const closeVol = normalizeLots(target.volume * 0.5, spec);
    const remainVol = normalizeLots(target.volume - closeVol, spec);
    if (closeVol < spec.volumeMin || remainVol < spec.volumeMin) {
      handleClosePosition(ticket);
      return;
    }

    const partialProfit = calculatePositionProfit({
      side: target.side,
      openPrice: target.openPrice,
      closePrice: target.currentPrice,
      volume: closeVol,
      symbolSpec: spec,
      accountType: risk.accountType,
    });

    const closedPart: ClosedTrade = {
      ticket: target.ticket * 10 + 1,
      symbol: target.symbol,
      side: target.side,
      volume: closeVol,
      openPrice: target.openPrice,
      closePrice: target.currentPrice,
      sl: target.sl,
      tp: target.tp,
      openTime: target.openTime,
      closeTime: Math.floor(Date.now() / 1000),
      profit: partialProfit,
      pips: Number(
        (
          ((target.side === 'BUY'
            ? target.currentPrice - target.openPrice
            : target.openPrice - target.currentPrice) /
            spec.pipSize)
        ).toFixed(1)
      ),
      rrAchieved: target.rrCurrent,
      strategyId: target.strategyId,
      closeReason: 'PARTIAL',
    };

    const nextPositions = positions.map((p) =>
      p.ticket === ticket
        ? {
            ...p,
            volume: remainVol,
            partialClosed: true,
            profit: calculatePositionProfit({
              side: p.side,
              openPrice: p.openPrice,
              closePrice: p.currentPrice,
              volume: remainVol,
              symbolSpec: spec,
              accountType: risk.accountType,
            }),
          }
        : p
    );

    setClosedTrades((prev) => [closedPart, ...prev]);
    setPositions(nextPositions);
    setAccount((prev) =>
      syncAccountFromPositions(prev.balance + partialProfit, nextPositions, prev)
    );
  };

  const handleClosePosition = (ticket: number) => {
    const target = positions.find((p) => p.ticket === ticket);
    if (!target) return;
    const spec = SYMBOL_SPECS[target.symbol];
    const closed: ClosedTrade = {
      ticket: target.ticket,
      symbol: target.symbol,
      side: target.side,
      volume: target.volume,
      openPrice: target.openPrice,
      closePrice: target.currentPrice,
      sl: target.sl,
      tp: target.tp,
      openTime: target.openTime,
      closeTime: Math.floor(Date.now() / 1000),
      profit: target.profit,
      pips: Number(
        (
          ((target.side === 'BUY'
            ? target.currentPrice - target.openPrice
            : target.openPrice - target.currentPrice) /
            spec.pipSize)
        ).toFixed(1)
      ),
      rrAchieved: target.rrCurrent,
      strategyId: target.strategyId,
      closeReason: 'MANUAL',
    };

    const nextPositions = positions.filter((p) => p.ticket !== ticket);
    setClosedTrades((prev) => [closed, ...prev]);
    setPositions(nextPositions);
    setAccount((prev) =>
      syncAccountFromPositions(prev.balance + target.profit, nextPositions, prev)
    );
  };

  const handleCloseAllPositions = () => {
    if (bridgeConnected) {
      fetch('/api/bridge/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'CLOSE_ALL', symbol }),
      }).catch(() => {});
    }
    if (positions.length === 0 && pendingOrders.length === 0) return;
    let delta = 0;
    const closedList: ClosedTrade[] = positions.map((p) => {
      delta += p.profit;
      const spec = SYMBOL_SPECS[p.symbol];
      return {
        ticket: p.ticket,
        symbol: p.symbol,
        side: p.side,
        volume: p.volume,
        openPrice: p.openPrice,
        closePrice: p.currentPrice,
        sl: p.sl,
        tp: p.tp,
        openTime: p.openTime,
        closeTime: Math.floor(Date.now() / 1000),
        profit: p.profit,
        pips: Number(
          (
            ((p.side === 'BUY'
              ? p.currentPrice - p.openPrice
              : p.openPrice - p.currentPrice) /
              spec.pipSize)
          ).toFixed(1)
        ),
        rrAchieved: p.rrCurrent,
        strategyId: p.strategyId,
        closeReason: 'MANUAL',
      };
    });

    setClosedTrades((prev) => [...closedList, ...prev]);
    setPositions([]);
    setPendingOrders([]);
    setAccount((prev) => syncAccountFromPositions(prev.balance + delta, [], prev));
  };

  const handleSimulateDrawdownSpike = () => {
    const lossAmount = Number(
      (account.dailyStartBalance * ((risk.dailyLossLimitPercent + 0.4) / 100)).toFixed(2)
    );
    const breachedBalance = Math.max(0, Number((account.balance - lossAmount).toFixed(2)));
    const closedList: ClosedTrade[] = positions.map((p) => {
      const spec = SYMBOL_SPECS[p.symbol];
      return {
        ticket: p.ticket,
        symbol: p.symbol,
        side: p.side,
        volume: p.volume,
        openPrice: p.openPrice,
        closePrice: p.currentPrice,
        sl: p.sl,
        tp: p.tp,
        openTime: p.openTime,
        closeTime: Math.floor(Date.now() / 1000),
        profit: p.profit,
        pips: Number(
          (
            ((p.side === 'BUY'
              ? p.currentPrice - p.openPrice
              : p.openPrice - p.currentPrice) /
              spec.pipSize)
          ).toFixed(1)
        ),
        rrAchieved: p.rrCurrent,
        strategyId: p.strategyId,
        closeReason: 'KILL_SWITCH',
      };
    });
    if (closedList.length > 0) {
      setClosedTrades((prev) => [...closedList, ...prev]);
    }
    setPositions([]);
    setPendingOrders([]);
    setAccount((prev) => ({
      ...prev,
      balance: breachedBalance,
      equity: breachedBalance,
      margin: 0,
      freeMargin: breachedBalance,
      marginLevel: 0,
      killSwitchTriggered: true,
      killSwitchReason: `Daily loss limit hit (${(risk.dailyLossLimitPercent + 0.4).toFixed(
        2
      )}% >= ${risk.dailyLossLimitPercent.toFixed(2)}%)`,
      autoTradingEnabled: false,
    }));
  };

  const handleResetKillSwitch = () => {
    const fresh = createInitialAccount(risk.accountType);
    setAccount(fresh);
  };

  const handleSwitchAccountType = (tier: AccountType) => {
    setRisk((prev) => ({ ...prev, accountType: tier }));
    const freshAcc = createInitialAccount(tier);
    setAccount(freshAcc);
    setPositions(createInitialPositions(candlesBySymbol, tier));
  };

  const applyRecommendedToStrategies = (rec: RegimeAnalysis) => {
    setStrategies((prev) => ({
      ema_adx: {
        ...prev.ema_adx,
        enabled: !rec.pauseEntries && rec.recommendedStrategies.includes('ema_adx'),
      },
      smc_fvg: {
        ...prev.smc_fvg,
        enabled: !rec.pauseEntries && rec.recommendedStrategies.includes('smc_fvg'),
      },
      bb_rsi: {
        ...prev.bb_rsi,
        enabled: !rec.pauseEntries && rec.recommendedStrategies.includes('bb_rsi'),
      },
      session_breakout: {
        ...prev.session_breakout,
        enabled: !rec.pauseEntries && rec.recommendedStrategies.includes('session_breakout'),
      },
    }));
  };

  const handleAnalyzeGeminiRegime = async () => {
    setRegimeLoading(true);
    setRegimeError(null);
    try {
      const response = await fetch('/api/regime/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol,
          timeframe,
          candles: activeCandles.slice(-40),
          metrics: quantRegime.metrics,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setRegimeError(data.error ?? 'Gemini AI market regime request failed.');
      } else {
        setRegimeOverride(data as RegimeAnalysis);
        if (autoRegimeSync) {
          applyRecommendedToStrategies(data as RegimeAnalysis);
        }
      }
    } catch (err) {
      setRegimeError(
        err instanceof Error ? err.message : 'Network error calling Gemini market regime endpoint.'
      );
    } finally {
      setRegimeLoading(false);
    }
  };

  const navItems: { id: NavView; label: string; icon: React.ReactNode }[] = [
    { id: 'terminal', label: 'Live Terminal', icon: <Activity className="w-4 h-4" /> },
    { id: 'strategies', label: 'Strategies & Risk', icon: <Sliders className="w-4 h-4" /> },
    { id: 'backtester', label: 'Backtester', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'journal', label: 'Trade Journal', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'export', label: 'MT5 Code Export', icon: <Code2 className="w-4 h-4" /> },
  ];

  const viewTitleMap: Record<NavView, string> = {
    terminal: 'Live Trading Terminal',
    strategies: 'Multi-Strategy & Risk Engine',
    backtester: 'Strategy Backtester',
    journal: 'Trade Journal & Analytics',
    export: 'Export MT5 Bot Code',
  };

  return (
    <div className="min-h-screen flex bg-[#090D16] text-slate-100">
      {/* Desktop Sidebar (240px) */}
      <aside
        className={`${
          mobileNavOpen ? 'fixed inset-y-0 left-0 z-50 flex' : 'hidden'
        } lg:flex lg:static w-60 shrink-0 flex-col border-r border-slate-800 bg-[#0B101B]`}
      >
        <div className="h-14 px-5 flex items-center justify-between border-b border-slate-800">
          <span className="font-display text-base font-bold tracking-tight text-slate-100 whitespace-nowrap">
            AegisMT5
          </span>
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden p-1 text-slate-400 hover:text-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="p-3 space-y-1" aria-label="Main navigation">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveView(item.id);
                  setMobileNavOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-slate-100'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Instrument Watchlist */}
        <div className="px-3 py-3 border-t border-slate-800 flex-1 overflow-y-auto">
          <div className="px-2 pb-2 text-xs font-medium text-slate-400">
            MT5 Market Watch
          </div>
          <div className="space-y-1">
            {ALL_SYMBOLS.map((sym) => {
              const sSpec = SYMBOL_SPECS[sym];
              const sCandles = candlesBySymbol[sym];
              const last = sCandles[sCandles.length - 1];
              const prev = sCandles[sCandles.length - 2];
              const isSelected = sym === symbol;
              const isUp = last && prev ? last.close >= prev.close : true;
              return (
                <button
                  key={sym}
                  type="button"
                  onClick={() => handleSelectSymbol(sym)}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-xs transition-colors ${
                    isSelected
                      ? 'bg-slate-800 text-slate-100'
                      : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                  }`}
                >
                  <div className="text-left">
                    <div className="font-mono font-semibold text-slate-200">{sym}</div>
                    <div className="text-[11px] text-slate-500">{sSpec.category}</div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className={isUp ? 'text-emerald-400' : 'text-rose-400'}>
                      {(last?.close ?? sSpec.basePrice).toFixed(sSpec.digits)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Spr {sSpec.baseSpreadPoints}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Account Tier & Bridge Connection Footer */}
        <div className="p-3 border-t border-slate-800 space-y-2.5">
          <div className="text-xs text-slate-400 px-1">Account Tier</div>
          <div className="grid grid-cols-3 gap-1 p-1 rounded bg-[#090D16] border border-slate-800">
            {(['STANDARD', 'MICRO', 'CENT'] as AccountType[]).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => handleSwitchAccountType(tier)}
                className={`py-1 text-[11px] font-medium rounded transition-colors ${
                  risk.accountType === tier
                    ? 'bg-slate-700 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tier === 'STANDARD' ? 'Std' : tier === 'MICRO' ? 'Micro' : 'Cent'}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between px-1 pt-1 text-xs">
            <span className="flex items-center gap-1.5 text-slate-300">
              {bridgeConnected ? (
                <>
                  <Wifi className="w-3.5 h-3.5 text-emerald-400" /> MT5 Connected
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-slate-400" /> Local Sim Feed
                </>
              )}
            </span>
            <span className="font-mono text-slate-500">{account.currency}</span>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract (Breadcrumb + Primary CTA) */}
        <header className="h-14 px-4 lg:px-6 flex items-center justify-between gap-4 border-b border-slate-800 bg-[#0B101B]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 rounded border border-slate-800 text-slate-300 hover:bg-slate-800"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 hidden sm:inline">AegisMT5</span>
              <span className="text-slate-600 hidden sm:inline">/</span>
              <span className="font-medium text-slate-100 truncate">
                {viewTitleMap[activeView]}
              </span>
              <span className="text-slate-600 hidden md:inline">·</span>
              <span className="text-xs font-mono text-amber-400 hidden md:inline whitespace-nowrap">
                {symbol} ({risk.accountType})
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setActiveView(activeView === 'export' ? 'terminal' : 'export')}
              className="px-4 py-2 text-xs font-semibold rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              {activeView === 'export' ? 'Open Live Terminal' : 'Export MT5 Bot Code'}
            </button>
          </div>
        </header>

        {/* Active View Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {activeView === 'terminal' && (
            <TerminalView
              symbol={symbol}
              timeframe={timeframe}
              onSelectTimeframe={handleSelectTimeframe}
              candles={activeCandles}
              overlays={overlays}
              account={account}
              risk={risk}
              strategies={strategies}
              positions={positions}
              pendingOrders={pendingOrders}
              signals={liveSignals}
              regime={activeRegime}
              regimeLoading={regimeLoading}
              regimeError={regimeError}
              autoRegimeSync={autoRegimeSync}
              onToggleAutoRegimeSync={() => setAutoRegimeSync((v) => !v)}
              onAnalyzeGeminiRegime={handleAnalyzeGeminiRegime}
              onApplyRecommendedStrategies={() => applyRecommendedToStrategies(activeRegime)}
              simRunning={simRunning}
              onToggleSim={() => setSimRunning((v) => !v)}
              onToggleAutoTrading={() =>
                setAccount((prev) => ({
                  ...prev,
                  autoTradingEnabled: !prev.autoTradingEnabled,
                }))
              }
              bridgeConnected={bridgeConnected}
              onExecuteSignal={handleExecuteSignal}
              onPlaceManualOrder={handlePlaceManualOrder}
              onMoveToBreakEven={handleMoveToBreakEven}
              onPartialClose={handlePartialClose}
              onClosePosition={handleClosePosition}
              onMoveAllBreakEven={handleMoveAllBreakEven}
              onCloseAllPositions={handleCloseAllPositions}
              onResetKillSwitch={handleResetKillSwitch}
              onSimulateDrawdownSpike={handleSimulateDrawdownSpike}
            />
          )}

          {activeView === 'strategies' && (
            <StrategiesRiskView
              symbol={symbol}
              equity={account.equity}
              strategies={strategies}
              risk={risk}
              onUpdateStrategies={setStrategies}
              onUpdateRisk={setRisk}
              onSwitchAccountType={handleSwitchAccountType}
              onResetDefaults={() => {
                setStrategies(DEFAULT_STRATEGY_CONFIG);
                setRisk(DEFAULT_RISK_CONFIG);
                handleSwitchAccountType('STANDARD');
              }}
            />
          )}

          {activeView === 'backtester' && (
            <BacktesterView
              defaultSymbol={symbol}
              defaultTimeframe={timeframe}
              strategies={strategies}
              risk={risk}
            />
          )}

          {activeView === 'journal' && (
            <JournalView
              trades={closedTrades}
              initialBalance={account.dailyStartBalance}
              currency={account.currency}
              onClearTrades={() => setClosedTrades([])}
              onRestoreDemoTrades={() => setClosedTrades(createSeedClosedTrades())}
            />
          )}

          {activeView === 'export' && (
            <CodeExportView
              symbol={symbol}
              timeframe={timeframe}
              strategies={strategies}
              risk={risk}
            />
          )}
        </main>
      </div>
    </div>
  );
}
