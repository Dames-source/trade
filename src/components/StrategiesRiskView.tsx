import React from 'react';
import type { AccountType, RiskConfig, StrategyConfig, SymbolCode } from '../types/trading';
import { calculateNormalizedLotSize, SYMBOL_SPECS } from '../engine/risk';
import { STRATEGY_META } from '../engine/strategies';

interface StrategiesRiskViewProps {
  symbol: SymbolCode;
  equity: number;
  strategies: StrategyConfig;
  risk: RiskConfig;
  onUpdateStrategies: (next: StrategyConfig) => void;
  onUpdateRisk: (next: RiskConfig) => void;
  onSwitchAccountType: (type: AccountType) => void;
  onResetDefaults: () => void;
}

export const StrategiesRiskView: React.FC<StrategiesRiskViewProps> = ({
  symbol,
  equity,
  strategies,
  risk,
  onUpdateStrategies,
  onUpdateRisk,
  onSwitchAccountType,
  onResetDefaults,
}) => {
  const spec = SYMBOL_SPECS[symbol];
  const sampleSl = spec.atrTypical * risk.atrSlMultiplier;
  const previewLots = calculateNormalizedLotSize({
    equity,
    riskPercent: risk.riskPercentPerTrade,
    slDistancePrice: sampleSl,
    symbolSpec: spec,
    accountType: risk.accountType,
    lotMultiplier: risk.lotMultiplier,
    fixedLotSize: risk.fixedLotSize,
  });

  const inputClass =
    'w-full px-3 py-1.5 text-xs font-mono tabular-nums rounded border border-slate-700 bg-[#090D16] text-slate-100 focus:outline-none focus:border-amber-500';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-xl font-semibold text-slate-100">
            Multi-Strategy Engine & MT5 Risk Configuration
          </h1>
          <p className="text-sm text-slate-400">
            Tune strategy parameters and institutional capital protection rules. Changes sync immediately to the live scanner, backtester, and exported MQL5/Python code.
          </p>
        </div>
        <button
          type="button"
          onClick={onResetDefaults}
          className="px-3.5 py-2 text-xs font-medium rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 transition-colors whitespace-nowrap shrink-0"
        >
          Reset Institutional Defaults
        </button>
      </div>

      {/* 4 Strategy Modules */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 1. EMA Ribbon + ADX */}
        <div className="border border-slate-800 bg-[#0E1422] rounded-lg p-5 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                01. {STRATEGY_META.ema_adx.name}
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                {STRATEGY_META.ema_adx.description}
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-200 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={strategies.ema_adx.enabled}
                onChange={(e) =>
                  onUpdateStrategies({
                    ...strategies,
                    ema_adx: { ...strategies.ema_adx, enabled: e.target.checked },
                  })
                }
                className="rounded border-slate-700 bg-slate-900 text-amber-500"
              />
              Enabled
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="ema-fast" className="block text-xs text-slate-400 mb-1">
                Fast EMA
              </label>
              <input
                id="ema-fast"
                type="number"
                min={3}
                max={30}
                value={strategies.ema_adx.fastEma}
                onChange={(e) =>
                  onUpdateStrategies({
                    ...strategies,
                    ema_adx: { ...strategies.ema_adx, fastEma: Number(e.target.value) || 9 },
                  })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="ema-mid" className="block text-xs text-slate-400 mb-1">
                Mid EMA
              </label>
              <input
                id="ema-mid"
                type="number"
                min={10}
                max={50}
                value={strategies.ema_adx.midEma}
                onChange={(e) =>
                  onUpdateStrategies({
                    ...strategies,
                    ema_adx: { ...strategies.ema_adx, midEma: Number(e.target.value) || 21 },
                  })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="ema-slow" className="block text-xs text-slate-400 mb-1">
                Slow EMA
              </label>
              <input
                id="ema-slow"
                type="number"
                min={30}
                max={200}
                value={strategies.ema_adx.slowEma}
                onChange={(e) =>
                  onUpdateStrategies({
                    ...strategies,
                    ema_adx: { ...strategies.ema_adx, slowEma: Number(e.target.value) || 55 },
                  })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="adx-thresh" className="block text-xs text-slate-400 mb-1">
                Min ADX(14)
              </label>
              <input
                id="adx-thresh"
                type="number"
                min={10}
                max={50}
                value={strategies.ema_adx.adxThreshold}
                onChange={(e) =>
                  onUpdateStrategies({
                    ...strategies,
                    ema_adx: { ...strategies.ema_adx, adxThreshold: Number(e.target.value) || 25 },
                  })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="ema-rr" className="block text-xs text-slate-400 mb-1">
                Target R:R
              </label>
              <input
                id="ema-rr"
                type="number"
                step="0.1"
                min={1}
                max={6}
                value={strategies.ema_adx.rrRatio}
                onChange={(e) =>
                  onUpdateStrategies({
                    ...strategies,
                    ema_adx: { ...strategies.ema_adx, rrRatio: Number(e.target.value) || 2.2 },
                  })
                }
                className={inputClass}
              />
            </div>
            <div className="flex items-end pb-1.5">
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={strategies.ema_adx.requireHtfAlignment}
                  onChange={(e) =>
                    onUpdateStrategies({
                      ...strategies,
                      ema_adx: { ...strategies.ema_adx, requireHtfAlignment: e.target.checked },
                    })
                  }
                  className="rounded border-slate-700 bg-slate-900 text-amber-500"
                />
                H1/H4 Filter
              </label>
            </div>
          </div>
        </div>

        {/* 2. SMC / ICT Liquidity Sweep & FVG */}
        <div className="border border-slate-800 bg-[#0E1422] rounded-lg p-5 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                02. {STRATEGY_META.smc_fvg.name}
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                {STRATEGY_META.smc_fvg.description}
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-200 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={strategies.smc_fvg.enabled}
                onChange={(e) =>
                  onUpdateStrategies({
                    ...strategies,
                    smc_fvg: { ...strategies.smc_fvg, enabled: e.target.checked },
                  })
                }
                className="rounded border-slate-700 bg-slate-900 text-amber-500"
              />
              Enabled
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="smc-asian-start" className="block text-xs text-slate-400 mb-1">
                Asian Start (UTC)
              </label>
              <input
                id="smc-asian-start"
                type="number"
                min={0}
                max={23}
                value={strategies.smc_fvg.asianStartHour}
                onChange={(e) =>
                  onUpdateStrategies({
                    ...strategies,
                    smc_fvg: { ...strategies.smc_fvg, asianStartHour: Number(e.target.value) || 0 },
                  })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="smc-asian-end" className="block text-xs text-slate-400 mb-1">
                Asian End (UTC)
              </label>
              <input
                id="smc-asian-end"
                type="number"
                min={1}
                max={23}
                value={strategies.smc_fvg.asianEndHour}
                onChange={(e) =>
                  onUpdateStrategies({
                    ...strategies,
                    smc_fvg: { ...strategies.smc_fvg, asianEndHour: Number(e.target.value) || 6 },
                  })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="smc-fvg-atr" className="block text-xs text-slate-400 mb-1">
                Min FVG (x ATR)
              </label>
              <input
                id="smc-fvg-atr"
                type="number"
                step="0.05"
                min={0.1}
                max={2.0}
                value={strategies.smc_fvg.minFvgAtrMult}
                onChange={(e) =>
                  onUpdateStrategies({
                    ...strategies,
                    smc_fvg: { ...strategies.smc_fvg, minFvgAtrMult: Number(e.target.value) || 0.3 },
                  })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="smc-rr" className="block text-xs text-slate-400 mb-1">
                Sniper R:R
              </label>
              <input
                id="smc-rr"
                type="number"
                step="0.1"
                min={1.2}
                max={8}
                value={strategies.smc_fvg.rrRatio}
                onChange={(e) =>
                  onUpdateStrategies({
                    ...strategies,
                    smc_fvg: { ...strategies.smc_fvg, rrRatio: Number(e.target.value) || 2.8 },
                  })
                }
                className={inputClass}
              />
            </div>
            <div className="col-span-2 flex items-end pb-1.5">
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={strategies.smc_fvg.requireSweep}
                  onChange={(e) =>
                    onUpdateStrategies({
                      ...strategies,
                      smc_fvg: { ...strategies.smc_fvg, requireSweep: e.target.checked },
                    })
                  }
                  className="rounded border-slate-700 bg-slate-900 text-amber-500"
                />
                Require Liquidity Sweep Confirmation
              </label>
            </div>
          </div>
        </div>

        {/* 3. Bollinger Band + RSI Divergence */}
        <div className="border border-slate-800 bg-[#0E1422] rounded-lg p-5 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                03. {STRATEGY_META.bb_rsi.name}
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                {STRATEGY_META.bb_rsi.description}
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-200 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={strategies.bb_rsi.enabled}
                onChange={(e) =>
                  onUpdateStrategies({
                    ...strategies,
                    bb_rsi: { ...strategies.bb_rsi, enabled: e.target.checked },
                  })
                }
                className="rounded border-slate-700 bg-slate-900 text-amber-500"
              />
              Enabled
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="bb-period" className="block text-xs text-slate-400 mb-1">
                BB Period
              </label>
              <input
                id="bb-period"
                type="number"
                min={10}
                max={50}
                value={strategies.bb_rsi.bbPeriod}
                onChange={(e) =>
                  onUpdateStrategies({
                    ...strategies,
                    bb_rsi: { ...strategies.bb_rsi, bbPeriod: Number(e.target.value) || 20 },
                  })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="bb-sd" className="block text-xs text-slate-400 mb-1">
                BB StdDev
              </label>
              <input
                id="bb-sd"
                type="number"
                step="0.1"
                min={1.5}
                max={3.5}
                value={strategies.bb_rsi.bbStdDev}
                onChange={(e) =>
                  onUpdateStrategies({
                    ...strategies,
                    bb_rsi: { ...strategies.bb_rsi, bbStdDev: Number(e.target.value) || 2.5 },
                  })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="bb-max-adx" className="block text-xs text-slate-400 mb-1">
                Max ADX (Range)
              </label>
              <input
                id="bb-max-adx"
                type="number"
                min={15}
                max={35}
                value={strategies.bb_rsi.maxAdxForRange}
                onChange={(e) =>
                  onUpdateStrategies({
                    ...strategies,
                    bb_rsi: { ...strategies.bb_rsi, maxAdxForRange: Number(e.target.value) || 23 },
                  })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="rsi-os" className="block text-xs text-slate-400 mb-1">
                RSI Oversold
              </label>
              <input
                id="rsi-os"
                type="number"
                min={15}
                max={40}
                value={strategies.bb_rsi.rsiOversold}
                onChange={(e) =>
                  onUpdateStrategies({
                    ...strategies,
                    bb_rsi: { ...strategies.bb_rsi, rsiOversold: Number(e.target.value) || 30 },
                  })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="rsi-ob" className="block text-xs text-slate-400 mb-1">
                RSI Overbought
              </label>
              <input
                id="rsi-ob"
                type="number"
                min={60}
                max={85}
                value={strategies.bb_rsi.rsiOverbought}
                onChange={(e) =>
                  onUpdateStrategies({
                    ...strategies,
                    bb_rsi: { ...strategies.bb_rsi, rsiOverbought: Number(e.target.value) || 70 },
                  })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="bb-rr" className="block text-xs text-slate-400 mb-1">
                Target R:R
              </label>
              <input
                id="bb-rr"
                type="number"
                step="0.1"
                min={1.0}
                max={4.0}
                value={strategies.bb_rsi.rrRatio}
                onChange={(e) =>
                  onUpdateStrategies({
                    ...strategies,
                    bb_rsi: { ...strategies.bb_rsi, rrRatio: Number(e.target.value) || 1.8 },
                  })
                }
                className={inputClass}
              />
            </div>
          </div>
        </div>

        {/* 4. London / NY Session Breakout */}
        <div className="border border-slate-800 bg-[#0E1422] rounded-lg p-5 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                04. {STRATEGY_META.session_breakout.name}
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                {STRATEGY_META.session_breakout.description}
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-200 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={strategies.session_breakout.enabled}
                onChange={(e) =>
                  onUpdateStrategies({
                    ...strategies,
                    session_breakout: {
                      ...strategies.session_breakout,
                      enabled: e.target.checked,
                    },
                  })
                }
                className="rounded border-slate-700 bg-slate-900 text-amber-500"
              />
              Enabled
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="brk-lookback" className="block text-xs text-slate-400 mb-1">
                Range Bars
              </label>
              <input
                id="brk-lookback"
                type="number"
                min={6}
                max={48}
                value={strategies.session_breakout.rangeLookbackBars}
                onChange={(e) =>
                  onUpdateStrategies({
                    ...strategies,
                    session_breakout: {
                      ...strategies.session_breakout,
                      rangeLookbackBars: Number(e.target.value) || 16,
                    },
                  })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="brk-atr" className="block text-xs text-slate-400 mb-1">
                ATR Expansion
              </label>
              <input
                id="brk-atr"
                type="number"
                step="0.05"
                min={0.8}
                max={2.5}
                value={strategies.session_breakout.atrExpansionMult}
                onChange={(e) =>
                  onUpdateStrategies({
                    ...strategies,
                    session_breakout: {
                      ...strategies.session_breakout,
                      atrExpansionMult: Number(e.target.value) || 1.15,
                    },
                  })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="brk-buf" className="block text-xs text-slate-400 mb-1">
                Buffer (Pts)
              </label>
              <input
                id="brk-buf"
                type="number"
                min={5}
                max={100}
                value={strategies.session_breakout.pendingBufferPoints}
                onChange={(e) =>
                  onUpdateStrategies({
                    ...strategies,
                    session_breakout: {
                      ...strategies.session_breakout,
                      pendingBufferPoints: Number(e.target.value) || 15,
                    },
                  })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="brk-ny-start" className="block text-xs text-slate-400 mb-1">
                NY Open (UTC)
              </label>
              <input
                id="brk-ny-start"
                type="number"
                min={0}
                max={23}
                value={strategies.session_breakout.nyStartHour}
                onChange={(e) =>
                  onUpdateStrategies({
                    ...strategies,
                    session_breakout: {
                      ...strategies.session_breakout,
                      nyStartHour: Number(e.target.value) || 13,
                    },
                  })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="brk-rr" className="block text-xs text-slate-400 mb-1">
                Target R:R
              </label>
              <input
                id="brk-rr"
                type="number"
                step="0.1"
                min={1.0}
                max={5.0}
                value={strategies.session_breakout.rrRatio}
                onChange={(e) =>
                  onUpdateStrategies({
                    ...strategies,
                    session_breakout: {
                      ...strategies.session_breakout,
                      rrRatio: Number(e.target.value) || 2.0,
                    },
                  })
                }
                className={inputClass}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Strict MT5 Risk Management & Capital Protection Engine */}
      <div className="border border-slate-800 bg-[#0E1422] rounded-lg p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Strict MT5 Risk Management & Capital Protection Engine
            </h2>
            <p className="text-xs text-slate-400">
              Normalized Lot Preview ({symbol}):{' '}
              <span className="font-mono text-amber-400 font-semibold">
                {previewLots.toFixed(2)} lots
              </span>{' '}
              (Min {spec.volumeMin} · Step {spec.volumeStep} · TickVal {spec.tickValue})
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#090D16] border border-slate-800 rounded-md">
            {(['STANDARD', 'MICRO', 'CENT'] as AccountType[]).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => onSwitchAccountType(tier)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  risk.accountType === tier
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {tier}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Sizing & Kill-Switch */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-slate-300">
              Position Sizing & Equity Kill-Switch
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="risk-pct" className="block text-xs text-slate-400 mb-1">
                  Risk % / Trade
                </label>
                <input
                  id="risk-pct"
                  type="number"
                  step="0.1"
                  min={0.1}
                  max={10}
                  value={risk.riskPercentPerTrade}
                  onChange={(e) =>
                    onUpdateRisk({
                      ...risk,
                      riskPercentPerTrade: Number(e.target.value) || 1.0,
                    })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="lot-mult" className="block text-xs text-slate-400 mb-1">
                  Lot Boost (x)
                </label>
                <input
                  id="lot-mult"
                  type="number"
                  step="0.25"
                  min={0.5}
                  max={10}
                  value={risk.lotMultiplier}
                  onChange={(e) =>
                    onUpdateRisk({
                      ...risk,
                      lotMultiplier: Number(e.target.value) || 1.0,
                    })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="fixed-lot" className="block text-xs text-slate-400 mb-1">
                  Fixed Lot (0=Auto)
                </label>
                <input
                  id="fixed-lot"
                  type="number"
                  step="0.01"
                  min={0}
                  max={50}
                  value={risk.fixedLotSize}
                  onChange={(e) =>
                    onUpdateRisk({
                      ...risk,
                      fixedLotSize: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="max-concurrent" className="block text-xs text-slate-400 mb-1">
                  Max Open Trades
                </label>
                <input
                  id="max-concurrent"
                  type="number"
                  min={1}
                  max={25}
                  value={risk.maxConcurrentTrades}
                  onChange={(e) =>
                    onUpdateRisk({
                      ...risk,
                      maxConcurrentTrades: Math.max(1, Number(e.target.value) || 6),
                    })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="max-per-strat" className="block text-xs text-slate-400 mb-1">
                  Max / Strategy
                </label>
                <input
                  id="max-per-strat"
                  type="number"
                  min={1}
                  max={10}
                  value={risk.maxTradesPerStrategy}
                  onChange={(e) =>
                    onUpdateRisk({
                      ...risk,
                      maxTradesPerStrategy: Math.max(1, Number(e.target.value) || 3),
                    })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="daily-dd" className="block text-xs text-slate-400 mb-1">
                  Daily Loss Cap (%)
                </label>
                <input
                  id="daily-dd"
                  type="number"
                  step="0.5"
                  min={0.5}
                  max={25}
                  value={risk.dailyLossLimitPercent}
                  onChange={(e) =>
                    onUpdateRisk({
                      ...risk,
                      dailyLossLimitPercent: Number(e.target.value) || 3.0,
                    })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="max-dd" className="block text-xs text-slate-400 mb-1">
                  Max Equity DD (%)
                </label>
                <input
                  id="max-dd"
                  type="number"
                  step="0.5"
                  min={1}
                  max={40}
                  value={risk.maxDrawdownPercent}
                  onChange={(e) =>
                    onUpdateRisk({
                      ...risk,
                      maxDrawdownPercent: Number(e.target.value) || 8.0,
                    })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="magic-num" className="block text-xs text-slate-400 mb-1">
                  Magic Number
                </label>
                <input
                  id="magic-num"
                  type="number"
                  value={risk.magicNumber}
                  onChange={(e) =>
                    onUpdateRisk({
                      ...risk,
                      magicNumber: Number(e.target.value) || 550901,
                    })
                  }
                  className={inputClass}
                />
              </div>
            </div>
          </div>

          {/* Dynamic Trade Management */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-slate-300">
              ATR SL/TP, Loss Cut & Break-Even
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="atr-sl" className="block text-xs text-slate-400 mb-1">
                  ATR SL Multiplier
                </label>
                <input
                  id="atr-sl"
                  type="number"
                  step="0.1"
                  min={0.5}
                  max={5}
                  value={risk.atrSlMultiplier}
                  onChange={(e) =>
                    onUpdateRisk({
                      ...risk,
                      atrSlMultiplier: Number(e.target.value) || 1.5,
                    })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="atr-tp" className="block text-xs text-slate-400 mb-1">
                  ATR TP Multiplier
                </label>
                <input
                  id="atr-tp"
                  type="number"
                  step="0.1"
                  min={1}
                  max={10}
                  value={risk.atrTpMultiplier}
                  onChange={(e) =>
                    onUpdateRisk({
                      ...risk,
                      atrTpMultiplier: Number(e.target.value) || 3.0,
                    })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="max-loss-pct" className="block text-xs text-slate-400 mb-1">
                  Auto-Close Loss (%)
                </label>
                <input
                  id="max-loss-pct"
                  type="number"
                  step="0.25"
                  min={0.25}
                  max={15}
                  value={risk.maxLossPerTradePct}
                  onChange={(e) =>
                    onUpdateRisk({
                      ...risk,
                      maxLossPerTradePct: Number(e.target.value) || 1.5,
                    })
                  }
                  className={inputClass}
                />
              </div>
            </div>

            <div className="space-y-2 pt-1 text-xs text-slate-300">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>Auto-Close Losing Trade @ -{risk.maxLossPerTradePct}%</span>
                <input
                  type="checkbox"
                  checked={risk.autoCloseOnLoss}
                  onChange={(e) =>
                    onUpdateRisk({ ...risk, autoCloseOnLoss: e.target.checked })
                  }
                  className="rounded border-slate-700 bg-slate-900 text-amber-500"
                />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>Close Losing Opposite Trade on Reversal</span>
                <input
                  type="checkbox"
                  checked={risk.closeOnOppositeSignal}
                  onChange={(e) =>
                    onUpdateRisk({ ...risk, closeOnOppositeSignal: e.target.checked })
                  }
                  className="rounded border-slate-700 bg-slate-900 text-amber-500"
                />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>Break-Even (Entry + Spread @ {risk.breakEvenRr}:1 RR)</span>
                <input
                  type="checkbox"
                  checked={risk.enableBreakEven}
                  onChange={(e) =>
                    onUpdateRisk({ ...risk, enableBreakEven: e.target.checked })
                  }
                  className="rounded border-slate-700 bg-slate-900 text-amber-500"
                />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>Partial Close ({risk.partialClosePct}% @ {risk.partialCloseRr}:1 RR)</span>
                <input
                  type="checkbox"
                  checked={risk.enablePartialClose}
                  onChange={(e) =>
                    onUpdateRisk({ ...risk, enablePartialClose: e.target.checked })
                  }
                  className="rounded border-slate-700 bg-slate-900 text-amber-500"
                />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>ATR Trailing Stop ({risk.atrTrailingMult}x ATR)</span>
                <input
                  type="checkbox"
                  checked={risk.enableAtrTrailing}
                  onChange={(e) =>
                    onUpdateRisk({ ...risk, enableAtrTrailing: e.target.checked })
                  }
                  className="rounded border-slate-700 bg-slate-900 text-amber-500"
                />
              </label>
            </div>
          </div>

          {/* Execution Guards */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-slate-300">
              MT5 Execution & Session Guards
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="max-spread" className="block text-xs text-slate-400 mb-1">
                  Max Spread (Pts)
                </label>
                <input
                  id="max-spread"
                  type="number"
                  min={5}
                  max={200}
                  value={risk.maxSpreadPoints}
                  onChange={(e) =>
                    onUpdateRisk({
                      ...risk,
                      maxSpreadPoints: Number(e.target.value) || 35,
                    })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="max-slippage" className="block text-xs text-slate-400 mb-1">
                  Slippage Tol. (Pts)
                </label>
                <input
                  id="max-slippage"
                  type="number"
                  min={1}
                  max={100}
                  value={risk.slippagePoints}
                  onChange={(e) =>
                    onUpdateRisk({
                      ...risk,
                      slippagePoints: Number(e.target.value) || 10,
                    })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="sess-start" className="block text-xs text-slate-400 mb-1">
                  Session Start (UTC)
                </label>
                <input
                  id="sess-start"
                  type="number"
                  min={0}
                  max={23}
                  value={risk.tradingStartHourUtc}
                  onChange={(e) =>
                    onUpdateRisk({
                      ...risk,
                      tradingStartHourUtc: Number(e.target.value) || 6,
                    })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="sess-end" className="block text-xs text-slate-400 mb-1">
                  Session End (UTC)
                </label>
                <input
                  id="sess-end"
                  type="number"
                  min={0}
                  max={23}
                  value={risk.tradingEndHourUtc}
                  onChange={(e) =>
                    onUpdateRisk({
                      ...risk,
                      tradingEndHourUtc: Number(e.target.value) || 21,
                    })
                  }
                  className={inputClass}
                />
              </div>
            </div>

            <div className="space-y-2 pt-1 text-xs text-slate-300">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>Enforce Trading Session Window</span>
                <input
                  type="checkbox"
                  checked={risk.sessionFilterEnabled}
                  onChange={(e) =>
                    onUpdateRisk({ ...risk, sessionFilterEnabled: e.target.checked })
                  }
                  className="rounded border-slate-700 bg-slate-900 text-amber-500"
                />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>High-Impact News Blackout (+/- {risk.newsBlackoutMinutes}m)</span>
                <input
                  type="checkbox"
                  checked={risk.newsBlackoutEnabled}
                  onChange={(e) =>
                    onUpdateRisk({ ...risk, newsBlackoutEnabled: e.target.checked })
                  }
                  className="rounded border-slate-700 bg-slate-900 text-amber-500"
                />
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
