import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import type { ClosedTrade, StrategyId } from '../types/trading';
import { computeJournalMetrics, SYMBOL_SPECS } from '../engine/risk';
import { STRATEGY_META } from '../engine/strategies';

interface JournalViewProps {
  trades: ClosedTrade[];
  initialBalance: number;
  currency: 'USD' | 'USC';
  onClearTrades: () => void;
  onRestoreDemoTrades: () => void;
}

export const JournalView: React.FC<JournalViewProps> = ({
  trades,
  initialBalance,
  currency,
  onClearTrades,
  onRestoreDemoTrades,
}) => {
  const [strategyFilter, setStrategyFilter] = useState<'ALL' | StrategyId>('ALL');
  const [sideFilter, setSideFilter] = useState<'ALL' | 'BUY' | 'SELL'>('ALL');

  const filteredTrades = useMemo(() => {
    return trades.filter((t) => {
      if (strategyFilter !== 'ALL' && t.strategyId !== strategyFilter) return false;
      if (sideFilter !== 'ALL' && t.side !== sideFilter) return false;
      return true;
    });
  }, [trades, strategyFilter, sideFilter]);

  const metrics = useMemo(
    () => computeJournalMetrics(filteredTrades, initialBalance),
    [filteredTrades, initialBalance]
  );

  const handleExportCsv = () => {
    const header = [
      'Ticket',
      'Symbol',
      'Side',
      'Lots',
      'OpenPrice',
      'ClosePrice',
      'Pips',
      'RR',
      'Strategy',
      'Reason',
      'Profit',
    ].join(',');
    const rows = filteredTrades.map((t) =>
      [
        t.ticket,
        t.symbol,
        t.side,
        t.volume,
        t.openPrice,
        t.closePrice,
        t.pips,
        t.rrAchieved,
        t.strategyId,
        t.closeReason,
        t.profit,
      ].join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aegismt5_trade_journal_${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">
            Trade Journal & Performance Analytics
          </h1>
          <p className="text-sm text-slate-400">
            Auditable execution ledger tracking Win Rate, Profit Factor, Sharpe Ratio, Expectancy, and Drawdown across strategies.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredTrades.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-slate-200 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            type="button"
            onClick={trades.length > 0 ? onClearTrades : onRestoreDemoTrades}
            className="px-3 py-2 text-xs font-medium rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 transition-colors whitespace-nowrap shrink-0"
          >
            {trades.length > 0 ? 'Clear Journal' : 'Load Sample Trades'}
          </button>
        </div>
      </div>

      {/* Analytics KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 border border-slate-800 bg-[#0E1422] rounded-lg divide-y md:divide-y-0 md:divide-x divide-slate-800">
        <div className="p-4">
          <div className="text-xs text-slate-400">Win Rate</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-100">
            {metrics.winRate.toFixed(1)}%
          </div>
          <div className="text-xs text-slate-400 font-mono tabular-nums">
            {metrics.winningTrades}W / {metrics.losingTrades}L
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-400">Profit Factor</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-100">
            {metrics.profitFactor.toFixed(2)}
          </div>
          <div className="text-xs text-slate-400 font-mono tabular-nums">
            Gross +{metrics.grossProfit.toFixed(0)} / -{metrics.grossLoss.toFixed(0)}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-400">Sharpe Ratio</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-100">
            {metrics.sharpeRatio.toFixed(2)}
          </div>
          <div className="text-xs text-slate-400">Risk-adjusted</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-400">Max Drawdown</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-rose-400">
            {metrics.maxDrawdownPct.toFixed(2)}%
          </div>
          <div className="text-xs text-slate-400">Peak-to-trough</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-400">Expectancy</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-100">
            {metrics.expectancy >= 0 ? '+' : ''}
            {metrics.expectancy.toFixed(2)} {currency}
          </div>
          <div className="text-xs text-slate-400">Per closed trade</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-400">Net Profit</div>
          <div
            className={`mt-1 text-lg font-semibold font-mono tabular-nums ${
              metrics.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {metrics.netProfit >= 0 ? '+' : ''}
            {metrics.netProfit.toFixed(2)} {currency}
          </div>
          <div className="text-xs text-slate-400 font-mono tabular-nums">
            {metrics.totalTrades} closed trades
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-slate-800 bg-[#0E1422] rounded-lg px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400 mr-1">Strategy:</span>
          {(['ALL', 'ema_adx', 'smc_fvg', 'bb_rsi', 'session_breakout'] as const).map((sid) => (
            <button
              key={sid}
              type="button"
              onClick={() => setStrategyFilter(sid)}
              className={`px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap shrink-0 ${
                strategyFilter === sid
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800'
              }`}
            >
              {sid === 'ALL' ? 'All Strategies' : STRATEGY_META[sid].shortName}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {(['ALL', 'BUY', 'SELL'] as const).map((side) => (
            <button
              key={side}
              type="button"
              onClick={() => setSideFilter(side)}
              className={`px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap shrink-0 ${
                sideFilter === side
                  ? 'bg-slate-700 text-slate-100 font-medium'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {side}
            </button>
          ))}
        </div>
      </div>

      {/* Closed Trades Table */}
      <div className="border border-slate-800 bg-[#0E1422] rounded-lg overflow-hidden">
        {filteredTrades.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <div className="text-sm text-slate-300">No closed trades match the current filters.</div>
            <button
              type="button"
              onClick={onRestoreDemoTrades}
              className="px-4 py-2 text-xs font-medium rounded bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors"
            >
              Restore Sample Trade History
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-xs text-slate-400">
                  <th className="py-2.5 px-4">Ticket</th>
                  <th className="py-2.5 px-3">Symbol</th>
                  <th className="py-2.5 px-3">Strategy</th>
                  <th className="py-2.5 px-3">Side</th>
                  <th className="py-2.5 px-3 text-right">Lots</th>
                  <th className="py-2.5 px-3 text-right">Open</th>
                  <th className="py-2.5 px-3 text-right">Close</th>
                  <th className="py-2.5 px-3 text-right">Pips</th>
                  <th className="py-2.5 px-3 text-right">R:R</th>
                  <th className="py-2.5 px-3">Exit</th>
                  <th className="py-2.5 px-4 text-right">Net P&L</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs font-mono tabular-nums">
                {filteredTrades.map((t, idx) => {
                  const digits = SYMBOL_SPECS[t.symbol].digits;
                  return (
                    <tr key={`${t.ticket}-${idx}`} className="hover:bg-slate-900/50">
                      <td className="py-2.5 px-4 text-slate-300">#{t.ticket}</td>
                      <td className="py-2.5 px-3 text-slate-100 font-medium">{t.symbol}</td>
                      <td className="py-2.5 px-3 font-sans text-slate-300">
                        {STRATEGY_META[t.strategyId].shortName}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={t.side === 'BUY' ? 'text-emerald-400' : 'text-rose-400'}>
                          {t.side}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-200">
                        {t.volume.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-300">
                        {t.openPrice.toFixed(digits)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-300">
                        {t.closePrice.toFixed(digits)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-300">
                        {t.pips >= 0 ? '+' : ''}
                        {t.pips.toFixed(1)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-300">
                        {t.rrAchieved >= 0 ? '+' : ''}
                        {t.rrAchieved.toFixed(2)}R
                      </td>
                      <td className="py-2.5 px-3 text-slate-400">{t.closeReason}</td>
                      <td
                        className={`py-2.5 px-4 text-right font-semibold ${
                          t.profit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {t.profit >= 0 ? '+' : ''}
                        {t.profit.toFixed(2)} {currency}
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
  );
};
