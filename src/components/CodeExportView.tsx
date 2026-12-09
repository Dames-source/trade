import React, { useMemo, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import type { RiskConfig, StrategyConfig, SymbolCode, Timeframe } from '../types/trading';
import { generateMql5ExpertAdvisor, generatePythonMt5Bridge } from '../engine/codeGenerators';

interface CodeExportViewProps {
  symbol: SymbolCode;
  timeframe: Timeframe;
  strategies: StrategyConfig;
  risk: RiskConfig;
}

export const CodeExportView: React.FC<CodeExportViewProps> = ({
  symbol,
  timeframe,
  strategies,
  risk,
}) => {
  const [activeTab, setActiveTab] = useState<'mq5' | 'python' | 'guide'>('mq5');
  const [copied, setCopied] = useState(false);

  const wsUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'ws://localhost:3000/ws/mt5-bridge';
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws/mt5-bridge`;
  }, []);

  const mql5Code = useMemo(
    () => generateMql5ExpertAdvisor({ symbol, timeframe, strategies, risk }),
    [symbol, timeframe, strategies, risk]
  );

  const pythonCode = useMemo(
    () => generatePythonMt5Bridge({ symbol, timeframe, strategies, risk, wsUrl }),
    [symbol, timeframe, strategies, risk, wsUrl]
  );

  const activeCode = activeTab === 'mq5' ? mql5Code : pythonCode;
  const activeFilename =
    activeTab === 'mq5' ? `AegisMT5_${symbol}_EA.mq5` : 'mt5_bridge.py';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked fallback ignored
    }
  };

  const handleDownload = () => {
    const blob = new Blob([activeCode], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFilename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const enabledCount = Object.values(strategies).filter((s) => s.enabled).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-xl">
          <h1 className="text-xl font-semibold text-slate-100">
            Export Deployable MT5 Bot & Bridge Code
          </h1>
          <p className="text-sm text-slate-400">
            Generated dynamically from your live strategy toggles, {risk.accountType} account normalizer, and strict capital protection rules.
          </p>
        </div>

        {activeTab !== 'guide' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> Copy {activeTab === 'mq5' ? '.mq5' : '.py'}
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" /> Download {activeFilename}
            </button>
          </div>
        )}
      </div>

      {/* Sync Summary Strip */}
      <div className="flex flex-wrap items-center gap-4 px-4 py-2.5 border border-slate-800 bg-[#0E1422] rounded-lg text-xs font-mono tabular-nums text-slate-300">
        <span>Target: {symbol} ({timeframe})</span>
        <span className="text-slate-600">·</span>
        <span>Account: {risk.accountType}</span>
        <span className="text-slate-600">·</span>
        <span>Risk: {risk.riskPercentPerTrade.toFixed(2)}% / trade</span>
        <span className="text-slate-600">·</span>
        <span>Kill-Switch: {risk.dailyLossLimitPercent.toFixed(1)}% Daily / {risk.maxDrawdownPercent.toFixed(1)}% Max</span>
        <span className="text-slate-600">·</span>
        <span>Strategies: {enabledCount}/4 Active</span>
      </div>

      {/* File Selector Tabs */}
      <div className="flex items-center gap-1 p-1 border border-slate-800 bg-[#0E1422] rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('mq5')}
          className={`px-4 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'mq5'
              ? 'bg-amber-500 text-slate-950 font-semibold'
              : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          Native MQL5 EA (.mq5)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('python')}
          className={`px-4 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'python'
              ? 'bg-amber-500 text-slate-950 font-semibold'
              : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          Python MT5 Bridge (mt5_bridge.py)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('guide')}
          className={`px-4 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'guide'
              ? 'bg-amber-500 text-slate-950 font-semibold'
              : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          Deployment & MetaEditor Guide
        </button>
      </div>

      {activeTab === 'guide' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="border border-slate-800 bg-[#0E1422] rounded-lg p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-100">
              01. Deploying Native MQL5 Expert Advisor (.mq5)
            </h2>
            <ol className="space-y-2 text-xs text-slate-300 list-decimal list-inside leading-relaxed">
              <li>Download <span className="font-mono text-amber-400">AegisMT5_{symbol}_EA.mq5</span> above.</li>
              <li>Open MetaTrader 5, press <span className="font-mono text-slate-100">F4</span> to launch MetaEditor.</li>
              <li>Navigate to <span className="font-mono text-slate-100">MQL5/Experts/Advisors</span> and save the file there.</li>
              <li>Click <span className="font-mono text-slate-100">Compile (F7)</span> — uses standard <span className="font-mono">Trade\Trade.mqh</span> library with zero external DLLs.</li>
              <li>Drag the compiled EA onto your <span className="font-mono">{symbol} ({timeframe})</span> chart and enable Algo Trading.</li>
            </ol>
          </div>

          <div className="border border-slate-800 bg-[#0E1422] rounded-lg p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-100">
              02. Connecting Python Local MT5 Bridge (mt5_bridge.py)
            </h2>
            <ol className="space-y-2 text-xs text-slate-300 list-decimal list-inside leading-relaxed">
              <li>Ensure MetaTrader 5 desktop terminal is open and logged into your Standard, Micro, or Cent broker account.</li>
              <li>Install dependencies locally: <span className="font-mono text-amber-400">pip install MetaTrader5 websockets</span>.</li>
              <li>Download <span className="font-mono text-amber-400">mt5_bridge.py</span> — it is pre-configured with WebSocket endpoint <span className="font-mono text-slate-100">{wsUrl}</span>.</li>
              <li>Run <span className="font-mono text-slate-100">python mt5_bridge.py</span> in your local terminal.</li>
              <li>The top header status will switch from Simulator to <span className="text-emerald-400 font-medium">MT5 Bridge Connected</span>, streaming live account equity and routing executions directly to MT5.</li>
            </ol>
          </div>
        </div>
      ) : (
        <div className="border border-slate-800 bg-[#070B12] rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2 border-b border-slate-800 bg-[#0E1422] text-xs font-mono text-slate-400">
            <span>{activeFilename}</span>
            <span>{activeCode.split('\n').length} lines</span>
          </div>
          <pre
            data-testid="exported-code-viewer"
            className="p-4 text-xs font-mono leading-relaxed text-slate-200 overflow-x-auto max-h-[540px] overflow-y-auto"
          >
            <code>{activeCode}</code>
          </pre>
        </div>
      )}
    </div>
  );
};
