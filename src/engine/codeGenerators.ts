import type { RiskConfig, StrategyConfig, SymbolCode, Timeframe } from '../types/trading';

function tfToMql5Enum(tf: Timeframe): string {
  switch (tf) {
    case 'M5':
      return 'PERIOD_M5';
    case 'M15':
      return 'PERIOD_M15';
    case 'H1':
      return 'PERIOD_H1';
    case 'H4':
      return 'PERIOD_H4';
  }
}

export function generateMql5ExpertAdvisor(params: {
  symbol: SymbolCode;
  timeframe: Timeframe;
  strategies: StrategyConfig;
  risk: RiskConfig;
}): string {
  const { symbol, timeframe, strategies, risk } = params;
  const acctScale =
    risk.accountType === 'CENT' ? '0.01' : risk.accountType === 'MICRO' ? '0.10' : '1.00';

  return `//+------------------------------------------------------------------+
//|                                   AegisMT5_${symbol}_EA.mq5       |
//|         Institutional Multi-Strategy & Capital Protection EA     |
//|   Configured for ${symbol} (${timeframe}) | Forex, Gold & Indices     |
//+------------------------------------------------------------------+
#property copyright "AegisMT5 Algorithmic Trading Command Center"
#property version   "1.00"
#property strict

#include <Trade\\Trade.mqh>
#include <Trade\\PositionInfo.mqh>
#include <Trade\\OrderInfo.mqh>

//--- Account & Risk Protection Inputs
enum ENUM_AEGIS_ACCOUNT_TYPE
{
   ACCOUNT_STANDARD = 0,
   ACCOUNT_MICRO    = 1,
   ACCOUNT_CENT     = 2
};

input group "=== 1. Account & Capital Protection ==="
input ENUM_AEGIS_ACCOUNT_TYPE InpAccountType = ${
    risk.accountType === 'CENT'
      ? 'ACCOUNT_CENT'
      : risk.accountType === 'MICRO'
        ? 'ACCOUNT_MICRO'
        : 'ACCOUNT_STANDARD'
  }; // Account Tier (${risk.accountType})
input double   InpRiskPercent         = ${risk.riskPercentPerTrade.toFixed(2)};   // Risk % Per Trade
input double   InpLotMultiplier       = ${risk.lotMultiplier.toFixed(2)};   // Lot Size Boost Multiplier (e.g. 2.0 = 2x Lots)
input double   InpFixedLotSize        = ${risk.fixedLotSize.toFixed(2)};   // Fixed Lot Override (0.00 = Auto Risk * Multiplier)
input int      InpMaxConcurrentTrades = ${risk.maxConcurrentTrades};      // Max Simultaneous Open Trades
input int      InpMaxTradesPerStrat   = ${risk.maxTradesPerStrategy};      // Max Simultaneous Trades Per Strategy
input double   InpDailyLossLimitPct   = ${risk.dailyLossLimitPercent.toFixed(2)};   // Daily Loss Kill-Switch (%)
input double   InpMaxDrawdownPct      = ${risk.maxDrawdownPercent.toFixed(2)};   // Max Equity Drawdown Ceiling (%)
input ulong    InpMagicNumber         = ${risk.magicNumber}; // Magic Number Isolation
input int      InpMaxSpreadPoints     = ${risk.maxSpreadPoints};     // Max Spread Filter (Points)
input int      InpSlippagePoints      = ${risk.slippagePoints};     // Max Slippage / Deviation (Points)

input group "=== 2. Dynamic Trade Management & Loss Cut ==="
input int      InpAtrPeriod           = ${risk.atrPeriod};      // ATR Period
input double   InpAtrSlMult           = ${risk.atrSlMultiplier.toFixed(2)};    // ATR Stop-Loss Multiplier
input double   InpAtrTpMult           = ${risk.atrTpMultiplier.toFixed(2)};    // ATR Take-Profit Multiplier
input bool     InpAutoCloseOnLoss     = ${risk.autoCloseOnLoss ? 'true' : 'false'};  // Auto-Close Trade When Floating Loss Hits Limit
input double   InpMaxLossPerTradePct  = ${risk.maxLossPerTradePct.toFixed(2)};    // Max Loss % Equity Per Trade (0 = Disabled)
input double   InpMaxLossMoney        = 0.00;    // Max Loss Money Per Trade (0 = Use % Equity)
input bool     InpCloseOnOppSignal    = ${risk.closeOnOppositeSignal ? 'true' : 'false'};  // Close Losing Opposite Trades on New Signal
input bool     InpEnableBreakEven     = ${risk.enableBreakEven ? 'true' : 'false'};  // Move SL to Break-Even (+Spread)
input double   InpBreakEvenRR         = ${risk.breakEvenRr.toFixed(2)};    // Break-Even Trigger R:R
input bool     InpEnablePartialClose  = ${risk.enablePartialClose ? 'true' : 'false'};  // Partial Close Volume
input double   InpPartialCloseRR      = ${risk.partialCloseRr.toFixed(2)};    // Partial Close Trigger R:R
input double   InpPartialClosePct     = ${risk.partialClosePct.toFixed(1)};   // Partial Close %
input bool     InpEnableAtrTrailing   = ${risk.enableAtrTrailing ? 'true' : 'false'};  // ATR Trailing Stop for Runners
input double   InpAtrTrailingMult     = ${risk.atrTrailingMult.toFixed(2)};    // ATR Trailing Multiplier

input group "=== 3. Session, Diagnostics & Execution Guards ==="
input bool     InpSessionFilter       = ${risk.sessionFilterEnabled ? 'true' : 'false'};  // Enable UTC Session Filter
input int      InpStartHourUTC        = ${risk.tradingStartHourUtc};       // Session Start Hour (UTC)
input int      InpEndHourUTC          = ${risk.tradingEndHourUtc};      // Session End Hour (UTC)
input bool     InpTradeOnNewBarOnly   = true;   // Scan Entries on New Bar Close Only (false = 5s Intra-Bar Scan)
input bool     InpShowChartHud        = true;   // Show Live Diagnostics HUD on Chart

input group "=== 4. Strategy Modules ==="
input bool     InpUseEmaAdx           = ${strategies.ema_adx.enabled ? 'true' : 'false'};  // Strategy 1: EMA Ribbon + ADX Momentum
input int      InpEmaFast             = ${strategies.ema_adx.fastEma};       // Fast EMA Period
input int      InpEmaMid              = ${strategies.ema_adx.midEma};      // Mid EMA Period
input int      InpEmaSlow             = ${strategies.ema_adx.slowEma};      // Slow EMA Period
input int      InpAdxPeriod           = ${strategies.ema_adx.adxPeriod};      // ADX Period
input double   InpAdxThreshold        = ${strategies.ema_adx.adxThreshold.toFixed(1)};    // Min ADX Trend Threshold
input bool     InpRequireHtfFilter    = ${strategies.ema_adx.requireHtfAlignment ? 'true' : 'false'};  // Require H1/H4 EMA Trend Alignment

input bool     InpUseSmcFvg           = ${strategies.smc_fvg.enabled ? 'true' : 'false'};  // Strategy 2: SMC/ICT Sweep + FVG
input int      InpAsianStartHour      = ${strategies.smc_fvg.asianStartHour};       // Asian Range Start (UTC)
input int      InpAsianEndHour        = ${strategies.smc_fvg.asianEndHour};       // Asian Range End (UTC)
input double   InpMinFvgAtrMult       = ${strategies.smc_fvg.minFvgAtrMult.toFixed(2)};    // Min FVG Size (x ATR)
input double   InpSmcRR               = ${strategies.smc_fvg.rrRatio.toFixed(2)};    // SMC Target R:R

input bool     InpUseBbRsi            = ${strategies.bb_rsi.enabled ? 'true' : 'false'};  // Strategy 3: BB(2.5 SD) + RSI Divergence
input int      InpBbPeriod            = ${strategies.bb_rsi.bbPeriod};      // Bollinger Period
input double   InpBbStdDev            = ${strategies.bb_rsi.bbStdDev.toFixed(2)};    // Bollinger StdDev
input int      InpRsiPeriod           = ${strategies.bb_rsi.rsiPeriod};      // RSI Period
input double   InpRsiOversold         = ${strategies.bb_rsi.rsiOversold.toFixed(1)};    // RSI Oversold Level
input double   InpRsiOverbought       = ${strategies.bb_rsi.rsiOverbought.toFixed(1)};    // RSI Overbought Level
input double   InpBbMaxAdx            = ${strategies.bb_rsi.maxAdxForRange.toFixed(1)};    // Max ADX for Ranging Entries

input bool     InpUseSessionBreakout  = ${strategies.session_breakout.enabled ? 'true' : 'false'};  // Strategy 4: London/NY Session Breakout
input int      InpBreakoutLookback    = ${strategies.session_breakout.rangeLookbackBars};      // Consolidation Lookback Bars
input double   InpBreakoutAtrMult     = ${strategies.session_breakout.atrExpansionMult.toFixed(2)};    // Volatility Expansion Filter
input int      InpPendingBufferPts    = ${strategies.session_breakout.pendingBufferPoints};      // BuyStop/SellStop Buffer (Points)

//--- Global Objects & State
CTrade         trade;
CPositionInfo  posInfo;
COrderInfo     ordInfo;

int      hEmaFast = INVALID_HANDLE, hEmaMid = INVALID_HANDLE, hEmaSlow = INVALID_HANDLE;
int      hEmaHtfFast = INVALID_HANDLE, hEmaHtfSlow = INVALID_HANDLE;
int      hAdx = INVALID_HANDLE, hBb = INVALID_HANDLE, hRsi = INVALID_HANDLE, hAtr = INVALID_HANDLE;

datetime g_lastBarTime       = 0;
datetime g_lastIntraEval     = 0;
int      g_currentDay        = -1;
double   g_dailyStartBalance = 0.0;
double   g_peakEquity        = 0.0;
bool     g_killSwitchActive  = false;
string   g_lastStatus        = "Initialized";
ulong    g_partialDoneTickets[];

//+------------------------------------------------------------------+
//| Expert initialization function                                   |
//+------------------------------------------------------------------+
int OnInit()
{
   // Configured default symbol reference: ${symbol} (${tfToMql5Enum(timeframe)})
   trade.SetExpertMagicNumber(InpMagicNumber);
   trade.SetDeviationInPoints(InpSlippagePoints);
   trade.SetTypeFillingBySymbol(_Symbol);

   hEmaFast    = iMA(_Symbol, _Period, InpEmaFast, 0, MODE_EMA, PRICE_CLOSE);
   hEmaMid     = iMA(_Symbol, _Period, InpEmaMid, 0, MODE_EMA, PRICE_CLOSE);
   hEmaSlow    = iMA(_Symbol, _Period, InpEmaSlow, 0, MODE_EMA, PRICE_CLOSE);
   hEmaHtfFast = iMA(_Symbol, PERIOD_H1, 20, 0, MODE_EMA, PRICE_CLOSE);
   hEmaHtfSlow = iMA(_Symbol, PERIOD_H1, 50, 0, MODE_EMA, PRICE_CLOSE);
   hAdx        = iADX(_Symbol, _Period, InpAdxPeriod);
   hBb         = iBands(_Symbol, _Period, InpBbPeriod, 0, InpBbStdDev, PRICE_CLOSE);
   hRsi        = iRSI(_Symbol, _Period, InpRsiPeriod, PRICE_CLOSE);
   hAtr        = iATR(_Symbol, _Period, InpAtrPeriod);

   if(hEmaFast == INVALID_HANDLE || hEmaMid == INVALID_HANDLE || hEmaSlow == INVALID_HANDLE ||
      hEmaHtfFast == INVALID_HANDLE || hEmaHtfSlow == INVALID_HANDLE ||
      hAdx == INVALID_HANDLE || hBb == INVALID_HANDLE || hRsi == INVALID_HANDLE || hAtr == INVALID_HANDLE)
   {
      Print("AegisMT5 Error: Failed to create indicator handles.");
      return(INIT_FAILED);
   }

   g_dailyStartBalance = AccountInfoDouble(ACCOUNT_BALANCE);
   g_peakEquity        = AccountInfoDouble(ACCOUNT_EQUITY);
   MqlDateTime dt;
   TimeToStruct(TimeGMT(), dt);
   g_currentDay = dt.day_of_year;

   g_lastStatus = "Loaded - Waiting for market tick...";
   PrintFormat("AegisMT5 Initialized | Symbol: %s (%s) | Equity: %.2f %s | FreeMargin: %.2f | Magic: %I64u",
      _Symbol, EnumToString(_Period), AccountInfoDouble(ACCOUNT_EQUITY),
      AccountInfoString(ACCOUNT_CURRENCY), AccountInfoDouble(ACCOUNT_MARGIN_FREE), InpMagicNumber);
   UpdateChartHud();

   return(INIT_SUCCEEDED);
}

//+------------------------------------------------------------------+
//| Expert deinitialization function                                 |
//+------------------------------------------------------------------+
void OnDeinit(const int reason)
{
   IndicatorRelease(hEmaFast);
   IndicatorRelease(hEmaMid);
   IndicatorRelease(hEmaSlow);
   IndicatorRelease(hEmaHtfFast);
   IndicatorRelease(hEmaHtfSlow);
   IndicatorRelease(hAdx);
   IndicatorRelease(hBb);
   IndicatorRelease(hRsi);
   IndicatorRelease(hAtr);
   if(InpShowChartHud)
      Comment("");
}

//+------------------------------------------------------------------+
//| Expert tick function                                             |
//+------------------------------------------------------------------+
void OnTick()
{
   UpdateDailyEquityTrackers();

   if(CheckEquityKillSwitch())
   {
      UpdateChartHud();
      return;
   }

   ManageOpenPositions();
   CleanupExpiredPendingOrders();

   bool shouldScan = false;
   datetime barTime = iTime(_Symbol, _Period, 0);
   if(InpTradeOnNewBarOnly)
   {
      if(barTime != g_lastBarTime)
      {
         g_lastBarTime = barTime;
         shouldScan = true;
      }
   }
   else
   {
      datetime nowTime = TimeCurrent();
      if(barTime != g_lastBarTime || (nowTime - g_lastIntraEval) >= 5)
      {
         g_lastBarTime   = barTime;
         g_lastIntraEval = nowTime;
         shouldScan = true;
      }
   }

   if(!shouldScan)
   {
      UpdateChartHud();
      return;
   }

   if(!PassesExecutionGuards())
   {
      UpdateChartHud();
      return;
   }

   double atrBuf[];
   ArraySetAsSeries(atrBuf, true);
   if(CopyBuffer(hAtr, 0, 1, 1, atrBuf) <= 0)
   {
      g_lastStatus = "Waiting for ATR history bars...";
      UpdateChartHud();
      return;
   }
   double atr = atrBuf[0];
   if(atr <= 0.0)
   {
      g_lastStatus = "ATR <= 0 (warming up indicators)";
      UpdateChartHud();
      return;
   }

   int    digits     = (int)SymbolInfoInteger(_Symbol, SYMBOL_DIGITS);
   double minSlFloor = SymbolInfoDouble(_Symbol, SYMBOL_POINT) * (digits >= 4 ? 80.0 : 30.0);
   double slDist     = MathMax(minSlFloor, atr * InpAtrSlMult);
   bool traded = false;

   //--- Evaluate all enabled strategies simultaneously up to InpMaxConcurrentTrades
   if(InpUseEmaAdx && CountManagedPositions() < InpMaxConcurrentTrades && CountPositionsByComment("Aegis:EMA_ADX") < InpMaxTradesPerStrat)
      traded = EvaluateEmaAdx(slDist, atr * InpAtrTpMult) || traded;

   if(InpUseSmcFvg && CountManagedPositions() < InpMaxConcurrentTrades && CountPositionsByComment("Aegis:SMC_FVG") < InpMaxTradesPerStrat)
      traded = EvaluateSmcFvg(atr) || traded;

   if(InpUseBbRsi && CountManagedPositions() < InpMaxConcurrentTrades && CountPositionsByComment("Aegis:BB_RSI") < InpMaxTradesPerStrat)
      traded = EvaluateBbRsi(slDist, atr * InpAtrTpMult) || traded;

   if(InpUseSessionBreakout && CountManagedPositions() < InpMaxConcurrentTrades && CountManagedPendingOrders() < 2)
      traded = EvaluateSessionBreakout(atr, slDist) || traded;

   if(!traded && StringFind(g_lastStatus, "BLOCKED") < 0 && StringFind(g_lastStatus, "FAILED") < 0)
   {
      g_lastStatus = InpTradeOnNewBarOnly
         ? "Bar scanned: No setup matched (waiting next bar close)"
         : "Intra-bar scan: No setup matched yet";
   }

   UpdateChartHud();
}

//+------------------------------------------------------------------+
//| On-Chart Diagnostics HUD                                         |
//+------------------------------------------------------------------+
void UpdateChartHud()
{
   if(!InpShowChartHud)
      return;

   bool termAllowed = (bool)TerminalInfoInteger(TERMINAL_TRADE_ALLOWED);
   bool mqlAllowed  = (bool)MQLInfoInteger(MQL_TRADE_ALLOWED);
   long spread      = SymbolInfoInteger(_Symbol, SYMBOL_SPREAD);
   double volMin    = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN);
   double ask       = SymbolInfoDouble(_Symbol, SYMBOL_ASK);
   double equity    = AccountInfoDouble(ACCOUNT_EQUITY);
   double freeMarg  = AccountInfoDouble(ACCOUNT_MARGIN_FREE);
   string curr      = AccountInfoString(ACCOUNT_CURRENCY);

   double minMargin = 0.0;
   bool marginKnown = (ask > 0.0 && volMin > 0.0 && OrderCalcMargin(ORDER_TYPE_BUY, _Symbol, volMin, ask, minMargin));

   double adxBuf[], rsiBuf[], atrBuf[];
   ArraySetAsSeries(adxBuf, true); ArraySetAsSeries(rsiBuf, true); ArraySetAsSeries(atrBuf, true);
   double adxVal = (CopyBuffer(hAdx, 0, 1, 1, adxBuf) > 0) ? adxBuf[0] : 0.0;
   double rsiVal = (CopyBuffer(hRsi, 0, 1, 1, rsiBuf) > 0) ? rsiBuf[0] : 0.0;
   double atrVal = (CopyBuffer(hAtr, 0, 1, 1, atrBuf) > 0) ? atrBuf[0] : 0.0;

   MqlDateTime dt;
   TimeToStruct(TimeGMT(), dt);
   bool inSession = !InpSessionFilter || ((InpStartHourUTC <= InpEndHourUTC)
      ? (dt.hour >= InpStartHourUTC && dt.hour <= InpEndHourUTC)
      : (dt.hour >= InpStartHourUTC || dt.hour <= InpEndHourUTC));

   string marginNote = !marginKnown
      ? "N/A"
      : StringFormat("%.2f %s%s", minMargin, curr, (minMargin > freeMarg ? " [INSUFFICIENT FREE MARGIN!]" : " [OK]"));

   string hud = StringFormat(
      "=== AegisMT5 Institutional EA ===\\n"
      "Symbol: %s (%s) | Magic: %I64u | Trades: %d / %d Max\\n"
      "LotBoost: %.2fx | FixedLot: %.2f | LossCut: %s (%.2f%%)\\n"
      "AlgoTrading: %s | KillSwitch: %s\\n"
      "Spread: %I64d / %d pts | UTC %02d:%02d (%s)\\n"
      "Equity: %.2f %s | FreeMargin: %.2f %s\\n"
      "Min Lot (%.2f) Margin Req: %s\\n"
      "ADX(14): %.1f | RSI(14): %.1f | ATR(14): %.5f\\n"
      "Status: %s",
      _Symbol, EnumToString(_Period), InpMagicNumber, CountManagedPositions(), InpMaxConcurrentTrades,
      InpLotMultiplier, InpFixedLotSize, InpAutoCloseOnLoss ? "ON" : "OFF", InpMaxLossPerTradePct,
      (termAllowed && mqlAllowed) ? "ENABLED" : "DISABLED (Check Algo Trading + EA Allow Algo)",
      g_killSwitchActive ? "TRIGGERED" : "ARMED",
      spread, InpMaxSpreadPoints, dt.hour, dt.min, inSession ? "IN SESSION" : "OUTSIDE WINDOW",
      equity, curr, freeMarg, curr,
      volMin, marginNote,
      adxVal, rsiVal, atrVal,
      g_lastStatus
   );
   Comment(hud);
}

//+------------------------------------------------------------------+
//| Daily tracker & Hard Equity Kill-Switch                          |
//+------------------------------------------------------------------+
void UpdateDailyEquityTrackers()
{
   MqlDateTime dt;
   TimeToStruct(TimeGMT(), dt);
   if(dt.day_of_year != g_currentDay)
   {
      g_currentDay        = dt.day_of_year;
      g_dailyStartBalance = AccountInfoDouble(ACCOUNT_BALANCE);
      if(g_killSwitchActive)
         g_killSwitchActive = false; // Reset daily lock on new UTC session day
   }

   double equity = AccountInfoDouble(ACCOUNT_EQUITY);
   if(equity > g_peakEquity)
      g_peakEquity = equity;
}

bool CheckEquityKillSwitch()
{
   if(g_killSwitchActive)
   {
      g_lastStatus = "KILL-SWITCH ACTIVE: Auto-trading locked until new UTC day";
      return true;
   }

   double equity = AccountInfoDouble(ACCOUNT_EQUITY);
   double dailyDdPct = (g_dailyStartBalance > 0.0) ? ((g_dailyStartBalance - equity) / g_dailyStartBalance) * 100.0 : 0.0;
   double maxDdPct   = (g_peakEquity > 0.0) ? ((g_peakEquity - equity) / g_peakEquity) * 100.0 : 0.0;

   if(dailyDdPct >= InpDailyLossLimitPct || maxDdPct >= InpMaxDrawdownPct)
   {
      g_killSwitchActive = true;
      g_lastStatus = StringFormat("KILL-SWITCH TRIGGERED (Daily DD %.2f%% / Max DD %.2f%%)", dailyDdPct, maxDdPct);
      Print("AEGIS ", g_lastStatus);
      CloseAllManagedPositions();
      DeleteAllManagedPendingOrders();
      return true;
   }
   return false;
}

void CloseAllManagedPositions()
{
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      if(posInfo.SelectByIndex(i))
      {
         if(posInfo.Symbol() == _Symbol && posInfo.Magic() == InpMagicNumber)
            trade.PositionClose(posInfo.Ticket(), InpSlippagePoints);
      }
   }
}

void DeleteAllManagedPendingOrders()
{
   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      if(ordInfo.SelectByIndex(i))
      {
         if(ordInfo.Symbol() == _Symbol && ordInfo.Magic() == InpMagicNumber)
            trade.OrderDelete(ordInfo.Ticket());
      }
   }
}

void CleanupExpiredPendingOrders()
{
   int maxLifetime = PeriodSeconds(_Period) * 8;
   datetime now = TimeCurrent();
   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      if(ordInfo.SelectByIndex(i))
      {
         if(ordInfo.Symbol() == _Symbol && ordInfo.Magic() == InpMagicNumber)
         {
            if((now - ordInfo.TimeSetup()) >= maxLifetime)
               trade.OrderDelete(ordInfo.Ticket());
         }
      }
   }
}

//+------------------------------------------------------------------+
//| Execution Guards (Permissions, Spread & Session Window)          |
//+------------------------------------------------------------------+
bool PassesExecutionGuards()
{
   if(!TerminalInfoInteger(TERMINAL_TRADE_ALLOWED))
   {
      g_lastStatus = "BLOCKED: Enable 'Algo Trading' button in MT5 toolbar";
      return false;
   }
   if(!MQLInfoInteger(MQL_TRADE_ALLOWED))
   {
      g_lastStatus = "BLOCKED: Enable 'Allow Algo Trading' in EA Properties -> Common";
      return false;
   }

   long spread = SymbolInfoInteger(_Symbol, SYMBOL_SPREAD);
   if(spread > InpMaxSpreadPoints)
   {
      g_lastStatus = StringFormat("BLOCKED: Spread %I64d pts > Max %d pts", spread, InpMaxSpreadPoints);
      return false;
   }

   if(InpSessionFilter)
   {
      MqlDateTime dt;
      TimeToStruct(TimeGMT(), dt);
      bool inWindow = (InpStartHourUTC <= InpEndHourUTC)
         ? (dt.hour >= InpStartHourUTC && dt.hour <= InpEndHourUTC)
         : (dt.hour >= InpStartHourUTC || dt.hour <= InpEndHourUTC);
      if(!inWindow)
      {
         g_lastStatus = StringFormat("BLOCKED: UTC Hour %02d outside session [%02d..%02d]", dt.hour, InpStartHourUTC, InpEndHourUTC);
         return false;
      }
   }
   return true;
}

//+------------------------------------------------------------------+
//| Automated MT5 Lot Sizing & Symbol Normalizer                     |
//+------------------------------------------------------------------+
double CalculateNormalizedLots(double slDistancePrice)
{
   double volMin    = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN);
   double volMax    = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MAX);
   double volStep   = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_STEP);

   if(volStep <= 0.0) volStep = 0.01;
   if(volMin <= 0.0)  volMin  = 0.01;

   if(InpFixedLotSize > 0.0)
   {
      double fixedStepped = MathFloor(InpFixedLotSize / volStep) * volStep;
      double fixedClamped = MathMax(volMin, MathMin(volMax, fixedStepped));
      return NormalizeDouble(fixedClamped, 2);
   }

   double equity    = AccountInfoDouble(ACCOUNT_EQUITY);
   double riskMoney = equity * (InpRiskPercent / 100.0);
   double tickVal   = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_VALUE);
   double tickSize  = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_SIZE);

   // Account scale factor (${acctScale} for ${risk.accountType} profile)
   double acctMultiplier = 1.0;
   if(InpAccountType == ACCOUNT_MICRO) acctMultiplier = 1.0; // Broker SYMBOL_TRADE_TICK_VALUE reflects micro contract
   if(InpAccountType == ACCOUNT_CENT)  acctMultiplier = 1.0; // Broker reports equity & tick value in USC cents

   if(slDistancePrice <= 0.0 || tickVal <= 0.0 || tickSize <= 0.0)
      return volMin;

   double slTicks = slDistancePrice / tickSize;
   double rawLots = (riskMoney / (slTicks * tickVal * acctMultiplier)) * MathMax(0.1, InpLotMultiplier);
   double stepped = MathFloor(rawLots / volStep) * volStep;
   double clamped = MathMax(volMin, MathMin(volMax, stepped));
   return NormalizeDouble(clamped, 2);
}

//+------------------------------------------------------------------+
//| Margin, Stops-Level & Order Execution Wrappers                   |
//+------------------------------------------------------------------+
bool ValidateOrderMarginAndStops(ENUM_ORDER_TYPE orderType, double &lots, double price, double &sl, double &tp, string tag)
{
   double point       = SymbolInfoDouble(_Symbol, SYMBOL_POINT);
   int    digits      = (int)SymbolInfoInteger(_Symbol, SYMBOL_DIGITS);
   long   stopsLevel  = SymbolInfoInteger(_Symbol, SYMBOL_TRADE_STOPS_LEVEL);
   double minStopDist = MathMax((double)(stopsLevel + 5) * point, (digits >= 4 ? 50.0 : 20.0) * point);

   bool isBuy = (orderType == ORDER_TYPE_BUY || orderType == ORDER_TYPE_BUY_STOP || orderType == ORDER_TYPE_BUY_LIMIT);
   if(sl > 0.0)
   {
      if(isBuy && (price - sl) < minStopDist)
         sl = NormalizeDouble(price - minStopDist, digits);
      else if(!isBuy && (sl - price) < minStopDist)
         sl = NormalizeDouble(price + minStopDist, digits);
   }
   if(tp > 0.0)
   {
      if(isBuy && (tp - price) < minStopDist)
         tp = NormalizeDouble(price + minStopDist, digits);
      else if(!isBuy && (price - tp) < minStopDist)
         tp = NormalizeDouble(price - minStopDist, digits);
   }

   double volMin  = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN);
   double volStep = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_STEP);
   if(volStep <= 0.0) volStep = 0.01;
   double reqMargin = 0.0;
   double freeMargin = AccountInfoDouble(ACCOUNT_MARGIN_FREE);
   ENUM_ORDER_TYPE marginOrderType = isBuy ? ORDER_TYPE_BUY : ORDER_TYPE_SELL;

   if(OrderCalcMargin(marginOrderType, _Symbol, lots, price, reqMargin) && reqMargin > freeMargin * 0.92)
   {
      // Auto-scale boosted lots down to maximum affordable volume >= volMin
      double unitMargin = 0.0;
      if(OrderCalcMargin(marginOrderType, _Symbol, volMin, price, unitMargin) && unitMargin > 0.0 && unitMargin <= freeMargin * 0.92)
      {
         double maxAffordable = MathFloor(((freeMargin * 0.90) / unitMargin) * volMin / volStep) * volStep;
         lots = NormalizeDouble(MathMax(volMin, MathMin(lots, maxAffordable)), 2);
      }
      else
      {
         g_lastStatus = StringFormat("%s BLOCKED: Need %.2f %s margin, Free %.2f %s (Vol %.2f)",
            tag, reqMargin, AccountInfoString(ACCOUNT_CURRENCY), freeMargin, AccountInfoString(ACCOUNT_CURRENCY), lots);
         Print("AegisMT5 ", g_lastStatus);
         return false;
      }
   }
   return true;
}

void CloseLosingOppositePositions(ENUM_ORDER_TYPE newOrderType)
{
   if(!InpCloseOnOppSignal)
      return;
   long oppType = (newOrderType == ORDER_TYPE_BUY) ? POSITION_TYPE_SELL : POSITION_TYPE_BUY;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      if(!posInfo.SelectByIndex(i)) continue;
      if(posInfo.Symbol() != _Symbol || posInfo.Magic() != InpMagicNumber) continue;
      if(posInfo.PositionType() == oppType && (posInfo.Profit() + posInfo.Swap()) < 0.0)
      {
         ulong tkt = posInfo.Ticket();
         double pnl = posInfo.Profit() + posInfo.Swap();
         if(trade.PositionClose(tkt, InpSlippagePoints))
            PrintFormat("AegisMT5 REVERSAL LOSS CUT #%I64u closed at %.2f on opposite signal", tkt, pnl);
      }
   }
}

bool ExecuteMarketOrder(ENUM_ORDER_TYPE orderType, double lots, double price, double sl, double tp, string tag)
{
   CloseLosingOppositePositions(orderType);

   if(CountManagedPositions() >= InpMaxConcurrentTrades)
   {
      g_lastStatus = StringFormat("Max concurrent trades reached (%d/%d)", CountManagedPositions(), InpMaxConcurrentTrades);
      return false;
   }

   if(!ValidateOrderMarginAndStops(orderType, lots, price, sl, tp, tag))
      return false;

   bool sent = (orderType == ORDER_TYPE_BUY)
      ? trade.Buy(lots, _Symbol, price, sl, tp, tag)
      : trade.Sell(lots, _Symbol, price, sl, tp, tag);

   uint retcode = trade.ResultRetcode();
   string desc  = trade.ResultRetcodeDescription();
   if(!sent || (retcode != TRADE_RETCODE_DONE && retcode != TRADE_RETCODE_PLACED))
   {
      g_lastStatus = StringFormat("%s FAILED [%u: %s]", tag, retcode, desc);
      PrintFormat("AegisMT5 %s | Lots=%.2f Price=%.5f SL=%.5f TP=%.5f", g_lastStatus, lots, price, sl, tp);
      return false;
   }

   g_lastStatus = StringFormat("EXECUTED %s %s %.2f lots @ %.5f (Ticket #%I64u)",
      tag, (orderType == ORDER_TYPE_BUY ? "BUY" : "SELL"), lots, trade.ResultPrice(), trade.ResultOrder());
   Print("AegisMT5 ", g_lastStatus);
   return true;
}

bool PlaceStopOrder(ENUM_ORDER_TYPE orderType, double lots, double stopPrice, double sl, double tp, string tag)
{
   double point      = SymbolInfoDouble(_Symbol, SYMBOL_POINT);
   long   stopsLevel = SymbolInfoInteger(_Symbol, SYMBOL_TRADE_STOPS_LEVEL);
   double minDist    = MathMax((double)(stopsLevel + 10) * point, 20.0 * point);
   double ask        = SymbolInfoDouble(_Symbol, SYMBOL_ASK);
   double bid        = SymbolInfoDouble(_Symbol, SYMBOL_BID);

   if(orderType == ORDER_TYPE_BUY_STOP && stopPrice <= ask + minDist)
      return false;
   if(orderType == ORDER_TYPE_SELL_STOP && stopPrice >= bid - minDist)
      return false;

   if(!ValidateOrderMarginAndStops(orderType, lots, stopPrice, sl, tp, tag))
      return false;

   bool sent = (orderType == ORDER_TYPE_BUY_STOP)
      ? trade.BuyStop(lots, stopPrice, _Symbol, sl, tp, ORDER_TIME_GTC, 0, tag)
      : trade.SellStop(lots, stopPrice, _Symbol, sl, tp, ORDER_TIME_GTC, 0, tag);

   uint retcode = trade.ResultRetcode();
   string desc  = trade.ResultRetcodeDescription();
   if(!sent || (retcode != TRADE_RETCODE_DONE && retcode != TRADE_RETCODE_PLACED))
   {
      g_lastStatus = StringFormat("%s PENDING FAILED [%u: %s]", tag, retcode, desc);
      PrintFormat("AegisMT5 %s | Lots=%.2f Stop=%.5f SL=%.5f TP=%.5f", g_lastStatus, lots, stopPrice, sl, tp);
      return false;
   }

   g_lastStatus = StringFormat("PENDING %s %s %.2f lots @ %.5f (#%I64u)",
      tag, (orderType == ORDER_TYPE_BUY_STOP ? "BUY_STOP" : "SELL_STOP"), lots, stopPrice, trade.ResultOrder());
   Print("AegisMT5 ", g_lastStatus);
   return true;
}

//+------------------------------------------------------------------+
//| Dynamic Trade Management: Break-Even, Partial Close, ATR Trail   |
//+------------------------------------------------------------------+
void ManageOpenPositions()
{
   double atrBuf[];
   ArraySetAsSeries(atrBuf, true);
   double atr = (CopyBuffer(hAtr, 0, 1, 1, atrBuf) > 0) ? atrBuf[0] : 0.0;
   double bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
   double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK);
   double spread = ask - bid;
   int digits = (int)SymbolInfoInteger(_Symbol, SYMBOL_DIGITS);
   double volMin  = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN);
   double volStep = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_STEP);

   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      if(!posInfo.SelectByIndex(i)) continue;
      if(posInfo.Symbol() != _Symbol || posInfo.Magic() != InpMagicNumber) continue;

      ulong ticket    = posInfo.Ticket();
      double openP    = posInfo.PriceOpen();
      double sl       = posInfo.StopLoss();
      double tp       = posInfo.TakeProfit();
      double vol      = posInfo.Volume();
      long posType    = posInfo.PositionType();
      double netPnl   = posInfo.Profit() + posInfo.Swap();

      // 0. Active Per-Trade Loss Cut (closes losing trade immediately at cap)
      if(InpAutoCloseOnLoss && netPnl < 0.0)
      {
         double equityNow      = AccountInfoDouble(ACCOUNT_EQUITY);
         double pctLimitMoney  = (InpMaxLossPerTradePct > 0.0) ? (equityNow * (InpMaxLossPerTradePct / 100.0)) : 0.0;
         double hardLimitMoney = (InpMaxLossMoney > 0.0 && pctLimitMoney > 0.0)
            ? MathMin(InpMaxLossMoney, pctLimitMoney)
            : MathMax(InpMaxLossMoney, pctLimitMoney);
         if(hardLimitMoney > 0.0 && MathAbs(netPnl) >= hardLimitMoney)
         {
            if(trade.PositionClose(ticket, InpSlippagePoints))
            {
               g_lastStatus = StringFormat("LOSS CUT #%I64u closed at %.2f %s", ticket, netPnl, AccountInfoString(ACCOUNT_CURRENCY));
               Print("AegisMT5 ", g_lastStatus);
            }
            continue;
         }
      }

      double slDist   = (sl > 0.0) ? MathAbs(openP - sl) : (atr * InpAtrSlMult);
      if(slDist <= 0.0) continue;

      double curPrice = (posType == POSITION_TYPE_BUY) ? bid : ask;
      double favMove  = (posType == POSITION_TYPE_BUY) ? (curPrice - openP) : (openP - curPrice);
      double rrNow    = favMove / slDist;

      // 1. Break-Even at 1:1 RR (entry + spread)
      if(InpEnableBreakEven && rrNow >= InpBreakEvenRR)
      {
         if(posType == POSITION_TYPE_BUY)
         {
            double bePrice = NormalizeDouble(openP + spread, digits);
            if(sl < bePrice)
               trade.PositionModify(ticket, bePrice, tp);
         }
         else
         {
            double bePrice = NormalizeDouble(openP - spread, digits);
            if(sl == 0.0 || sl > bePrice)
               trade.PositionModify(ticket, bePrice, tp);
         }
      }

      // 2. Partial Close 50% at 1:1.5 RR
      if(InpEnablePartialClose && rrNow >= InpPartialCloseRR && !IsPartialDone(ticket))
      {
         double closeVol = MathFloor((vol * (InpPartialClosePct / 100.0)) / volStep) * volStep;
         if(closeVol >= volMin && (vol - closeVol) >= volMin)
         {
            if(trade.PositionClosePartial(ticket, NormalizeDouble(closeVol, 2), InpSlippagePoints))
               MarkPartialDone(ticket);
         }
      }

      // 3. ATR Trailing Stop
      if(InpEnableAtrTrailing && atr > 0.0 && rrNow >= 1.0)
      {
         double trailDist = atr * InpAtrTrailingMult;
         if(posType == POSITION_TYPE_BUY)
         {
            double newSl = NormalizeDouble(bid - trailDist, digits);
            if(newSl > openP && newSl > sl)
               trade.PositionModify(ticket, newSl, tp);
         }
         else
         {
            double newSl = NormalizeDouble(ask + trailDist, digits);
            if(newSl < openP && (sl == 0.0 || newSl < sl))
               trade.PositionModify(ticket, newSl, tp);
         }
      }
   }
}

//+------------------------------------------------------------------+
//| Strategy 1: EMA Ribbon (9/21/55) + ADX(14) + HTF Filter          |
//+------------------------------------------------------------------+
bool EvaluateEmaAdx(double slDist, double tpDist)
{
   double f[], m[], s[], adx[], hf[], hs[];
   ArraySetAsSeries(f, true); ArraySetAsSeries(m, true); ArraySetAsSeries(s, true);
   ArraySetAsSeries(adx, true); ArraySetAsSeries(hf, true); ArraySetAsSeries(hs, true);

   if(CopyBuffer(hEmaFast, 0, 1, 2, f) < 2 || CopyBuffer(hEmaMid, 0, 1, 2, m) < 2 ||
      CopyBuffer(hEmaSlow, 0, 1, 2, s) < 2 || CopyBuffer(hAdx, 0, 1, 1, adx) < 1 ||
      CopyBuffer(hEmaHtfFast, 0, 1, 1, hf) < 1 || CopyBuffer(hEmaHtfSlow, 0, 1, 1, hs) < 1)
      return false;

   if(adx[0] < InpAdxThreshold)
      return false;

   double open1  = iOpen(_Symbol, _Period, 1);
   double close1 = iClose(_Symbol, _Period, 1);
   double low1   = iLow(_Symbol, _Period, 1);
   double high1  = iHigh(_Symbol, _Period, 1);
   double ask    = SymbolInfoDouble(_Symbol, SYMBOL_ASK);
   double bid    = SymbolInfoDouble(_Symbol, SYMBOL_BID);
   int    digits = (int)SymbolInfoInteger(_Symbol, SYMBOL_DIGITS);
   double lots   = CalculateNormalizedLots(slDist);

   bool htfBull = !InpRequireHtfFilter || (hf[0] > hs[0]);
   bool htfBear = !InpRequireHtfFilter || (hf[0] < hs[0]);

   bool bullCross    = (f[0] > m[0] && m[0] > s[0] && f[1] <= m[1] && close1 > f[0]);
   bool bullPullback = (f[0] > m[0] && m[0] > s[0] && low1 <= f[0] && close1 > f[0] && close1 > open1);
   bool bearCross    = (f[0] < m[0] && m[0] < s[0] && f[1] >= m[1] && close1 < f[0]);
   bool bearPullback = (f[0] < m[0] && m[0] < s[0] && high1 >= f[0] && close1 < f[0] && close1 < open1);

   if((bullCross || bullPullback) && htfBull)
      return ExecuteMarketOrder(ORDER_TYPE_BUY, lots, ask, NormalizeDouble(ask - slDist, digits), NormalizeDouble(ask + tpDist, digits), "Aegis:EMA_ADX");

   if((bearCross || bearPullback) && htfBear)
      return ExecuteMarketOrder(ORDER_TYPE_SELL, lots, bid, NormalizeDouble(bid + slDist, digits), NormalizeDouble(bid - tpDist, digits), "Aegis:EMA_ADX");

   return false;
}

//+------------------------------------------------------------------+
//| Strategy 2: SMC / ICT Liquidity Sweep & Fair Value Gap (FVG)     |
//+------------------------------------------------------------------+
bool EvaluateSmcFvg(double atr)
{
   double high0 = iHigh(_Symbol, _Period, 1);
   double low0  = iLow(_Symbol, _Period, 1);
   double high2 = iHigh(_Symbol, _Period, 3);
   double low2  = iLow(_Symbol, _Period, 3);
   double minGap = atr * InpMinFvgAtrMult;
   int digits = (int)SymbolInfoInteger(_Symbol, SYMBOL_DIGITS);

   // Bullish FVG: candle[1].low > candle[3].high
   if((low0 - high2) >= minGap)
   {
      double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK);
      double sl  = NormalizeDouble(high2 - atr * 0.4, digits);
      double slDist = MathMax(SymbolInfoDouble(_Symbol, SYMBOL_POINT) * 20.0, ask - sl);
      double tp  = NormalizeDouble(ask + slDist * InpSmcRR, digits);
      return ExecuteMarketOrder(ORDER_TYPE_BUY, CalculateNormalizedLots(slDist), ask, sl, tp, "Aegis:SMC_FVG");
   }
   // Bearish FVG: candle[3].low > candle[1].high
   else if((low2 - high0) >= minGap)
   {
      double bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
      double sl  = NormalizeDouble(low2 + atr * 0.4, digits);
      double slDist = MathMax(SymbolInfoDouble(_Symbol, SYMBOL_POINT) * 20.0, sl - bid);
      double tp  = NormalizeDouble(bid - slDist * InpSmcRR, digits);
      return ExecuteMarketOrder(ORDER_TYPE_SELL, CalculateNormalizedLots(slDist), bid, sl, tp, "Aegis:SMC_FVG");
   }
   return false;
}

//+------------------------------------------------------------------+
//| Strategy 3: Bollinger Band (2.5 SD) + RSI Mean Reversion         |
//+------------------------------------------------------------------+
bool EvaluateBbRsi(double slDist, double tpDist)
{
   double upper[], middle[], lower[], rsi[], adx[];
   ArraySetAsSeries(upper, true); ArraySetAsSeries(middle, true); ArraySetAsSeries(lower, true);
   ArraySetAsSeries(rsi, true); ArraySetAsSeries(adx, true);

   if(CopyBuffer(hBb, 1, 1, 1, upper) < 1 || CopyBuffer(hBb, 0, 1, 1, middle) < 1 ||
      CopyBuffer(hBb, 2, 1, 1, lower) < 1 || CopyBuffer(hRsi, 0, 1, 3, rsi) < 3 ||
      CopyBuffer(hAdx, 0, 1, 1, adx) < 1)
      return false;

   if(adx[0] > InpBbMaxAdx)
      return false;

   double low1   = iLow(_Symbol, _Period, 1);
   double high1  = iHigh(_Symbol, _Period, 1);
   int digits    = (int)SymbolInfoInteger(_Symbol, SYMBOL_DIGITS);
   double lots   = CalculateNormalizedLots(slDist);

   if(low1 <= lower[0] && rsi[0] <= InpRsiOversold && rsi[0] > rsi[2])
   {
      double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK);
      return ExecuteMarketOrder(ORDER_TYPE_BUY, lots, ask, NormalizeDouble(ask - slDist, digits), NormalizeDouble(MathMax(middle[0], ask + tpDist), digits), "Aegis:BB_RSI");
   }
   else if(high1 >= upper[0] && rsi[0] >= InpRsiOverbought && rsi[0] < rsi[2])
   {
      double bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
      return ExecuteMarketOrder(ORDER_TYPE_SELL, lots, bid, NormalizeDouble(bid + slDist, digits), NormalizeDouble(MathMin(middle[0], bid - tpDist), digits), "Aegis:BB_RSI");
   }
   return false;
}

//+------------------------------------------------------------------+
//| Strategy 4: London / NY Session Breakout Pending Brackets        |
//+------------------------------------------------------------------+
bool EvaluateSessionBreakout(double atr, double slDist)
{
   int highestIdx = iHighest(_Symbol, _Period, MODE_HIGH, InpBreakoutLookback, 2);
   int lowestIdx  = iLowest(_Symbol, _Period, MODE_LOW, InpBreakoutLookback, 2);
   if(highestIdx < 0 || lowestIdx < 0) return false;

   double rangeHigh = iHigh(_Symbol, _Period, highestIdx);
   double rangeLow  = iLow(_Symbol, _Period, lowestIdx);
   double boxHeight = rangeHigh - rangeLow;
   double curRange  = iHigh(_Symbol, _Period, 1) - iLow(_Symbol, _Period, 1);
   if(boxHeight <= 0.0 || curRange < atr * MathMin(InpBreakoutAtrMult, 0.85)) return false;

   double point  = SymbolInfoDouble(_Symbol, SYMBOL_POINT);
   double buf    = InpPendingBufferPts * point;
   int    digits = (int)SymbolInfoInteger(_Symbol, SYMBOL_DIGITS);
   double lots   = CalculateNormalizedLots(slDist);

   double buyStop  = NormalizeDouble(rangeHigh + buf, digits);
   double sellStop = NormalizeDouble(rangeLow - buf, digits);
   bool placed = false;

   placed = PlaceStopOrder(ORDER_TYPE_BUY_STOP, lots, buyStop, NormalizeDouble(buyStop - slDist, digits), NormalizeDouble(buyStop + slDist * 2.0, digits), "Aegis:SESSION_BRK") || placed;
   placed = PlaceStopOrder(ORDER_TYPE_SELL_STOP, lots, sellStop, NormalizeDouble(sellStop + slDist, digits), NormalizeDouble(sellStop - slDist * 2.0, digits), "Aegis:SESSION_BRK") || placed;
   return placed;
}

//+------------------------------------------------------------------+
//| Helpers                                                          |
//+------------------------------------------------------------------+
int CountManagedPositions()
{
   int count = 0;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      if(posInfo.SelectByIndex(i))
      {
         if(posInfo.Symbol() == _Symbol && posInfo.Magic() == InpMagicNumber)
            count++;
      }
   }
   return count;
}

int CountPositionsByComment(string prefix)
{
   int count = 0;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      if(posInfo.SelectByIndex(i))
      {
         if(posInfo.Symbol() == _Symbol && posInfo.Magic() == InpMagicNumber &&
            StringFind(posInfo.Comment(), prefix) == 0)
            count++;
      }
   }
   return count;
}

int CountManagedPendingOrders()
{
   int count = 0;
   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      if(ordInfo.SelectByIndex(i))
      {
         if(ordInfo.Symbol() == _Symbol && ordInfo.Magic() == InpMagicNumber)
            count++;
      }
   }
   return count;
}

bool IsPartialDone(ulong ticket)
{
   for(int i = 0; i < ArraySize(g_partialDoneTickets); i++)
      if(g_partialDoneTickets[i] == ticket) return true;
   return false;
}

void MarkPartialDone(ulong ticket)
{
   int n = ArraySize(g_partialDoneTickets);
   ArrayResize(g_partialDoneTickets, n + 1);
   g_partialDoneTickets[n] = ticket;
}
`;
}

export function generatePythonMt5Bridge(params: {
  symbol: SymbolCode;
  timeframe: Timeframe;
  strategies: StrategyConfig;
  risk: RiskConfig;
  wsUrl: string;
}): string {
  const { symbol, timeframe, risk, wsUrl } = params;

  return `"""
AegisMT5 Local MetaTrader 5 Python Bridge (mt5_bridge.py)
----------------------------------------------------------
Connects your local MetaTrader 5 terminal to the AegisMT5 Web Dashboard via
WebSocket, streaming real-time ticks, account equity/margin, and open positions
while routing execution orders and kill-switch commands back to MT5.

Requirements:
    pip install MetaTrader5 websockets
"""

import asyncio
import json
import math
import time
from datetime import datetime, timezone
import MetaTrader5 as mt5
import websockets

DASHBOARD_WS_URL = "${wsUrl}"
SYMBOL = "${symbol}"
TIMEFRAME_STR = "${timeframe}"
MAGIC_NUMBER = ${risk.magicNumber}
ACCOUNT_TYPE = "${risk.accountType}"
RISK_PERCENT = ${risk.riskPercentPerTrade.toFixed(2)}
LOT_MULTIPLIER = ${risk.lotMultiplier.toFixed(2)}
FIXED_LOT_SIZE = ${risk.fixedLotSize.toFixed(2)}
MAX_CONCURRENT_TRADES = ${risk.maxConcurrentTrades}
AUTO_CLOSE_ON_LOSS = ${risk.autoCloseOnLoss ? 'True' : 'False'}
MAX_LOSS_PER_TRADE_PCT = ${risk.maxLossPerTradePct.toFixed(2)}
DAILY_LOSS_LIMIT_PCT = ${risk.dailyLossLimitPercent.toFixed(2)}
MAX_DRAWDOWN_PCT = ${risk.maxDrawdownPercent.toFixed(2)}
MAX_SPREAD_POINTS = ${risk.maxSpreadPoints}
SLIPPAGE_POINTS = ${risk.slippagePoints}

daily_start_balance = None
peak_equity = 0.0
current_day = None
kill_switch_triggered = False


def get_timeframe(tf_str: str):
    mapping = {
        "M5": mt5.TIMEFRAME_M5,
        "M15": mt5.TIMEFRAME_M15,
        "H1": mt5.TIMEFRAME_H1,
        "H4": mt5.TIMEFRAME_H4,
    }
    return mapping.get(tf_str, mt5.TIMEFRAME_M15)


def normalize_lots(symbol: str, risk_pct: float, sl_distance_price: float) -> float:
    info = mt5.symbol_info(symbol)
    acct = mt5.account_info()
    if info is None:
        return 0.01
    if FIXED_LOT_SIZE > 0:
        stepped = math.floor(FIXED_LOT_SIZE / info.volume_step) * info.volume_step
        return round(max(info.volume_min, min(info.volume_max, stepped)), 2)
    if acct is None or sl_distance_price <= 0:
        return info.volume_min

    risk_money = acct.equity * (risk_pct / 100.0)
    tick_value = info.trade_tick_value
    tick_size = info.trade_tick_size
    if tick_value <= 0 or tick_size <= 0:
        return info.volume_min

    sl_ticks = sl_distance_price / tick_size
    raw_lots = (risk_money / (sl_ticks * tick_value)) * max(0.1, LOT_MULTIPLIER)
    stepped = math.floor(raw_lots / info.volume_step) * info.volume_step
    clamped = max(info.volume_min, min(info.volume_max, stepped))
    return round(clamped, 2)


def close_all_managed_positions(symbol: str):
    positions = mt5.positions_get(symbol=symbol) or []
    for pos in positions:
        if pos.magic != MAGIC_NUMBER:
            continue
        tick = mt5.symbol_info_tick(symbol)
        if tick is None:
            continue
        is_buy = pos.type == mt5.POSITION_TYPE_BUY
        request = {
            "action": mt5.TRADE_ACTION_DEAL,
            "symbol": symbol,
            "volume": pos.volume,
            "type": mt5.ORDER_TYPE_SELL if is_buy else mt5.ORDER_TYPE_BUY,
            "position": pos.ticket,
            "price": tick.bid if is_buy else tick.ask,
            "deviation": SLIPPAGE_POINTS,
            "magic": MAGIC_NUMBER,
            "comment": "Aegis:CloseAll",
            "type_time": mt5.ORDER_TIME_GTC,
            "type_filling": mt5.ORDER_FILLING_IOC,
        }
        mt5.order_send(request)

    orders = mt5.orders_get(symbol=symbol) or []
    for ord_item in orders:
        if ord_item.magic != MAGIC_NUMBER:
            continue
        mt5.order_send({"action": mt5.TRADE_ACTION_REMOVE, "order": ord_item.ticket})


def execute_signal(cmd: dict):
    symbol = cmd.get("symbol", SYMBOL)
    side = cmd.get("side", "BUY")
    sl = float(cmd.get("sl", 0.0))
    tp = float(cmd.get("tp", 0.0))
    comment = cmd.get("comment", "Aegis:Bridge")

    info = mt5.symbol_info(symbol)
    tick = mt5.symbol_info_tick(symbol)
    if info is None or tick is None:
        return {"ok": False, "error": f"Symbol {symbol} unavailable"}

    if info.spread > MAX_SPREAD_POINTS:
        return {"ok": False, "error": f"Spread {info.spread} exceeds guard {MAX_SPREAD_POINTS}"}

    entry = tick.ask if side == "BUY" else tick.bid
    sl_dist = abs(entry - sl) if sl > 0 else info.point * 250
    lots = float(cmd.get("volume") or normalize_lots(symbol, RISK_PERCENT, sl_dist))

    request = {
        "action": mt5.TRADE_ACTION_DEAL,
        "symbol": symbol,
        "volume": lots,
        "type": mt5.ORDER_TYPE_BUY if side == "BUY" else mt5.ORDER_TYPE_SELL,
        "price": entry,
        "sl": sl,
        "tp": tp,
        "deviation": SLIPPAGE_POINTS,
        "magic": MAGIC_NUMBER,
        "comment": comment,
        "type_time": mt5.ORDER_TIME_GTC,
        "type_filling": mt5.ORDER_FILLING_IOC,
    }
    res = mt5.order_send(request)
    return {"ok": res.retcode == mt5.TRADE_RETCODE_DONE, "retcode": res.retcode, "ticket": res.order}


def build_snapshot() -> dict:
    global daily_start_balance, peak_equity, current_day, kill_switch_triggered

    now = datetime.now(timezone.utc)
    if current_day != now.day:
        current_day = now.day
        acct_now = mt5.account_info()
        daily_start_balance = acct_now.balance if acct_now else 10000.0
        kill_switch_triggered = False

    acct = mt5.account_info()
    tick = mt5.symbol_info_tick(SYMBOL)
    info = mt5.symbol_info(SYMBOL)
    positions = mt5.positions_get() or []

    if acct:
        if peak_equity < acct.equity:
            peak_equity = acct.equity
        daily_dd = ((daily_start_balance - acct.equity) / daily_start_balance) * 100.0 if daily_start_balance else 0.0
        max_dd = ((peak_equity - acct.equity) / peak_equity) * 100.0 if peak_equity else 0.0
        if (daily_dd >= DAILY_LOSS_LIMIT_PCT or max_dd >= MAX_DRAWDOWN_PCT) and not kill_switch_triggered:
            kill_switch_triggered = True
            close_all_managed_positions(SYMBOL)
        elif AUTO_CLOSE_ON_LOSS and MAX_LOSS_PER_TRADE_PCT > 0:
            max_loss_money = acct.equity * (MAX_LOSS_PER_TRADE_PCT / 100.0)
            for p in positions:
                if p.magic == MAGIC_NUMBER and p.profit <= -max_loss_money:
                    tick_p = mt5.symbol_info_tick(p.symbol)
                    if tick_p:
                        is_buy = p.type == mt5.POSITION_TYPE_BUY
                        mt5.order_send({
                            "action": mt5.TRADE_ACTION_DEAL,
                            "symbol": p.symbol,
                            "volume": p.volume,
                            "type": mt5.ORDER_TYPE_SELL if is_buy else mt5.ORDER_TYPE_BUY,
                            "position": p.ticket,
                            "price": tick_p.bid if is_buy else tick_p.ask,
                            "deviation": SLIPPAGE_POINTS,
                            "magic": MAGIC_NUMBER,
                            "comment": "Aegis:LossCut",
                            "type_time": mt5.ORDER_TIME_GTC,
                            "type_filling": mt5.ORDER_FILLING_IOC,
                        })

    return {
        "type": "mt5_telemetry",
        "timestamp": int(time.time()),
        "symbol": SYMBOL,
        "timeframe": TIMEFRAME_STR,
        "tick": {
            "bid": tick.bid if tick else 0.0,
            "ask": tick.ask if tick else 0.0,
            "spread": info.spread if info else 0,
        },
        "account": {
            "balance": acct.balance if acct else 0.0,
            "equity": acct.equity if acct else 0.0,
            "margin": acct.margin if acct else 0.0,
            "freeMargin": acct.margin_free if acct else 0.0,
            "marginLevel": acct.margin_level if acct else 0.0,
            "currency": acct.currency if acct else "USD",
            "killSwitchTriggered": kill_switch_triggered,
        },
        "positions": [
            {
                "ticket": p.ticket,
                "symbol": p.symbol,
                "side": "BUY" if p.type == mt5.POSITION_TYPE_BUY else "SELL",
                "volume": p.volume,
                "openPrice": p.price_open,
                "currentPrice": p.price_current,
                "sl": p.sl,
                "tp": p.tp,
                "profit": p.profit,
                "magic": p.magic,
                "comment": p.comment,
            }
            for p in positions
        ],
    }


async def bridge_loop():
    if not mt5.initialize():
        raise RuntimeError(f"MT5 initialize() failed: {mt5.last_error()}")
    mt5.symbol_select(SYMBOL, True)
    print(f"AegisMT5 Bridge connected to MT5 terminal. Streaming {SYMBOL} -> {DASHBOARD_WS_URL}")

    async with websockets.connect(DASHBOARD_WS_URL) as ws:
        await ws.send(json.dumps({"type": "bridge_hello", "symbol": SYMBOL, "accountType": ACCOUNT_TYPE}))

        async def receiver():
            async for raw in ws:
                cmd = json.loads(raw)
                action = cmd.get("action")
                if action == "OPEN_ORDER" and not kill_switch_triggered:
                    result = execute_signal(cmd)
                    await ws.send(json.dumps({"type": "exec_result", "result": result}))
                elif action in ("CLOSE_ALL", "KILL_SWITCH"):
                    close_all_managed_positions(SYMBOL)
                    await ws.send(json.dumps({"type": "exec_result", "result": {"ok": True, "action": action}}))

        recv_task = asyncio.create_task(receiver())
        try:
            while True:
                await ws.send(json.dumps(build_snapshot()))
                await asyncio.sleep(0.5)
        finally:
            recv_task.cancel()
            mt5.shutdown()


if __name__ == "__main__":
    asyncio.run(bridge_loop())
`;
}
