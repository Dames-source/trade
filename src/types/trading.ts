export type AccountType = 'STANDARD' | 'MICRO' | 'CENT';

export type SymbolCode = 'XAUUSD' | 'EURUSD' | 'GBPUSD' | 'USDJPY' | 'US30' | 'NAS100';

export type Timeframe = 'M5' | 'M15' | 'H1' | 'H4';

export type StrategyId = 'ema_adx' | 'smc_fvg' | 'bb_rsi' | 'session_breakout';

export type MarketRegime = 'Strong Trend' | 'Ranging' | 'Erratic Chop';

export type TradeSide = 'BUY' | 'SELL';

export type OrderKind = 'BUY' | 'SELL' | 'BUY_STOP' | 'SELL_STOP';

export interface SymbolSpec {
  code: SymbolCode;
  name: string;
  category: 'Metals' | 'Forex' | 'Indices';
  digits: number;
  point: number;
  pipSize: number;
  contractSize: number;
  volumeMin: number;
  volumeMax: number;
  volumeStep: number;
  tickValue: number;
  tickSize: number;
  baseSpreadPoints: number;
  basePrice: number;
  atrTypical: number;
}

export interface Candle {
  time: number; // Unix timestamp in seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface FairValueGap {
  id: string;
  type: 'BULLISH' | 'BEARISH';
  top: number;
  bottom: number;
  startIndex: number;
  startTime: number;
  mitigated: boolean;
}

export interface OrderBlock {
  id: string;
  type: 'BULLISH' | 'BEARISH';
  high: number;
  low: number;
  index: number;
  time: number;
}

export interface StrategyConfig {
  ema_adx: {
    enabled: boolean;
    fastEma: number;
    midEma: number;
    slowEma: number;
    adxPeriod: number;
    adxThreshold: number;
    requireHtfAlignment: boolean;
    rrRatio: number;
  };
  smc_fvg: {
    enabled: boolean;
    asianStartHour: number;
    asianEndHour: number;
    londonStartHour: number;
    londonEndHour: number;
    minFvgAtrMult: number;
    requireSweep: boolean;
    rrRatio: number;
  };
  bb_rsi: {
    enabled: boolean;
    bbPeriod: number;
    bbStdDev: number;
    rsiPeriod: number;
    rsiOversold: number;
    rsiOverbought: number;
    maxAdxForRange: number;
    rrRatio: number;
  };
  session_breakout: {
    enabled: boolean;
    rangeLookbackBars: number;
    atrExpansionMult: number;
    pendingBufferPoints: number;
    nyStartHour: number;
    nyEndHour: number;
    rrRatio: number;
  };
}

export interface RiskConfig {
  accountType: AccountType;
  riskPercentPerTrade: number;
  dailyLossLimitPercent: number;
  maxDrawdownPercent: number;
  atrPeriod: number;
  atrSlMultiplier: number;
  atrTpMultiplier: number;
  enableBreakEven: boolean;
  breakEvenRr: number;
  enablePartialClose: boolean;
  partialCloseRr: number;
  partialClosePct: number;
  enableAtrTrailing: boolean;
  atrTrailingMult: number;
  maxSpreadPoints: number;
  slippagePoints: number;
  magicNumber: number;
  lotMultiplier: number;
  fixedLotSize: number;
  maxConcurrentTrades: number;
  maxTradesPerStrategy: number;
  autoCloseOnLoss: boolean;
  maxLossPerTradePct: number;
  closeOnOppositeSignal: boolean;
  sessionFilterEnabled: boolean;
  tradingStartHourUtc: number;
  tradingEndHourUtc: number;
  newsBlackoutEnabled: boolean;
  newsBlackoutMinutes: number;
}

export interface Position {
  ticket: number;
  symbol: SymbolCode;
  side: TradeSide;
  volume: number;
  initialVolume: number;
  openPrice: number;
  currentPrice: number;
  sl: number;
  tp: number;
  openTime: number;
  magic: number;
  strategyId: StrategyId;
  comment: string;
  profit: number;
  swap: number;
  commission: number;
  breakEvenApplied: boolean;
  partialClosed: boolean;
  rrCurrent: number;
  atrAtEntry: number;
}

export interface PendingOrder {
  ticket: number;
  symbol: SymbolCode;
  orderType: 'BUY_STOP' | 'SELL_STOP';
  volume: number;
  price: number;
  sl: number;
  tp: number;
  createdTime: number;
  strategyId: StrategyId;
  magic: number;
}

export type CloseReason =
  | 'TP'
  | 'SL'
  | 'BE'
  | 'PARTIAL'
  | 'TRAILING'
  | 'LOSS_CUT'
  | 'MANUAL'
  | 'KILL_SWITCH';

export interface ClosedTrade {
  ticket: number;
  symbol: SymbolCode;
  side: TradeSide;
  volume: number;
  openPrice: number;
  closePrice: number;
  sl: number;
  tp: number;
  openTime: number;
  closeTime: number;
  profit: number;
  pips: number;
  rrAchieved: number;
  strategyId: StrategyId;
  closeReason: CloseReason;
}

export interface AccountState {
  balance: number;
  equity: number;
  margin: number;
  freeMargin: number;
  marginLevel: number;
  dailyStartBalance: number;
  peakEquity: number;
  currency: 'USD' | 'USC';
  killSwitchTriggered: boolean;
  killSwitchReason: string | null;
  autoTradingEnabled: boolean;
  leverage: number;
}

export interface SignalCandidate {
  id: string;
  symbol: SymbolCode;
  strategyId: StrategyId;
  strategyName: string;
  side: OrderKind;
  entryPrice: number;
  sl: number;
  tp: number;
  confidence: number;
  reason: string;
  timestamp: number;
  lotSize: number;
}

export interface RegimeAnalysis {
  regime: MarketRegime;
  confidence: number;
  source: 'Gemini AI' | 'Quantitative';
  summary: string;
  recommendedStrategies: StrategyId[];
  pauseEntries: boolean;
  metrics: {
    adx: number;
    atrRatio: number;
    bbWidthPct: number;
    trendBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  };
  analyzedAt: number;
}

export interface ChartOverlays {
  emaFast: (number | null)[];
  emaMid: (number | null)[];
  emaSlow: (number | null)[];
  bbUpper: (number | null)[];
  bbMiddle: (number | null)[];
  bbLower: (number | null)[];
  rsi: (number | null)[];
  adx: (number | null)[];
  atr: (number | null)[];
  fvgs: FairValueGap[];
  orderBlocks: OrderBlock[];
  asianRange: { high: number; low: number; startTime: number; endTime: number } | null;
  htfBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
}

export interface JournalMetrics {
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  winRate: number;
  profitFactor: number;
  sharpeRatio: number;
  maxDrawdownPct: number;
  netProfit: number;
  grossProfit: number;
  grossLoss: number;
  expectancy: number;
  avgWin: number;
  avgLoss: number;
}

export interface BacktestPoint {
  time: number;
  equity: number;
  balance: number;
  drawdownPct: number;
}

export interface StrategyStat {
  strategyId: StrategyId;
  label: string;
  trades: number;
  winRate: number;
  netProfit: number;
  profitFactor: number;
}

export interface BacktestResult {
  symbol: SymbolCode;
  timeframe: Timeframe;
  barsTested: number;
  initialBalance: number;
  finalBalance: number;
  equityCurve: BacktestPoint[];
  trades: ClosedTrade[];
  metrics: JournalMetrics;
  strategyBreakdown: StrategyStat[];
  killSwitchHit: boolean;
}
