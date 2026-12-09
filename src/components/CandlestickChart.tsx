import React, { useEffect, useRef, useState } from 'react';
import type {
  Candle,
  ChartOverlays,
  Position,
  SymbolCode,
  Timeframe,
} from '../types/trading';
import { SYMBOL_SPECS } from '../engine/risk';

interface CandlestickChartProps {
  symbol: SymbolCode;
  timeframe: Timeframe;
  candles: Candle[];
  overlays: ChartOverlays;
  positions: Position[];
}

export const CandlestickChart: React.FC<CandlestickChartProps> = ({
  symbol,
  timeframe,
  candles,
  overlays,
  positions,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [showEma, setShowEma] = useState(true);
  const [showBb, setShowBb] = useState(true);
  const [showSmc, setShowSmc] = useState(true);
  const [visibleBars, setVisibleBars] = useState(90);
  const [panOffset, setPanOffset] = useState(0);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [crosshairY, setCrosshairY] = useState<number | null>(null);

  const dragStateRef = useRef<{ dragging: boolean; startX: number; startOffset: number }>({
    dragging: false,
    startX: 0,
    startOffset: 0,
  });

  const spec = SYMBOL_SPECS[symbol];

  useEffect(() => {
    setPanOffset(0);
    setHoverIdx(null);
  }, [symbol, timeframe]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || candles.length === 0) return;

    const draw = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(320, Math.floor(rect.width));
      const height = Math.max(260, Math.floor(rect.height));
      const dpr = window.devicePixelRatio || 1;

      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);

      // Background
      ctx.fillStyle = '#0B101B';
      ctx.fillRect(0, 0, width, height);

      const padLeft = 12;
      const padRight = 76;
      const padTop = 18;
      const padBottom = 26;
      const plotW = Math.max(100, width - padLeft - padRight);
      const plotH = Math.max(100, height - padTop - padBottom);

      const total = candles.length;
      const count = Math.min(total, Math.max(30, visibleBars));
      const maxOffset = Math.max(0, total - count);
      const clampedOffset = Math.max(0, Math.min(maxOffset, panOffset));
      const endIdx = total - clampedOffset;
      const startIdx = Math.max(0, endIdx - count);
      const slice = candles.slice(startIdx, endIdx);

      // Determine price range
      let minP = Infinity;
      let maxP = -Infinity;
      for (let i = startIdx; i < endIdx; i++) {
        const c = candles[i];
        if (c.low < minP) minP = c.low;
        if (c.high > maxP) maxP = c.high;
        if (showBb) {
          const u = overlays.bbUpper[i];
          const l = overlays.bbLower[i];
          if (u !== null && u > maxP) maxP = u;
          if (l !== null && l < minP) minP = l;
        }
      }

      // Include active position SL/TP in visible price range if reasonably close
      const symbolPositions = positions.filter((p) => p.symbol === symbol);
      for (const p of symbolPositions) {
        if (Math.abs(p.openPrice - minP) < spec.atrTypical * 20) {
          minP = Math.min(minP, p.openPrice, p.sl > 0 ? p.sl : p.openPrice);
          maxP = Math.max(maxP, p.openPrice, p.tp > 0 ? p.tp : p.openPrice);
        }
      }

      const range = Math.max(spec.point * 20, maxP - minP);
      minP -= range * 0.08;
      maxP += range * 0.08;
      const totalRange = maxP - minP;

      const priceToY = (p: number) =>
        padTop + plotH - ((p - minP) / totalRange) * plotH;
      const yToPrice = (y: number) =>
        maxP - ((y - padTop) / plotH) * totalRange;

      // Grid lines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      const priceSteps = 5;
      ctx.font = '11px "JetBrains Mono", monospace';
      ctx.fillStyle = '#64748B';
      ctx.textAlign = 'left';

      for (let s = 0; s <= priceSteps; s++) {
        const p = minP + (totalRange * s) / priceSteps;
        const y = Math.round(priceToY(p)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(padLeft + plotW, y);
        ctx.stroke();
        ctx.fillText(p.toFixed(spec.digits), padLeft + plotW + 8, y + 3.5);
      }

      const barStep = plotW / Math.max(1, slice.length);
      const candleW = Math.max(2, Math.min(14, barStep * 0.66));

      // Asian Session Range Overlay
      if (showSmc && overlays.asianRange) {
        const yHigh = priceToY(overlays.asianRange.high);
        const yLow = priceToY(overlays.asianRange.low);
        ctx.fillStyle = 'rgba(245, 158, 11, 0.05)';
        ctx.fillRect(padLeft, yHigh, plotW, Math.max(2, yLow - yHigh));
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
        ctx.beginPath();
        ctx.moveTo(padLeft, yHigh);
        ctx.lineTo(padLeft + plotW, yHigh);
        ctx.moveTo(padLeft, yLow);
        ctx.lineTo(padLeft + plotW, yLow);
        ctx.stroke();
        ctx.restore();
      }

      // SMC Fair Value Gaps (FVG)
      if (showSmc) {
        for (const fvg of overlays.fvgs) {
          if (fvg.mitigated) continue;
          const relStart = fvg.startIndex - startIdx;
          if (relStart >= slice.length) continue;
          const xStart = Math.max(padLeft, padLeft + relStart * barStep);
          const yTop = priceToY(fvg.top);
          const yBot = priceToY(fvg.bottom);
          ctx.fillStyle =
            fvg.type === 'BULLISH'
              ? 'rgba(16, 185, 129, 0.12)'
              : 'rgba(244, 63, 94, 0.12)';
          ctx.fillRect(xStart, yTop, padLeft + plotW - xStart, Math.max(2, yBot - yTop));
        }
      }

      // Bollinger Bands
      if (showBb) {
        const drawLine = (arr: (number | null)[], color: string, dashed = false) => {
          ctx.save();
          ctx.strokeStyle = color;
          ctx.lineWidth = 1;
          if (dashed) ctx.setLineDash([3, 3]);
          ctx.beginPath();
          let started = false;
          for (let k = 0; k < slice.length; k++) {
            const val = arr[startIdx + k];
            if (val === null) continue;
            const x = padLeft + (k + 0.5) * barStep;
            const y = priceToY(val);
            if (!started) {
              ctx.moveTo(x, y);
              started = true;
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.stroke();
          ctx.restore();
        };
        drawLine(overlays.bbUpper, 'rgba(56, 189, 248, 0.45)');
        drawLine(overlays.bbMiddle, 'rgba(56, 189, 248, 0.25)', true);
        drawLine(overlays.bbLower, 'rgba(56, 189, 248, 0.45)');
      }

      // Candlesticks
      for (let k = 0; k < slice.length; k++) {
        const c = slice[k];
        const xCenter = padLeft + (k + 0.5) * barStep;
        const isBull = c.close >= c.open;
        const color = isBull ? '#10B981' : '#F43F5E';

        const yHigh = priceToY(c.high);
        const yLow = priceToY(c.low);
        const yOpen = priceToY(c.open);
        const yClose = priceToY(c.close);

        // Wick
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(Math.round(xCenter) + 0.5, yHigh);
        ctx.lineTo(Math.round(xCenter) + 0.5, yLow);
        ctx.stroke();

        // Body
        const bodyTop = Math.min(yOpen, yClose);
        const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
        ctx.fillStyle = color;
        ctx.fillRect(xCenter - candleW / 2, bodyTop, candleW, bodyH);
      }

      // EMA Ribbon (9 / 21 / 55)
      if (showEma) {
        const drawEma = (arr: (number | null)[], color: string, lineW: number) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = lineW;
          ctx.beginPath();
          let started = false;
          for (let k = 0; k < slice.length; k++) {
            const val = arr[startIdx + k];
            if (val === null) continue;
            const x = padLeft + (k + 0.5) * barStep;
            const y = priceToY(val);
            if (!started) {
              ctx.moveTo(x, y);
              started = true;
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.stroke();
        };
        drawEma(overlays.emaFast, '#F59E0B', 1.4);
        drawEma(overlays.emaMid, '#38BDF8', 1.4);
        drawEma(overlays.emaSlow, '#A78BFA', 1.5);
      }

      // Track occupied Y coordinates on right price axis to prevent badge overlaps
      const occupiedYs: number[] = [];
      const reserveLabelY = (desiredY: number): number => {
        let y = Math.max(padTop + 10, Math.min(padTop + plotH - 10, desiredY));
        for (let attempt = 0; attempt < 6; attempt++) {
          const conflict = occupiedYs.some((oy) => Math.abs(oy - y) < 18);
          if (!conflict) break;
          y = y + 18 <= padTop + plotH - 8 ? y + 18 : y - 18;
        }
        occupiedYs.push(y);
        return y;
      };

      const lastBar = slice[slice.length - 1];
      const activeBadges: { y: number; text: string; bg: string; fg: string }[] = [];

      // Open Position Overlays (Entry, SL, TP)
      for (const pos of symbolPositions) {
        const addLevel = (
          price: number,
          color: string,
          label: string,
          dashed: boolean
        ) => {
          if (price <= 0) return;
          const y = priceToY(price);
          if (y < padTop || y > padTop + plotH) return;
          ctx.save();
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.25;
          if (dashed) ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(padLeft, y);
          ctx.lineTo(padLeft + plotW, y);
          ctx.stroke();
          ctx.restore();

          ctx.fillStyle = color;
          ctx.font = '500 10px "JetBrains Mono", monospace';
          ctx.fillText(label, padLeft + 8, y - 4);

          activeBadges.push({
            y: reserveLabelY(y),
            text: price.toFixed(spec.digits),
            bg: color,
            fg: '#090D16',
          });
        };

        addLevel(
          pos.openPrice,
          '#38BDF8',
          `${pos.side} ${pos.volume.toFixed(2)} #${pos.ticket}`,
          false
        );
        if (pos.sl > 0) {
          addLevel(
            pos.sl,
            pos.breakEvenApplied ? '#F59E0B' : '#F43F5E',
            pos.breakEvenApplied ? 'BE / TRAIL SL' : 'STOP LOSS',
            true
          );
        }
        if (pos.tp > 0) {
          addLevel(pos.tp, '#10B981', 'TAKE PROFIT', true);
        }
      }

      // Current price line
      if (lastBar) {
        const yLast = priceToY(lastBar.close);
        const isUp = lastBar.close >= lastBar.open;
        const badgeColor = isUp ? '#10B981' : '#F43F5E';
        ctx.save();
        ctx.setLineDash([2, 3]);
        ctx.strokeStyle = badgeColor;
        ctx.beginPath();
        ctx.moveTo(padLeft, yLast);
        ctx.lineTo(padLeft + plotW, yLast);
        ctx.stroke();
        ctx.restore();

        activeBadges.push({
          y: reserveLabelY(yLast),
          text: lastBar.close.toFixed(spec.digits),
          bg: badgeColor,
          fg: '#090D16',
        });
      }

      // Draw axis badges after grid lines so they stay crisp, and mask overlapping grid labels
      for (const b of activeBadges) {
        ctx.fillStyle = b.bg;
        ctx.fillRect(padLeft + plotW + 2, b.y - 8, padRight - 4, 16);
        ctx.fillStyle = b.fg;
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText(b.text, padLeft + plotW + 6, b.y + 3.5);
      }

      // Time axis labels
      ctx.fillStyle = '#64748B';
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      const labelEvery = Math.max(1, Math.floor(slice.length / 6));
      for (let k = 0; k < slice.length; k += labelEvery) {
        const x = padLeft + (k + 0.5) * barStep;
        const dt = new Date(slice[k].time * 1000);
        const label = `${String(dt.getUTCHours()).padStart(2, '0')}:${String(
          dt.getUTCMinutes()
        ).padStart(2, '0')}`;
        ctx.fillText(label, x, height - 8);
      }

      // In-canvas OHLC HUD (top-left)
      const hudIdx = hoverIdx !== null && slice[hoverIdx] ? startIdx + hoverIdx : endIdx - 1;
      const hudBar = candles[hudIdx];
      if (hudBar) {
        ctx.font = '11px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        const ohlcText = `O ${hudBar.open.toFixed(spec.digits)}  H ${hudBar.high.toFixed(
          spec.digits
        )}  L ${hudBar.low.toFixed(spec.digits)}  C ${hudBar.close.toFixed(spec.digits)}`;
        ctx.fillStyle = 'rgba(11, 16, 27, 0.78)';
        ctx.fillRect(padLeft + 4, 4, ctx.measureText(ohlcText).width + 12, 18);
        ctx.fillStyle = hudBar.close >= hudBar.open ? '#34D399' : '#FB7185';
        ctx.fillText(ohlcText, padLeft + 10, 16);
      }

      // Hover Crosshair
      if (hoverIdx !== null && hoverIdx >= 0 && hoverIdx < slice.length) {
        const x = padLeft + (hoverIdx + 0.5) * barStep;
        ctx.save();
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.25)';
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(x, padTop);
        ctx.lineTo(x, padTop + plotH);
        if (crosshairY !== null && crosshairY >= padTop && crosshairY <= padTop + plotH) {
          ctx.moveTo(padLeft, crosshairY);
          ctx.lineTo(padLeft + plotW, crosshairY);
        }
        ctx.stroke();
        ctx.restore();

        if (crosshairY !== null && crosshairY >= padTop && crosshairY <= padTop + plotH) {
          const p = yToPrice(crosshairY);
          ctx.fillStyle = '#334155';
          ctx.fillRect(padLeft + plotW + 2, crosshairY - 8, padRight - 4, 16);
          ctx.fillStyle = '#F8FAFC';
          ctx.textAlign = 'left';
          ctx.font = '10px "JetBrains Mono", monospace';
          ctx.fillText(p.toFixed(spec.digits), padLeft + plotW + 6, crosshairY + 3);
        }
      }

      ctx.restore();
    };

    draw();

    const observer = new ResizeObserver(() => draw());
    observer.observe(container);
    return () => observer.disconnect();
  }, [
    candles,
    overlays,
    positions,
    symbol,
    spec,
    showEma,
    showBb,
    showSmc,
    visibleBars,
    panOffset,
    hoverIdx,
    crosshairY,
  ]);

  const total = candles.length;
  const count = Math.min(total, Math.max(30, visibleBars));
  const maxOffset = Math.max(0, total - count);
  const endIdx = total - Math.max(0, Math.min(maxOffset, panOffset));
  const startIdx = Math.max(0, endIdx - count);
  const inspectedBar =
    hoverIdx !== null && candles[startIdx + hoverIdx]
      ? candles[startIdx + hoverIdx]
      : candles[candles.length - 1];

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (dragStateRef.current.dragging) {
      const dx = e.clientX - dragStateRef.current.startX;
      const barStep = (rect.width - 88) / Math.max(1, count);
      const deltaBars = Math.round(dx / Math.max(3, barStep));
      setPanOffset(Math.max(0, Math.min(maxOffset, dragStateRef.current.startOffset + deltaBars)));
      return;
    }

    const plotW = Math.max(100, rect.width - 88);
    const relX = x - 12;
    if (relX >= 0 && relX <= plotW) {
      const idx = Math.min(count - 1, Math.max(0, Math.floor((relX / plotW) * count)));
      setHoverIdx(idx);
      setCrosshairY(y);
    } else {
      setHoverIdx(null);
      setCrosshairY(null);
    }
  };

  return (
    <div className="flex flex-col border border-slate-800 bg-[#0B101B] rounded-lg overflow-hidden">
      {/* Chart Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-800/80 bg-[#0E1422]">
        <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
          <span className="font-semibold text-slate-100 whitespace-nowrap">
            {symbol} · {timeframe}
          </span>
          <span className="text-slate-500 hidden sm:inline">
            HTF {overlays.htfBias}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowEma((v) => !v)}
            className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
              showEma
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            EMA 9/21/55
          </button>
          <button
            type="button"
            onClick={() => setShowBb((v) => !v)}
            className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
              showBb
                ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            BB 2.5 SD
          </button>
          <button
            type="button"
            onClick={() => setShowSmc((v) => !v)}
            className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
              showSmc
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            SMC FVG
          </button>
          <button
            type="button"
            onClick={() => {
              setVisibleBars(90);
              setPanOffset(0);
            }}
            className="px-2.5 py-1 text-xs font-medium rounded border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            Reset View
          </button>
        </div>
      </div>

      {/* Canvas Container */}
      <div ref={containerRef} className="relative w-full h-[360px] select-none">
        <canvas
          ref={canvasRef}
          data-testid="candlestick-chart-canvas"
          className="w-full h-full block cursor-crosshair"
          onMouseDown={(e) => {
            dragStateRef.current = {
              dragging: true,
              startX: e.clientX,
              startOffset: panOffset,
            };
          }}
          onMouseUp={() => {
            dragStateRef.current.dragging = false;
          }}
          onMouseLeave={() => {
            dragStateRef.current.dragging = false;
            setHoverIdx(null);
            setCrosshairY(null);
          }}
          onMouseMove={handleMouseMove}
          onWheel={(e) => {
            e.preventDefault();
            const delta = e.deltaY > 0 ? 10 : -10;
            setVisibleBars((prev) => Math.max(30, Math.min(200, prev + delta)));
          }}
        />
      </div>
    </div>
  );
};
