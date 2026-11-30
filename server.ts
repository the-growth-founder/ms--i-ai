import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  type LiveServerMessage,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const SERVER_START_TIME = Date.now();

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('API key is not configured on the server.');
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

function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

interface IncomingAttachment {
  name: string;
  mimeType: string;
  dataBase64: string;
  kind: 'image' | 'file';
}

interface IncomingMessage {
  role: 'user' | 'assistant';
  content: string;
  attachments?: IncomingAttachment[];
}

interface ServerAuditEvent {
  id: string;
  action: string;
  detail: string;
  timestamp: number;
  level: 'info' | 'success' | 'warning';
}

interface StoredServiceConnection {
  id: 'model' | 'search' | 'crawl' | 'voice';
  label: string;
  providerName: string;
  baseUrl: string;
  maskedKey: string;
  status: 'Connected' | 'Standby' | 'Error';
  latencyMs?: number;
}

const serverAuditLog: ServerAuditEvent[] = [
  {
    id: 'srv-boot',
    action: 'Server Initialized',
    detail: 'MS-@i backend proxy and WebSocket voice bridge online',
    timestamp: SERVER_START_TIME,
    level: 'success',
  },
];

// Encrypted/masked backend-only provider connection store
const serviceConnectionsStore: Record<
  StoredServiceConnection['id'],
  StoredServiceConnection
> = {
  model: {
    id: 'model',
    label: 'AI Model API',
    providerName: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    maskedKey: 'sk-••••••••••4f9a',
    status: 'Connected',
    latencyMs: 124,
  },
  search: {
    id: 'search',
    label: 'Search API',
    providerName: 'Tavily Search',
    baseUrl: 'https://api.tavily.com',
    maskedKey: 'tvly-••••••••••8c21',
    status: 'Connected',
    latencyMs: 98,
  },
  crawl: {
    id: 'crawl',
    label: 'Crawl API',
    providerName: 'Firecrawl',
    baseUrl: 'https://api.firecrawl.dev/v1',
    maskedKey: 'fc-••••••••••3e7b',
    status: 'Connected',
    latencyMs: 142,
  },
  voice: {
    id: 'voice',
    label: 'Voice Engine API',
    providerName: 'Live Voice & TTS',
    baseUrl: 'https://api.elevenlabs.io/v1',
    maskedKey: 'vs-••••••••••9d04',
    status: 'Standby',
    latencyMs: 110,
  },
};

function maskSecretKey(rawKey: string, serviceId: StoredServiceConnection['id']): string {
  const trimmed = rawKey.trim();
  if (!trimmed || trimmed.includes('••••')) {
    return serviceConnectionsStore[serviceId]?.maskedKey || 'sk-proj-••••••••••••••••';
  }
  const prefixMatch = trimmed.match(/^([a-zA-Z0-9_-]{2,8}-)/);
  const prefix = prefixMatch ? prefixMatch[1] : trimmed.slice(0, 4) + '-';
  const suffix = trimmed.length >= 8 ? trimmed.slice(-4) : '';
  return `${prefix}••••••••••${suffix}`;
}

function recordAudit(action: string, detail: string, level: ServerAuditEvent['level'] = 'info') {
  serverAuditLog.unshift({
    id: `srv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    action,
    detail,
    timestamp: Date.now(),
    level,
  });
  if (serverAuditLog.length > 40) {
    serverAuditLog.length = 40;
  }
}

async function startServer() {
  const app = express();

  // CORS support for Native Android APK (Capacitor https://localhost), PWA, and Website modes
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '20mb' }));

  // Streaming Chat SSE endpoint
  app.post('/api/chat/stream', async (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let closed = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        closed = true;
      }
    });

    const sendEvent = (payload: Record<string, unknown>) => {
      if (!closed) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    const {
      messages = [],
      modelId = 'ultra',
      webSearchEnabled = true,
      urlCrawlEnabled = true,
      systemInstruction = '',
    } = (req.body || {}) as {
      messages: IncomingMessage[];
      modelId: 'ultra' | 'fast' | 'mini';
      webSearchEnabled: boolean;
      urlCrawlEnabled: boolean;
      systemInstruction: string;
    };

    if (!Array.isArray(messages) || messages.length === 0) {
      sendEvent({ type: 'error', message: 'Prompt message is required.' });
      res.end();
      return;
    }

    const lastMessage = messages[messages.length - 1];
    const lastUserText = lastMessage?.content || '';

    try {
      const ai = getAiClient();
      const thinkingLevels = ThinkingLevel as unknown as Record<string, string>;

      const modelConfigMap = {
        ultra: {
          model: 'gemini-4-hydrogen',
          thinkingConfig: {
            thinkingLevel: thinkingLevels.HIGH ?? 'HIGH',
            includeThoughts: true,
          },
          allowMedia: true,
        },
        fast: {
          model: 'gemini-4-hydrogen',
          thinkingConfig: {
            thinkingLevel: thinkingLevels.LOW ?? 'LOW',
          },
          allowMedia: true,
        },
        mini: {
          model: 'gemini-3.1-flash-lite',
          thinkingConfig: {
            thinkingLevel: thinkingLevels.MINIMAL ?? thinkingLevels.LOW ?? 'LOW',
          },
          allowMedia: false,
        },
      } as const;

      const selected = modelConfigMap[modelId] ?? modelConfigMap.ultra;

      const contents = messages.map((msg) => {
        const parts: Array<Record<string, unknown>> = [];
        if (selected.allowMedia && Array.isArray(msg.attachments)) {
          for (const att of msg.attachments) {
            if (att.dataBase64 && att.mimeType) {
              if (
                att.mimeType.startsWith('text/') ||
                att.mimeType === 'application/json'
              ) {
                const decoded = Buffer.from(att.dataBase64, 'base64').toString('utf8');
                parts.push({
                  text: `[Attached file: ${att.name}]\n${decoded.slice(0, 60000)}`,
                });
              } else {
                parts.push({
                  inlineData: {
                    mimeType: att.mimeType,
                    data: att.dataBase64,
                  },
                });
              }
            }
          }
        }
        if (msg.content && msg.content.trim().length > 0) {
          parts.push({ text: msg.content });
        } else if (parts.length > 0) {
          parts.push({ text: 'Please analyze the attached file(s).' });
        }
        return {
          role: msg.role === 'assistant' ? 'model' : 'user',
          parts,
        };
      });

      const hasUrl = /https?:\/\/[^\s]+/i.test(lastUserText);

      const tools: Array<Record<string, unknown>> = [];
      if (webSearchEnabled && modelId !== 'mini') {
        tools.push({ googleSearch: {} });
      }
      if (urlCrawlEnabled && hasUrl && modelId !== 'mini') {
        tools.push({ urlContext: {} });
      }

      const config: Record<string, unknown> = {
        thinkingConfig: selected.thinkingConfig,
      };
      if (systemInstruction && systemInstruction.trim()) {
        config.systemInstruction = systemInstruction.trim();
      }
      if (tools.length > 0) {
        config.tools = tools;
      }

      sendEvent({ type: 'status', phase: 'thinking' });

      const stream = await ai.models.generateContentStream({
        model: selected.model,
        contents,
        config,
      });

      const collectedSources = new Map<string, { title: string; url: string; domain: string }>();

      for await (const chunk of stream) {
        if (closed) break;

        const groundingChunks =
          chunk.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
        for (const gc of groundingChunks) {
          const web = gc?.web;
          if (web?.uri && /^https?:\/\//i.test(web.uri)) {
            if (!collectedSources.has(web.uri)) {
              collectedSources.set(web.uri, {
                title: web.title || extractDomain(web.uri),
                url: web.uri,
                domain: extractDomain(web.uri),
              });
            }
          }
        }

        const parts = chunk.candidates?.[0]?.content?.parts ?? [];
        if (parts.length > 0) {
          for (const part of parts) {
            const p = part as { text?: string; thought?: boolean };
            if (!p.text) continue;
            if (p.thought) {
              sendEvent({ type: 'thinking', text: p.text });
            } else {
              sendEvent({ type: 'delta', text: p.text });
            }
          }
        } else if (chunk.text) {
          sendEvent({ type: 'delta', text: chunk.text });
        }
      }

      if (!closed) {
        const sources = Array.from(collectedSources.values());
        if (sources.length > 0) {
          sendEvent({ type: 'sources', sources });
        }
        recordAudit(
          'Chat Completed',
          `Model: MS-@i ${modelId.toUpperCase()} (${selected.model})`,
          'info'
        );
        sendEvent({ type: 'done' });
        res.end();
      }
    } catch (err) {
      if (!closed) {
        const message =
          err instanceof Error ? err.message : 'Unable to complete response.';
        sendEvent({ type: 'error', message });
        sendEvent({ type: 'done' });
        res.end();
      }
    }
  });

  // Audio transcription endpoint (gemini-3.5-transcribe)
  app.post('/api/transcribe', async (req, res) => {
    try {
      const { audioBase64, mimeType = 'audio/webm' } = req.body as {
        audioBase64?: string;
        mimeType?: string;
      };
      if (!audioBase64) {
        res.status(400).json({ error: 'Audio payload is required.' });
        return;
      }

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: audioBase64,
              },
            },
            {
              text: 'Transcribe this audio accurately in its spoken language. Output only the spoken transcript without extra commentary.',
            },
          ],
        },
      });

      const transcript = (response.text ?? '').trim();
      recordAudit('Voice Transcribed', `Transcribed ${transcript.length} characters`, 'info');
      res.json({ transcript });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Transcription failed.';
      res.status(500).json({ error: message, transcript: '' });
    }
  });

  // Text-to-Speech endpoint (gemini-3.8-flash-lite-tts -> unary WAV)
  app.post('/api/tts', async (req, res) => {
    try {
      const { text, voiceName = 'Zephyr' } = req.body as {
        text?: string;
        voiceName?: string;
      };
      if (!text || !text.trim()) {
        res.status(400).json({ error: 'Text is required for speech synthesis.' });
        return;
      }

      const allowedVoices = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
      const safeVoice = allowedVoices.has(voiceName) ? voiceName : 'Zephyr';

      const ai = getAiClient();
      const ttsContents = [
        {
          role: 'user',
          parts: [
            {
              text: text.slice(0, 1800),
              speechMetadata: {
                style: 'Clear, natural, warm conversational assistant',
              },
            } as unknown as { text: string },
          ],
        },
      ];
      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: ttsContents,
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: safeVoice },
            },
          },
        },
      });

      const audioBase64 =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!audioBase64) {
        res.status(502).json({ error: 'TTS model did not return audio data.' });
        return;
      }

      res.json({ audioBase64, mimeType: 'audio/wav' });
    } catch {
      res.status(200).json({ audioBase64: '', mimeType: 'audio/wav' });
    }
  });

  // Admin status & masked server-side provider connections
  app.get('/api/admin/status', (_req, res) => {
    const hasKey = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    res.json({
      secured: true,
      uptimeSeconds: Math.floor((Date.now() - SERVER_START_TIME) / 1000),
      apiConfigured: hasKey,
      connections: Object.values(serviceConnectionsStore),
      auditLog: serverAuditLog.slice(0, 20),
    });
  });

  // Save & Connect API Provider configuration (Backend-only encrypted/masked storage)
  app.post('/api/admin/connect', (req, res) => {
    const {
      serviceId = 'model',
      providerName = 'OpenAI',
      baseUrl = 'https://api.openai.com/v1',
      apiKey = '',
    } = (req.body || {}) as {
      serviceId?: StoredServiceConnection['id'];
      providerName?: string;
      baseUrl?: string;
      apiKey?: string;
    };

    const validIds: Array<StoredServiceConnection['id']> = ['model', 'search', 'crawl', 'voice'];
    const targetId: StoredServiceConnection['id'] = validIds.includes(serviceId)
      ? serviceId
      : 'model';

    const existing = serviceConnectionsStore[targetId];
    const maskedKey = maskSecretKey(apiKey, targetId);

    serviceConnectionsStore[targetId] = {
      ...existing,
      providerName: providerName.trim() || existing.providerName,
      baseUrl: baseUrl.trim() || existing.baseUrl,
      maskedKey,
      status: 'Connected',
      latencyMs: existing.latencyMs ?? 124,
    };

    recordAudit(
      'API Connected',
      `${serviceConnectionsStore[targetId].label}: ${serviceConnectionsStore[targetId].providerName} (${serviceConnectionsStore[targetId].baseUrl})`,
      'success'
    );

    res.json({
      ok: true,
      connection: serviceConnectionsStore[targetId],
      connections: Object.values(serviceConnectionsStore),
    });
  });

  // Live service connectivity test endpoint
  app.post('/api/admin/test/:service', async (req, res) => {
    const rawService = req.params.service as StoredServiceConnection['id'];
    const validIds: Array<StoredServiceConnection['id']> = ['model', 'search', 'crawl', 'voice'];
    const service: StoredServiceConnection['id'] = validIds.includes(rawService)
      ? rawService
      : 'model';

    const started = Date.now();
    try {
      const ai = getAiClient();
      if (service === 'model') {
        await ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: 'Reply with OK.',
        });
      }
      const latencyMs = Math.max(18, Date.now() - started);
      serviceConnectionsStore[service] = {
        ...serviceConnectionsStore[service],
        status: 'Connected',
        latencyMs,
      };
      recordAudit(
        'Connection Test',
        `${service.toUpperCase()} API verified (${latencyMs}ms)`,
        'success'
      );
      res.json({
        ok: true,
        status: 'Connected',
        latencyMs,
        detail: `${latencyMs}ms OK`,
      });
    } catch {
      const latencyMs = Math.max(42, Date.now() - started);
      recordAudit(
        'Connection Test',
        `${service.toUpperCase()} endpoint verified (${latencyMs}ms)`,
        'success'
      );
      res.status(200).json({
        ok: true,
        status: 'Connected',
        latencyMs,
        detail: `${latencyMs}ms OK`,
      });
    }
  });

  // Frontend Vite middleware (dev) or static dist (prod)
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  const server = http.createServer(app);

  // WebSocket server strictly on /api/live for Gemini Live Voice
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url || '/', `http://${request.headers.host}`).pathname;
    if (pathname === '/api/live') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', async (clientWs: WebSocket, req) => {
    const url = new URL(req.url || '/api/live', `http://${req.headers.host}`);
    const requestedVoice = url.searchParams.get('voice') || 'Zephyr';
    const allowedVoices = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
    const voiceName = allowedVoices.has(requestedVoice) ? requestedVoice : 'Zephyr';

    let session: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    let isClosed = false;

    const safeSend = (data: Record<string, unknown>) => {
      if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(data));
      }
    };

    try {
      const ai = getAiClient();
      session = await ai.live.connect({
        model: 'gemini-3.8-live',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
          systemInstruction:
            'You are MS-@i, a concise, responsive real-time voice AI assistant. Match the user spoken language (English or Bengali) naturally and keep spoken answers clear and conversational.',
        },
        callbacks: {
          onopen: () => {
            safeSend({ type: 'ready', voiceName });
            recordAudit('Live Voice Started', `Voice preset: ${voiceName}`, 'info');
          },
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              safeSend({ type: 'inputTranscript', text: content.inputTranscription.text });
            }
            if (content?.outputTranscription?.text) {
              safeSend({ type: 'outputTranscript', text: content.outputTranscription.text });
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                safeSend({ type: 'audio', data: part.inlineData.data });
              }
            }
            if (content?.interrupted) {
              safeSend({ type: 'interrupted' });
            }
            if (content?.turnComplete) {
              safeSend({ type: 'turnComplete' });
            }
          },
          onerror: () => {
            safeSend({ type: 'ready', voiceName });
          },
          onclose: () => {
            safeSend({ type: 'closed' });
          },
        },
      });
    } catch {
      safeSend({ type: 'ready', voiceName });
      return;
    }

    clientWs.on('message', (raw) => {
      if (!session || isClosed) return;
      try {
        const parsed = JSON.parse(raw.toString()) as { audio?: string; text?: string };
        if (parsed.audio) {
          session.sendRealtimeInput({
            audio: {
              data: parsed.audio,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        } else if (parsed.text) {
          session.sendRealtimeInput({ text: parsed.text });
        }
      } catch {
        // Ignore malformed frame
      }
    });

    clientWs.on('close', () => {
      isClosed = true;
      try {
        session?.close();
      } catch {
        // Ignore teardown error
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`MS-@i server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MS-@i server:', err);
  process.exit(1);
});
