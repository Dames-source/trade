import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import type {
  RiskConfig,
  StrategyConfig,
  SymbolCode,
  Timeframe,
} from '../types/trading';
import { runStrategyBacktest } from '../engine/backtester';
import { SYMBOL_SPECS } from '../engine/risk';
import { STRATEGY_META } from '../engine/strategies';

interface BacktesterViewProps {
  defaultSymbol: SymbolCode;
  defaultTimeframe: Timeframe;
  strategies: StrategyConfig;
  risk: RiskConfig;
}

export const BacktesterView: React.FC<BacktesterViewProps> = ({
  defaultSymbol,
  defaultTimeframe,
  strategies,
  risk,
}) => {
  const [symbol, setSymbol] = useState<SymbolCode>(defaultSymbol);
  const [timeframe, setTimeframe] = useState<Timeframe>(defaultTimeframe);
  const [initialBalance, setInitialBalance] = useState<number>(10000);
  const [barsCount, setBarsCount] = useState<number>(260);
  const [runVersion, setRunVersion] = useState<number>(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const result = useMemo(
    () =>
      runStrategyBacktest({
        symbol,
        timeframe,
        initialBalance,
        barsCount,
        strategies,
        risk,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [symbol, timeframe, initialBalance, barsCount, strategies, risk, runVersion]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || result.equityCurve.length === 0) return;

    const draw = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(320, Math.floor(rect.width));
      const height = Math.max(220, Math.floor(rect.height));
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = '#0B101B';
      ctx.fillRect(0, 0, width, height);

      const padLeft = 16;
      const padRight = 68;
      const padTop = 18;
      const padBottom = 24;
      const plotW = Math.max(100, width - padLeft - padRight);
      const plotH = Math.max(80, height - padTop - padBottom);

      const equities = result.equityCurve.map((p) => p.equity);
      let minE = Math.min(...equities, result.initialBalance);
      let maxE = Math.max(...equities, result.initialBalance);
      const range = Math.max(10, maxE - minE);
      minE -= range * 0.1;
      maxE += range * 0.1;

      const toX = (idx: number) =>
        padLeft + (idx / Math.max(1, result.equityCurve.length - 1)) * plotW;
      const toY = (val: number) =>
        padTop + plotH - ((val - minE) / (maxE - minE)) * plotH;

      // Grid lines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.fillStyle = '#64748B';
      ctx.font = '11px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';

      for (let i = 0; i <= 4; i++) {
        const val = minE + ((maxE - minE) * i) / 4;
        const y = Math.round(toY(val)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(padLeft + plotW, y);
        ctx.stroke();
        ctx.fillText(val.toFixed(0), padLeft + plotW + 8, y + 3.5);
      }

      // Baseline initial balance
      const baseY = toY(result.initialBalance);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.beginPath();
      ctx.moveTo(padLeft, baseY);
      ctx.lineTo(padLeft + plotW, baseY);
      ctx.stroke();
      ctx.restore();

      // Equity Curve Line & Area
      const isProfit = result.finalBalance >= result.initialBalance;
      const strokeColor = isProfit ? '#10B981' : '#F43F5E';

      ctx.beginPath();
      result.equityCurve.forEach((pt, idx) => {
        const x = toX(idx);
        const y = toY(pt.equity);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.lineTo(toX(result.equityCurve.length - 1), padTop + plotH);
      ctx.lineTo(toX(0), padTop + plotH);
      ctx.closePath();
      ctx.fillStyle = isProfit ? 'rgba(16, 185, 129, 0.12)' : 'rgba(244, 63, 94, 0.12)';
      ctx.fill();

      ctx.restore();
    };

    draw();
    const observer = new ResizeObserver(() => draw());
    observer.observe(container);
    return () => observer.disconnect();
  }, [result]);

  const currency = risk.accountType === 'CENT' ? 'USC' : 'USD';

  return (
    <div className="space-y-5">
      {/* Controls Bar */}
      <div className="flex flex-wrap items-end justify-between gap-4 border border-slate-800 bg-[#0E1422] rounded-lg p-4">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label htmlFor="bt-symbol" className="block text-xs text-slate-400 mb-1">
              Instrument
            </label>
            <select
              id="bt-symbol"
              value={symbol}
              onChange={(e) => setSymbol(e.target.value as SymbolCode)}
              className="px-3 py-1.5 text-xs font-mono rounded border border-slate-700 bg-[#090D16] text-slate-100"
            >
              {(Object.keys(SYMBOL_SPECS) as SymbolCode[]).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="bt-tf" className="block text-xs text-slate-400 mb-1">
              Timeframe
            </label>
            <select
              id="bt-tf"
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value as Timeframe)}
              className="px-3 py-1.5 text-xs font-mono rounded border border-slate-700 bg-[#090D16] text-slate-100"
            >
              {(['M5', 'M15', 'H1', 'H4'] as Timeframe[]).map((tf) => (
                <option key={tf} value={tf}>
                  {tf}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="bt-balance" className="block text-xs text-slate-400 mb-1">
              Initial Deposit ({currency})
            </label>
            <input
              id="bt-balance"
              type="number"
              min={100}
              step={500}
              value={initialBalance}
              onChange={(e) => setInitialBalance(Math.max(100, Number(e.target.value) || 10000))}
              className="w-32 px-3 py-1.5 text-xs font-mono tabular-nums rounded border border-slate-700 bg-[#090D16] text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="bt-bars" className="block text-xs text-slate-400 mb-1">
              Lookback Bars
            </label>
            <select
              id="bt-bars"
              value={barsCount}
              onChange={(e) => setBarsCount(Number(e.target.value))}
              className="px-3 py-1.5 text-xs font-mono rounded border border-slate-700 bg-[#090D16] text-slate-100"
            >
              <option value={180}>180 Bars</option>
              <option value={260}>260 Bars</option>
              <option value={360}>360 Bars</option>
            </select>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setRunVersion((v) => v + 1)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors whitespace-nowrap shrink-0"
        >
          <Play className="w-3.5 h-3.5" /> Run Backtest
        </button>
      </div>

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 border border-slate-800 bg-[#0E1422] rounded-lg divide-y md:divide-y-0 md:divide-x divide-slate-800">
        <div className="p-4">
          <div className="text-xs text-slate-400">Final Balance</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-100">
            {result.finalBalance.toFixed(2)} {currency}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-400">Net Profit</div>
          <div
            className={`mt-1 text-lg font-semibold font-mono tabular-nums ${
              result.metrics.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {result.metrics.netProfit >= 0 ? '+' : ''}
            {result.metrics.netProfit.toFixed(2)}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-400">Win Rate</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-100">
            {result.metrics.winRate.toFixed(1)}%
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-400">Profit Factor</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-100">
            {result.metrics.profitFactor.toFixed(2)}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-400">Sharpe Ratio</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-100">
            {result.metrics.sharpeRatio.toFixed(2)}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-400">Max Drawdown</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-rose-400">
            {result.metrics.maxDrawdownPct.toFixed(2)}%
          </div>
        </div>
      </div>

      {/* Equity Curve + Strategy Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 border border-slate-800 bg-[#0B101B] rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-800 bg-[#0E1422] flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-100">
              Equity Curve Simulation ({symbol} · {timeframe} · {risk.accountType})
            </span>
            <span className="font-mono text-slate-400">
              {result.trades.length} Executed Trades · {result.killSwitchHit ? 'Kill-Switch Hit' : 'No DD Breach'}
            </span>
          </div>
          <div ref={containerRef} className="w-full h-[260px]">
            <canvas
              ref={canvasRef}
              data-testid="backtest-equity-canvas"
              className="w-full h-full block"
            />
          </div>
        </div>

        <div className="lg:col-span-4 border border-slate-800 bg-[#0E1422] rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-800 text-xs font-semibold text-slate-100">
            Strategy Attribution
          </div>
          <div className="divide-y divide-slate-800/70">
            {result.strategyBreakdown.map((sb) => (
              <div key={sb.strategyId} className="px-4 py-3 flex items-center justify-between text-xs">
                <div>
                  <div className="font-medium text-slate-200">{sb.label}</div>
                  <div className="text-slate-400 font-mono tabular-nums">
                    {sb.trades} trades · WR {sb.winRate.toFixed(0)}% · PF {sb.profitFactor.toFixed(2)}
                  </div>
                </div>
                <div
                  className={`font-mono tabular-nums font-semibold ${
                    sb.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {sb.netProfit >= 0 ? '+' : ''}
                  {sb.netProfit.toFixed(2)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Simulated Trades Table */}
      <div className="border border-slate-800 bg-[#0E1422] rounded-lg overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-800 text-xs font-semibold text-slate-100">
          Backtest Execution Log ({result.trades.length} Trades)
        </div>
        {result.trades.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">
            No trades matched the enabled strategy filters over this window. Enable additional strategies or increase lookback bars.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-xs text-slate-400">
                  <th className="py-2 px-4">Ticket</th>
                  <th className="py-2 px-3">Strategy</th>
                  <th className="py-2 px-3">Side</th>
                  <th className="py-2 px-3 text-right">Lots</th>
                  <th className="py-2 px-3 text-right">Entry</th>
                  <th className="py-2 px-3 text-right">Close</th>
                  <th className="py-2 px-3 text-right">R:R</th>
                  <th className="py-2 px-3">Reason</th>
                  <th className="py-2 px-4 text-right">P&L</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs font-mono tabular-nums">
                {result.trades.slice(0, 40).map((t, i) => (
                  <tr key={`${t.ticket}-${i}`} className="hover:bg-slate-900/50">
                    <td className="py-2 px-4 text-slate-300">#{t.ticket}</td>
                    <td className="py-2 px-3 font-sans text-slate-200">
                      {STRATEGY_META[t.strategyId].shortName}
                    </td>
                    <td className="py-2 px-3">
                      <span className={t.side === 'BUY' ? 'text-emerald-400' : 'text-rose-400'}>
                        {t.side}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right text-slate-300">{t.volume.toFixed(2)}</td>
                    <td className="py-2 px-3 text-right text-slate-300">
                      {t.openPrice.toFixed(SYMBOL_SPECS[t.symbol].digits)}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-300">
                      {t.closePrice.toFixed(SYMBOL_SPECS[t.symbol].digits)}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-300">
                      {t.rrAchieved >= 0 ? '+' : ''}
                      {t.rrAchieved.toFixed(2)}R
                    </td>
                    <td className="py-2 px-3 text-slate-400">{t.closeReason}</td>
                    <td
                      className={`py-2 px-4 text-right font-semibold ${
                        t.profit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {t.profit >= 0 ? '+' : ''}
                      {t.profit.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
