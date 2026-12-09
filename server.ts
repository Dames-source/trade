import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

interface BridgeState {
  connected: boolean;
  lastSeenAt: number | null;
  symbol: string | null;
  accountType: string | null;
  telemetry: unknown | null;
}

const bridgeState: BridgeState = {
  connected: false,
  lastSeenAt: null,
  symbol: null,
  accountType: null,
  telemetry: null,
};

let activeBridgeSocket: WebSocket | null = null;
const dashboardClients = new Set<WebSocket>();

function broadcastToDashboards(payload: unknown) {
  const raw = JSON.stringify(payload);
  for (const client of dashboardClients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(raw);
    }
  }
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Bridge status endpoint
  app.get('/api/bridge/status', (_req, res) => {
    res.json({
      connected: bridgeState.connected,
      lastSeenAt: bridgeState.lastSeenAt,
      symbol: bridgeState.symbol,
      accountType: bridgeState.accountType,
      telemetry: bridgeState.telemetry,
    });
  });

  // Route command from web dashboard to local Python MT5 bridge
  app.post('/api/bridge/command', (req, res) => {
    if (!activeBridgeSocket || activeBridgeSocket.readyState !== WebSocket.OPEN) {
      res.status(409).json({
        error: 'Python MT5 bridge is not connected. Running in local terminal simulator mode.',
      });
      return;
    }
    activeBridgeSocket.send(JSON.stringify(req.body));
    res.json({ sent: true });
  });

  // Gemini AI Market Regime Analyzer
  app.post('/api/regime/analyze', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured in the server environment. Configure it in Settings > Secrets to enable AI Market Regime analysis.',
      });
      return;
    }

    const { symbol, timeframe, candles, metrics } = req.body ?? {};
    if (!symbol || !Array.isArray(candles) || candles.length < 10) {
      res.status(400).json({
        error: 'Invalid market snapshot payload. Provide symbol and at least 10 recent candles.',
      });
      return;
    }

    const recentSlice = candles.slice(-30).map((c: { time: number; open: number; high: number; low: number; close: number; volume: number }) => ({
      t: new Date(c.time * 1000).toISOString().slice(11, 16),
      o: c.open,
      h: c.high,
      l: c.low,
      c: c.close,
      v: c.volume,
    }));

    const prompt = [
      `Analyze the live market microstructure for ${symbol} on ${timeframe} timeframe.`,
      `Quantitative indicators: ADX(14)=${metrics?.adx ?? 'N/A'}, ATR_Ratio=${metrics?.atrRatio ?? 'N/A'}, BB_Width_Pct=${metrics?.bbWidthPct ?? 'N/A'}, HTF_Bias=${metrics?.trendBias ?? 'NEUTRAL'}.`,
      `Recent 30 OHLCV bars (UTC): ${JSON.stringify(recentSlice)}`,
      `Classify the current regime strictly as one of: "Strong Trend", "Ranging", or "Erratic Chop".`,
      `Select which modular strategies should be active from: ["ema_adx", "smc_fvg", "bb_rsi", "session_breakout"].`,
      `Set pauseEntries=true ONLY if regime is "Erratic Chop" with unpredictable whipsaw risk.`,
      `Keep summary concise (max 2 sentences) grounded in the candle highs/lows, ADX, and volatility expansion.`,
    ].join('\n');

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are an institutional quantitative FX and commodities market regime analyst. Output precise, objective market classifications without hype.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              regime: {
                type: Type.STRING,
                enum: ['Strong Trend', 'Ranging', 'Erratic Chop'],
                description: 'Classified market regime.',
              },
              confidence: {
                type: Type.INTEGER,
                description: 'Confidence percentage from 50 to 99.',
              },
              summary: {
                type: Type.STRING,
                description: 'Concise 1-2 sentence structural thesis.',
              },
              recommendedStrategies: {
                type: Type.ARRAY,
                items: {
                  type: Type.STRING,
                  enum: ['ema_adx', 'smc_fvg', 'bb_rsi', 'session_breakout'],
                },
                description: 'Optimal strategy IDs for this regime.',
              },
              pauseEntries: {
                type: Type.BOOLEAN,
                description: 'Whether new entries should be paused due to erratic chop.',
              },
            },
            required: ['regime', 'confidence', 'summary', 'recommendedStrategies', 'pauseEntries'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({
        regime: parsed.regime ?? 'Ranging',
        confidence: Number(parsed.confidence ?? 75),
        source: 'Gemini AI',
        summary: parsed.summary ?? 'Regime evaluated from recent OHLCV structure.',
        recommendedStrategies: Array.isArray(parsed.recommendedStrategies)
          ? parsed.recommendedStrategies
          : [],
        pauseEntries: Boolean(parsed.pauseEntries),
        metrics: {
          adx: Number(metrics?.adx ?? 0),
          atrRatio: Number(metrics?.atrRatio ?? 1),
          bbWidthPct: Number(metrics?.bbWidthPct ?? 0),
          trendBias: metrics?.trendBias ?? 'NEUTRAL',
        },
        analyzedAt: Date.now(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to analyze market regime with Gemini API.';
      res.status(502).json({ error: message });
    }
  });

  const server = http.createServer(app);

  // WebSocket Server handling Python MT5 bridge and Dashboard listeners
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url ?? '/', `http://${request.headers.host}`).pathname;
    if (pathname === '/ws/mt5-bridge' || pathname === '/ws/dashboard') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request, pathname);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', (ws: WebSocket, _req: http.IncomingMessage, pathname: string) => {
    if (pathname === '/ws/mt5-bridge') {
      activeBridgeSocket = ws;
      bridgeState.connected = true;
      bridgeState.lastSeenAt = Date.now();
      broadcastToDashboards({ type: 'bridge_status', connected: true });

      ws.on('message', (data) => {
        try {
          const msg = JSON.parse(data.toString());
          bridgeState.lastSeenAt = Date.now();
          if (msg.type === 'bridge_hello') {
            bridgeState.symbol = msg.symbol ?? null;
            bridgeState.accountType = msg.accountType ?? null;
          } else if (msg.type === 'mt5_telemetry') {
            bridgeState.telemetry = msg;
            broadcastToDashboards(msg);
          } else if (msg.type === 'exec_result') {
            broadcastToDashboards(msg);
          }
        } catch {
          // Ignore malformed JSON frames
        }
      });

      ws.on('close', () => {
        if (activeBridgeSocket === ws) {
          activeBridgeSocket = null;
          bridgeState.connected = false;
          broadcastToDashboards({ type: 'bridge_status', connected: false });
        }
      });
    } else if (pathname === '/ws/dashboard') {
      dashboardClients.add(ws);
      ws.send(
        JSON.stringify({
          type: 'bridge_status',
          connected: bridgeState.connected,
          telemetry: bridgeState.telemetry,
        })
      );

      ws.on('message', (data) => {
        if (activeBridgeSocket && activeBridgeSocket.readyState === WebSocket.OPEN) {
          activeBridgeSocket.send(data.toString());
        }
      });

      ws.on('close', () => {
        dashboardClients.delete(ws);
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`AegisMT5 Command Center listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
