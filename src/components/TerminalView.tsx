import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Brain,
  CheckCircle2,
  PauseCircle,
  Play,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  AccountState,
  Candle,
  ChartOverlays,
  PendingOrder,
  Position,
  RegimeAnalysis,
  RiskConfig,
  SignalCandidate,
  StrategyConfig,
  SymbolCode,
  Timeframe,
} from '../types/trading';
import {
  calculateNormalizedLotSize,
  checkExecutionGuards,
  evaluateKillSwitch,
  SYMBOL_SPECS,
} from '../engine/risk';
import { STRATEGY_META } from '../engine/strategies';
import { CandlestickChart } from './CandlestickChart';

interface TerminalViewProps {
  symbol: SymbolCode;
  timeframe: Timeframe;
  onSelectTimeframe: (tf: Timeframe) => void;
  candles: Candle[];
  overlays: ChartOverlays;
  account: AccountState;
  risk: RiskConfig;
  strategies: StrategyConfig;
  positions: Position[];
  pendingOrders: PendingOrder[];
  signals: SignalCandidate[];
  regime: RegimeAnalysis;
  regimeLoading: boolean;
  regimeError: string | null;
  autoRegimeSync: boolean;
  onToggleAutoRegimeSync: () => void;
  onAnalyzeGeminiRegime: () => void;
  onApplyRecommendedStrategies: () => void;
  simRunning: boolean;
  onToggleSim: () => void;
  onToggleAutoTrading: () => void;
  bridgeConnected: boolean;
  onExecuteSignal: (signal: SignalCandidate) => void;
  onPlaceManualOrder: (side: 'BUY' | 'SELL') => void;
  onMoveToBreakEven: (ticket: number) => void;
  onPartialClose: (ticket: number) => void;
  onClosePosition: (ticket: number) => void;
  onMoveAllBreakEven: () => void;
  onCloseAllPositions: () => void;
  onResetKillSwitch: () => void;
  onSimulateDrawdownSpike: () => void;
}

export const TerminalView: React.FC<TerminalViewProps> = ({
  symbol,
  timeframe,
  onSelectTimeframe,
  candles,
  overlays,
  account,
  risk,
  strategies,
  positions,
  pendingOrders,
  signals,
  regime,
  regimeLoading,
  regimeError,
  autoRegimeSync,
  onToggleAutoRegimeSync,
  onAnalyzeGeminiRegime,
  onApplyRecommendedStrategies,
  simRunning,
  onToggleSim,
  onToggleAutoTrading,
  bridgeConnected,
  onExecuteSignal,
  onPlaceManualOrder,
  onMoveToBreakEven,
  onPartialClose,
  onClosePosition,
  onMoveAllBreakEven,
  onCloseAllPositions,
  onResetKillSwitch,
  onSimulateDrawdownSpike,
}) => {
  const spec = SYMBOL_SPECS[symbol];
  const lastCandle = candles[candles.length - 1];
  const lastAtr = overlays.atr[overlays.atr.length - 1] ?? spec.atrTypical;
  const currentSpread = spec.baseSpreadPoints;
  const bid = lastCandle?.close ?? spec.basePrice;
  const ask = Number((bid + currentSpread * spec.point).toFixed(spec.digits));

  const slDist = Math.max(spec.point * 25, lastAtr * risk.atrSlMultiplier);
  const previewLots = calculateNormalizedLotSize({
    equity: account.equity,
    riskPercent: risk.riskPercentPerTrade,
    slDistancePrice: slDist,
    symbolSpec: spec,
    accountType: risk.accountType,
    lotMultiplier: risk.lotMultiplier,
    fixedLotSize: risk.fixedLotSize,
  });

  const killEval = evaluateKillSwitch(account, risk);
  const utcHour = new Date().getUTCHours();
  const guardEval = checkExecutionGuards({
    spreadPoints: currentSpread,
    utcHour,
    risk,
  });

  const floatingPnl = positions.reduce((sum, p) => sum + p.profit, 0);
  const currencyLabel = account.currency;
  const timeframes: Timeframe[] = ['M5', 'M15', 'H1', 'H4'];

  return (
    <div className="space-y-4">
      {/* Kill-Switch Alert Banner when active */}
      {account.killSwitchTriggered && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 rounded-lg border border-rose-500/40 bg-rose-950/40 text-rose-100"
        >
          <div className="flex items-center gap-3">
            <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0" />
            <div>
              <div className="text-sm font-semibold">
                Hard Equity Kill-Switch Engaged — Auto-Trading Halted
              </div>
              <div className="text-xs text-rose-200/80">
                {account.killSwitchReason ?? 'Account equity breached configured loss ceiling.'} All managed positions closed and pending orders deleted.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onResetKillSwitch}
            className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-rose-600 hover:bg-rose-500 text-white transition-colors whitespace-nowrap shrink-0"
          >
            Reset Daily Session & Re-Arm
          </button>
        </div>
      )}

      {/* Top Account & Risk Strip (4-column single-elevation grid) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border border-slate-800 bg-[#0E1422] rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-800">
        <div className="p-4">
          <div className="text-xs text-slate-400">Account Equity ({risk.accountType})</div>
          <div className="mt-1 flex items-baseline gap-2.5">
            <span
              data-testid="account-equity-value"
              className="text-xl font-semibold font-mono tabular-nums text-slate-100"
            >
              {account.equity.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {currencyLabel}
            </span>
            <span
              className={`text-xs font-mono tabular-nums ${
                floatingPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {floatingPnl >= 0 ? '+' : ''}
              {floatingPnl.toFixed(2)}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            Balance: {account.balance.toFixed(2)} {currencyLabel}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-400">Daily & Max Drawdown Guard</div>
          <div className="mt-1 flex items-baseline gap-2.5">
            <span className="text-xl font-semibold font-mono tabular-nums text-slate-100">
              {killEval.dailyDrawdownPct.toFixed(2)}%
            </span>
            <span className="text-xs text-slate-400 font-mono tabular-nums">
              / {risk.dailyLossLimitPercent.toFixed(1)}% daily cap
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            Peak DD: {killEval.maxDrawdownPct.toFixed(2)}% (Max {risk.maxDrawdownPercent.toFixed(1)}%)
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-400">Auto Lot Normalizer ({symbol})</div>
          <div className="mt-1 flex items-baseline gap-2.5">
            <span className="text-xl font-semibold font-mono tabular-nums text-amber-400">
              {previewLots.toFixed(2)} lots
            </span>
            <span className="text-xs text-slate-400 font-mono tabular-nums">
              {risk.fixedLotSize > 0
                ? 'Fixed override'
                : `@ ${risk.riskPercentPerTrade.toFixed(1)}% x ${risk.lotMultiplier.toFixed(1)}`}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            Max {risk.maxConcurrentTrades} trades · LossCut {risk.autoCloseOnLoss ? `${risk.maxLossPerTradePct}%` : 'OFF'}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-400">Terminal Feed & Execution Guard</div>
          <div className="mt-1 flex items-center gap-2">
            <span className="text-base font-semibold text-slate-100">
              {bridgeConnected ? 'MT5 Bridge Live' : simRunning ? 'Live Simulator' : 'Feed Paused'}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              · {currentSpread} pts
            </span>
          </div>
          <div className="mt-1 flex items-center gap-2 text-xs">
            {guardEval.allowed ? (
              <span className="text-emerald-400 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Guards Clear (Magic {risk.magicNumber})
              </span>
            ) : (
              <span className="text-amber-400 flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" /> {guardEval.blockReason}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left 8 cols: Chart + Execution Ticket + Active Positions */}
        <div className="lg:col-span-8 space-y-4">
          {/* Chart Action Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border border-slate-800 bg-[#0E1422] rounded-lg">
            <div className="flex items-center gap-2">
              {timeframes.map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => onSelectTimeframe(tf)}
                  className={`px-2.5 py-1 text-xs font-mono font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    timeframe === tf
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800'
                  }`}
                >
                  {tf}
                </button>
              ))}
              <span className="text-slate-600 px-1">|</span>
              <span className="text-xs text-slate-400 font-mono tabular-nums">
                Bid {bid.toFixed(spec.digits)} / Ask {ask.toFixed(spec.digits)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onToggleAutoTrading}
                disabled={account.killSwitchTriggered}
                aria-pressed={account.autoTradingEnabled}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border transition-colors whitespace-nowrap shrink-0 ${
                  account.autoTradingEnabled && !account.killSwitchTriggered
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                    : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                } disabled:opacity-40`}
              >
                {account.autoTradingEnabled && !account.killSwitchTriggered
                  ? 'Auto-Trade: ON'
                  : 'Auto-Trade: OFF'}
              </button>
              <button
                type="button"
                onClick={onToggleSim}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                {simRunning ? (
                  <>
                    <PauseCircle className="w-3.5 h-3.5 text-amber-400" /> Pause Feed
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 text-emerald-400" /> Resume Feed
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => onPlaceManualOrder('BUY')}
                disabled={account.killSwitchTriggered}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowUpRight className="w-3.5 h-3.5" /> Buy {previewLots.toFixed(2)}
              </button>
              <button
                type="button"
                onClick={() => onPlaceManualOrder('SELL')}
                disabled={account.killSwitchTriggered}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowDownRight className="w-3.5 h-3.5" /> Sell {previewLots.toFixed(2)}
              </button>
            </div>
          </div>

          {/* Interactive Candlestick Chart */}
          <CandlestickChart
            symbol={symbol}
            timeframe={timeframe}
            candles={candles}
            overlays={overlays}
            positions={positions}
          />

          {/* Active Position Manager */}
          <div className="border border-slate-800 bg-[#0E1422] rounded-lg overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-100">
                  Active Positions ({positions.length})
                </h2>
                {pendingOrders.length > 0 && (
                  <span className="text-xs text-slate-400 font-mono">
                    · {pendingOrders.length} Pending Stop Orders
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onMoveAllBreakEven}
                  disabled={positions.length === 0}
                  className="px-3 py-1.5 text-xs font-medium rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-slate-200 transition-colors whitespace-nowrap shrink-0"
                >
                  Move All to Break-Even
                </button>
                <button
                  type="button"
                  onClick={onCloseAllPositions}
                  disabled={positions.length === 0 && pendingOrders.length === 0}
                  className="px-3 py-1.5 text-xs font-medium rounded bg-rose-600/90 hover:bg-rose-500 disabled:opacity-40 text-white transition-colors whitespace-nowrap shrink-0"
                >
                  Close All Positions
                </button>
              </div>
            </div>

            {positions.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-slate-400">
                No active MT5 positions open. Execute a live signal candidate or place a normalized Buy/Sell order above.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800/80 text-xs text-slate-400 font-medium">
                      <th className="py-2.5 px-4">Ticket / Strategy</th>
                      <th className="py-2.5 px-3">Symbol</th>
                      <th className="py-2.5 px-3">Side</th>
                      <th className="py-2.5 px-3 text-right">Lots</th>
                      <th className="py-2.5 px-3 text-right">Entry</th>
                      <th className="py-2.5 px-3 text-right">SL / TP</th>
                      <th className="py-2.5 px-3 text-right">R:R</th>
                      <th className="py-2.5 px-3 text-right">P&L</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 text-xs font-mono tabular-nums">
                    {positions.map((pos) => {
                      const pSpec = SYMBOL_SPECS[pos.symbol];
                      return (
                        <tr key={pos.ticket} className="hover:bg-slate-900/50 transition-colors">
                          <td className="py-2.5 px-4">
                            <div className="text-slate-200 font-medium">#{pos.ticket}</div>
                            <div className="text-[11px] font-sans text-slate-400">
                              {STRATEGY_META[pos.strategyId].shortName}
                              {pos.breakEvenApplied ? ' · BE' : ''}
                              {pos.partialClosed ? ' · 50% Closed' : ''}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-slate-200">{pos.symbol}</td>
                          <td className="py-2.5 px-3">
                            <span
                              className={
                                pos.side === 'BUY'
                                  ? 'text-emerald-400 font-semibold'
                                  : 'text-rose-400 font-semibold'
                              }
                            >
                              {pos.side}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-200">
                            {pos.volume.toFixed(2)}
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-300">
                            {pos.openPrice.toFixed(pSpec.digits)}
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-400">
                            <div>{pos.sl.toFixed(pSpec.digits)}</div>
                            <div>{pos.tp.toFixed(pSpec.digits)}</div>
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-300">
                            {pos.rrCurrent >= 0 ? '+' : ''}
                            {pos.rrCurrent.toFixed(2)}R
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-semibold ${
                              pos.profit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {pos.profit >= 0 ? '+' : ''}
                            {pos.profit.toFixed(2)}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5 font-sans">
                              <button
                                type="button"
                                onClick={() => onMoveToBreakEven(pos.ticket)}
                                aria-label={`Move position ${pos.ticket} to break-even`}
                                className="px-2 py-1 text-[11px] rounded border border-slate-700 hover:bg-slate-800 text-slate-200 transition-colors"
                              >
                                BE
                              </button>
                              <button
                                type="button"
                                onClick={() => onPartialClose(pos.ticket)}
                                aria-label={`Partial close position ${pos.ticket}`}
                                className="px-2 py-1 text-[11px] rounded border border-slate-700 hover:bg-slate-800 text-slate-200 transition-colors"
                              >
                                50%
                              </button>
                              <button
                                type="button"
                                onClick={() => onClosePosition(pos.ticket)}
                                aria-label={`Close position ${pos.ticket}`}
                                className="px-2 py-1 text-[11px] rounded bg-rose-600/80 hover:bg-rose-500 text-white transition-colors"
                              >
                                Close
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Right 4 cols: Gemini AI Market Regime Analyzer & Strategy Signal Scanner */}
        <div className="lg:col-span-4 space-y-4">
          {/* AI Market Regime Analyzer */}
          <div className="border border-slate-800 bg-[#0E1422] rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Brain className="w-4 h-4 text-amber-400" />
                <h2 className="text-sm font-semibold text-slate-100">
                  AI Market Regime Filter
                </h2>
              </div>
              <span className="text-xs text-slate-400 font-mono">
                {regime.source} · {regime.confidence}%
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 py-2 border-y border-slate-800/80">
              <div>
                <div className="text-xs text-slate-400">Classified Regime</div>
                <div
                  data-testid="market-regime-label"
                  className={`text-base font-semibold ${
                    regime.regime === 'Strong Trend'
                      ? 'text-emerald-400'
                      : regime.regime === 'Ranging'
                        ? 'text-sky-400'
                        : 'text-rose-400'
                  }`}
                >
                  {regime.regime}
                </div>
              </div>
              <div className="text-right font-mono tabular-nums text-xs text-slate-300">
                <div>ADX {regime.metrics.adx}</div>
                <div>ATR {regime.metrics.atrRatio}x · {regime.metrics.trendBias}</div>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-slate-300">{regime.summary}</p>

            {regimeError && (
              <div className="p-2.5 rounded border border-amber-500/40 bg-amber-950/30 text-xs text-amber-200 flex items-start gap-2">
                <XCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>{regimeError}</span>
              </div>
            )}

            <div className="text-xs text-slate-400">
              Optimal Modules:{' '}
              <span className="text-slate-200">
                {regime.recommendedStrategies.length > 0
                  ? regime.recommendedStrategies
                      .map((id) => STRATEGY_META[id].shortName)
                      .join(' · ')
                  : 'Paused (Erratic Chop)'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoRegimeSync}
                  onChange={onToggleAutoRegimeSync}
                  className="rounded border-slate-700 bg-slate-900 text-amber-500 focus:ring-amber-500"
                />
                Auto-toggle strategies
              </label>
              <button
                type="button"
                onClick={onApplyRecommendedStrategies}
                className="text-xs text-amber-400 hover:text-amber-300 font-medium"
              >
                Apply Now
              </button>
            </div>

            <button
              type="button"
              onClick={onAnalyzeGeminiRegime}
              disabled={regimeLoading}
              className="w-full py-2 px-4 text-xs font-semibold rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 transition-colors"
            >
              {regimeLoading ? 'Analyzing Structure with Gemini...' : 'Analyze Regime with Gemini AI'}
            </button>
          </div>

          {/* Strategy Signal Scanner */}
          <div className="border border-slate-800 bg-[#0E1422] rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm font-semibold text-slate-100">
                  Live Strategy Signal Scanner
                </h2>
              </div>
              <span className="text-xs text-slate-400 font-mono">
                {Object.values(strategies).filter((s) => s.enabled).length}/4 Active
              </span>
            </div>

            {signals.length === 0 ? (
              <div className="py-5 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-md">
                No fresh setups triggered on current bar. Scanner monitors EMA Ribbon, SMC FVG, BB+RSI, and Breakout every bar.
              </div>
            ) : (
              <div className="space-y-2.5">
                {signals.map((sig) => (
                  <div
                    key={sig.id}
                    className="p-3 rounded-md border border-slate-800 bg-[#0B101B] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-100">
                        {sig.strategyName}
                      </span>
                      <span
                        className={`text-xs font-mono font-semibold ${
                          sig.side.startsWith('BUY') ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {sig.side} · {sig.lotSize.toFixed(2)} lots
                      </span>
                    </div>
                    <div className="text-xs text-slate-400">{sig.reason}</div>
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-400">
                      <span>SL {sig.sl.toFixed(spec.digits)}</span>
                      <span>TP {sig.tp.toFixed(spec.digits)}</span>
                      <span>Conf {sig.confidence}%</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onExecuteSignal(sig)}
                      disabled={account.killSwitchTriggered}
                      className="w-full py-1.5 px-3 text-xs font-medium rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-100 transition-colors"
                    >
                      Execute {sig.side} Signal
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Capital Protection Guard Summary */}
          <div className="border border-slate-800 bg-[#0E1422] rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-sky-400" />
                <h2 className="text-sm font-semibold text-slate-100">
                  Capital Protection Guards
                </h2>
              </div>
              <span className="text-xs font-mono text-slate-400">Magic {risk.magicNumber}</span>
            </div>

            <div className="space-y-1.5 text-xs font-mono tabular-nums">
              <div className="flex justify-between text-slate-300">
                <span className="font-sans text-slate-400">Break-Even Trigger</span>
                <span>{risk.enableBreakEven ? `${risk.breakEvenRr}:1 RR + Spread` : 'Disabled'}</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span className="font-sans text-slate-400">Partial Take-Profit</span>
                <span>
                  {risk.enablePartialClose
                    ? `${risk.partialClosePct}% @ ${risk.partialCloseRr}:1 RR`
                    : 'Disabled'}
                </span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span className="font-sans text-slate-400">ATR Trailing Stop</span>
                <span>
                  {risk.enableAtrTrailing ? `${risk.atrTrailingMult}x ATR(${risk.atrPeriod})` : 'Disabled'}
                </span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span className="font-sans text-slate-400">Session / News Filter</span>
                <span>
                  {risk.sessionFilterEnabled
                    ? `${risk.tradingStartHourUtc}:00-${risk.tradingEndHourUtc}:00 UTC`
                    : '24/5 Open'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onSimulateDrawdownSpike}
              className="w-full py-1.5 px-3 text-xs font-medium rounded border border-rose-500/30 bg-rose-950/20 hover:bg-rose-950/40 text-rose-300 transition-colors"
            >
              Test Kill-Switch Stress Event
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
