import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { optionalAuth, requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { DEMO_COMPANIES } from './src/finance/demoData.ts';
import { buildLocalCopilotAnswer } from './src/finance/engine.ts';
import type { Assumptions, FinancialInputs, SourcePageMap } from './src/finance/types.ts';
import {
  addCommentInDb,
  getDecryptedConnectorForUser,
  getWorkspacePayload,
  listAiConnectorsInDb,
  recordExportInDb,
  resetCompanyEditsInDb,
  saveUploadedCompanyInDb,
  updateAssumptionsInDb,
  updateFinancialCellInDb,
  upsertAiConnectorInDb,
} from './src/db/repository.ts';
import { askGeminiAnalyst } from './src/server/gemini.ts';
import { runIngestionPipeline } from './src/server/ingestion.ts';
import { MANDATORY_OUTLOOK_DISCLAIMER } from './src/finance/analytics.ts';
import {
  fetchLiveFxAndRates,
  fetchLivePeersForCompany,
  fetchLiveWaccInputs,
  fetchMarketSnapshot,
  fetchWebCompanyFinancials,
  searchListedCompanies,
  type MarketScope,
} from './src/server/marketSearch.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, files: 10 },
});

app.use(express.json({ limit: '4mb' }));

function isSafeExternalHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'finsight-ai' });
});

app.get('/api/demo/companies', (_req, res) => {
  res.json({ companies: DEMO_COMPANIES });
});

app.get('/api/workspace', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const displayName = (req.user!.name as string | undefined) ?? null;
    const payload = await getWorkspacePayload(uid, email, displayName);
    res.json(payload);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Failed to load workspace';
    res.status(500).json({ error: msg });
  }
});

app.patch('/api/companies/:id/cell', requireAuth, async (req: AuthRequest, res) => {
  try {
    const companyId = Number(req.params.id);
    const { fiscalYear, standardCode, value } = req.body ?? {};
    if (!Number.isInteger(companyId) || typeof fiscalYear !== 'string' || typeof standardCode !== 'string' || typeof value !== 'number' || !Number.isFinite(value)) {
      res.status(400).json({ error: 'Invalid cell update payload' });
      return;
    }
    const result = await updateFinancialCellInDb(req.user!.uid, companyId, fiscalYear, standardCode, value);
    res.json(result);
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN_OR_NOT_FOUND') {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to save cell edit' });
  }
});

app.post('/api/companies/:id/reset', requireAuth, async (req: AuthRequest, res) => {
  try {
    const companyId = Number(req.params.id);
    if (!Number.isInteger(companyId)) {
      res.status(400).json({ error: 'Invalid company id' });
      return;
    }
    await resetCompanyEditsInDb(req.user!.uid, companyId);
    res.json({ ok: true });
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN_OR_NOT_FOUND') {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to reset edits' });
  }
});

app.put('/api/companies/:id/assumptions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const companyId = Number(req.params.id);
    const { assumptions, inputs } = req.body ?? {};
    if (!Number.isInteger(companyId) || !assumptions || !inputs) {
      res.status(400).json({ error: 'Invalid assumptions payload' });
      return;
    }
    await updateAssumptionsInDb(req.user!.uid, companyId, assumptions as Assumptions, inputs as FinancialInputs);
    res.json({ ok: true });
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN_OR_NOT_FOUND') {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to save assumptions' });
  }
});

app.post('/api/companies/:id/comments', requireAuth, async (req: AuthRequest, res) => {
  try {
    const companyId = Number(req.params.id);
    const { targetRef, body } = req.body ?? {};
    if (!Number.isInteger(companyId) || typeof targetRef !== 'string' || typeof body !== 'string' || !body.trim()) {
      res.status(400).json({ error: 'Invalid comment payload' });
      return;
    }
    const comment = await addCommentInDb(req.user!.uid, companyId, targetRef, body.trim());
    res.json({ comment });
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN_OR_NOT_FOUND') {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to post comment' });
  }
});

app.post('/api/companies/:id/exports', requireAuth, async (req: AuthRequest, res) => {
  try {
    const companyId = Number(req.params.id);
    const { exportType, fileName } = req.body ?? {};
    if (!Number.isInteger(companyId) || typeof exportType !== 'string' || typeof fileName !== 'string') {
      res.status(400).json({ error: 'Invalid export log payload' });
      return;
    }
    const record = await recordExportInDb(req.user!.uid, companyId, exportType, fileName);
    res.json({ export: record });
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN_OR_NOT_FOUND') {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to record export' });
  }
});

app.post('/api/upload/extract', optionalAuth, upload.array('files', 10), async (req: AuthRequest, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  const sendEvent = (type: string, data: unknown) => {
    res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const uploadedFiles = (req.files as Express.Multer.File[] | undefined) ?? [];
    const result = await runIngestionPipeline(
      uploadedFiles.map((f) => ({
        originalname: f.originalname,
        mimetype: f.mimetype,
        buffer: f.buffer,
      })),
      (stage) => sendEvent('progress', stage),
    );

    if (req.user) {
      const dbId = await saveUploadedCompanyInDb(
        req.user.uid,
        req.user.email ?? '',
        result.company,
      );
      result.company.dbId = dbId;
      result.company.id = String(dbId);
    }

    sendEvent('complete', result);
    res.end();
  } catch (error) {
    console.error('Upload extraction error:', error);
    sendEvent('error', {
      error: error instanceof Error ? error.message : 'Extraction failed',
    });
    res.end();
  }
});

app.get('/api/market/search', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const q = String(req.query['q'] ?? '').trim();
    const rawMarket = String(req.query['market'] ?? 'ALL').toUpperCase();
    const market: MarketScope =
      rawMarket === 'IN' || rawMarket === 'US' ? rawMarket : 'ALL';

    if (q.length < 1 || q.length > 100) {
      res.status(400).json({ error: 'Search query must be between 1 and 100 characters' });
      return;
    }

    const result = await searchListedCompanies(q, market);
    res.json(result);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Market search failed';
    const status = msg === 'GEMINI_API_KEY_NOT_CONFIGURED' ? 503 : 500;
    res.status(status).json({ error: msg });
  }
});

app.post('/api/market/load', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const { query, ticker, symbol, name, sector, exchange, market, timeline } = req.body ?? {};
    const safeTicker = typeof ticker === 'string' ? ticker.trim() : '';
    const safeQuery = typeof query === 'string' ? query.trim() : '';
    if (!safeTicker && !safeQuery) {
      res.status(400).json({ error: 'Ticker or search query is required' });
      return;
    }

    const safeMarket: 'IN' | 'US' =
      String(market ?? '').toUpperCase() === 'US' ? 'US' : 'IN';

    const safeTimeline =
      timeline && typeof timeline === 'object'
        ? {
            preset: ['3Y', '5Y', '7Y', '10Y', 'MAX', 'custom'].includes(String(timeline.preset))
              ? timeline.preset
              : undefined,
            startYear:
              typeof timeline.startYear === 'number' && Number.isFinite(timeline.startYear)
                ? timeline.startYear
                : undefined,
            endYear:
              typeof timeline.endYear === 'number' && Number.isFinite(timeline.endYear)
                ? timeline.endYear
                : undefined,
          }
        : undefined;

    const company = await fetchWebCompanyFinancials({
      query: safeQuery || safeTicker,
      ticker: safeTicker || safeQuery.toUpperCase().slice(0, 10),
      symbol: typeof symbol === 'string' ? symbol.trim() : undefined,
      name: typeof name === 'string' ? name.trim() : undefined,
      sector: typeof sector === 'string' ? sector.trim() : undefined,
      exchange: typeof exchange === 'string' ? exchange.trim() : undefined,
      market: safeMarket,
      timeline: safeTimeline,
    });

    if (req.user) {
      const dbId = await saveUploadedCompanyInDb(
        req.user.uid,
        req.user.email ?? '',
        company,
      );
      company.dbId = dbId;
      company.id = String(dbId);
    }

    const yrsSpan =
      company.years.length >= 2
        ? `${company.years.length}-year (${company.years[0]}–${company.years[company.years.length - 1]})`
        : `${company.years.length}-year`;

    res.json({
      company,
      notice: `Loaded ${yrsSpan} audited statements for ${company.name} (${company.ticker} · ${company.exchange ?? company.market}) in ${company.currency} ${company.unitLabel} (${company.accountingStandard}).`,
    });
  } catch (error) {
    console.error('Market company load error:', error);
    const msg = error instanceof Error ? error.message : 'Failed to load company from web';
    const status = msg === 'GEMINI_API_KEY_NOT_CONFIGURED' ? 503 : 500;
    res.status(status).json({ error: msg });
  }
});

app.get('/api/market/fx', async (_req, res) => {
  try {
    const rates = await fetchLiveFxAndRates();
    res.json(rates);
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to fetch FX rates' });
  }
});

app.get('/api/market/wacc-inputs', async (req, res) => {
  try {
    const ticker = String(req.query.ticker ?? '').trim();
    const symbol = typeof req.query.symbol === 'string' ? req.query.symbol.trim() : undefined;
    const market = String(req.query.market ?? '').toUpperCase() === 'US' ? 'US' : 'IN';
    if (!ticker && !symbol) {
      res.status(400).json({ error: 'Ticker or symbol is required' });
      return;
    }
    const result = await fetchLiveWaccInputs({ ticker: ticker || symbol || '', symbol, market });
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to compute live WACC inputs' });
  }
});

app.post('/api/market/peers', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const { ticker, symbol, sector, market, maxPeers, includeCrossBorder, timeline } = req.body ?? {};
    const safeTicker = typeof ticker === 'string' ? ticker.trim() : '';
    if (!safeTicker) {
      res.status(400).json({ error: 'Ticker is required' });
      return;
    }
    const safeMarket = String(market ?? '').toUpperCase() === 'US' ? 'US' : 'IN';
    const result = await fetchLivePeersForCompany({
      ticker: safeTicker,
      symbol: typeof symbol === 'string' ? symbol.trim() : undefined,
      sector: typeof sector === 'string' ? sector.trim() : undefined,
      market: safeMarket,
      maxPeers: typeof maxPeers === 'number' ? maxPeers : 5,
      includeCrossBorder: typeof includeCrossBorder === 'boolean' ? includeCrossBorder : true,
      timeline: timeline && typeof timeline === 'object' ? timeline : undefined,
    });
    res.json(result);
  } catch (error) {
    console.error('Market peers fetch error:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to fetch peer companies' });
  }
});

app.get('/api/market/snapshot', async (req, res) => {
  try {
    const ticker = String(req.query['ticker'] ?? '').trim();
    const symbol = typeof req.query['symbol'] === 'string' ? req.query['symbol'].trim() : undefined;
    const market = String(req.query['market'] ?? '').toUpperCase() === 'US' ? 'US' : 'IN';
    const rawRange = String(req.query['range'] ?? '1M').toUpperCase();
    const range: '1D' | '1M' | '1Y' = rawRange === '1D' || rawRange === '1Y' ? rawRange : '1M';
    const fallbackPrice = Number(req.query['fallbackPrice']);

    if (!ticker && !symbol) {
      res.status(400).json({ error: 'Ticker or symbol is required' });
      return;
    }

    const snapshot = await fetchMarketSnapshot({
      ticker: ticker || symbol || '',
      symbol,
      market,
      range,
      fallbackPrice: Number.isFinite(fallbackPrice) && fallbackPrice > 0 ? fallbackPrice : undefined,
    });
    res.json(snapshot);
  } catch (error) {
    res.status(404).json({
      error: error instanceof Error ? error.message : 'Live snapshot feed unavailable',
    });
  }
});

app.get('/api/ai/connectors', requireAuth, async (req: AuthRequest, res) => {
  try {
    const connectors = await listAiConnectorsInDb(req.user!.uid, req.user!.email ?? '');
    res.json({ connectors });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load connectors' });
  }
});

app.post('/api/ai/connectors', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { provider, apiKey, customEndpoint, customModel } = req.body ?? {};
    if (typeof provider !== 'string' || typeof apiKey !== 'string' || !apiKey.trim()) {
      res.status(400).json({ error: 'Provider and API key are required' });
      return;
    }
    if (customEndpoint && !isSafeExternalHttpsUrl(String(customEndpoint))) {
      res.status(400).json({ error: 'Custom endpoint must be a public HTTPS URL' });
      return;
    }
    const saved = await upsertAiConnectorInDb(
      req.user!.uid,
      req.user!.email ?? '',
      provider,
      apiKey.trim(),
      customEndpoint ? String(customEndpoint).trim() : undefined,
      customModel ? String(customModel).trim() : undefined,
    );
    res.json({ ok: true, ...saved });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to save connector' });
  }
});

app.post('/api/copilot/ask', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const { question, provider = 'gemini', companyName, inputs, sourcePages, assumptions, context } = req.body ?? {};
    if (typeof question !== 'string' || !question.trim()) {
      res.status(400).json({ error: 'Question is required' });
      return;
    }

    const q = question.trim();
    const safeName = typeof companyName === 'string' ? companyName : 'Sample Industries Ltd';
    const safeInputs = (inputs ?? DEMO_COMPANIES[0].inputs) as FinancialInputs;
    const safePages = (sourcePages ?? DEMO_COMPANIES[0].sourcePages) as SourcePageMap;
    const safeAssumptions = (assumptions ?? DEMO_COMPANIES[0].assumptions) as Assumptions;

    // 1. Built-in Gemini (server-side @google/genai)
    if (provider === 'gemini') {
      try {
        const answer = await askGeminiAnalyst(q, {
          companyName: safeName,
          ...(typeof context === 'object' && context ? context : { inputs: safeInputs, sourcePages: safePages, assumptions: safeAssumptions }),
        });
        res.json({ answer, source: 'gemini-4-hydrogen' });
        return;
      } catch (err) {
        const code = err instanceof Error ? err.message : 'ERROR';
        const fallback = buildLocalCopilotAnswer(q, safeName, safeInputs, safePages, safeAssumptions);
        res.json({
          answer: `${fallback}\n\n[Note: Server Gemini unavailable (${code}); deterministic local analyst answered.]`,
          source: 'local-fallback',
        });
        return;
      }
    }

    // 2. External user-connected AI provider (OpenAI / Claude / Copilot / Custom OpenAI-compatible)
    if (req.user) {
      const creds = await getDecryptedConnectorForUser(req.user.uid, String(provider));
      if (creds) {
        try {
          const sysPrompt =
            `You are FinSight AI analyzing ${safeName}. Answer strictly from the provided JSON figures. ` +
            'Separate every claim into FACT (with page citation) or INTERPRETATION. Say if data cannot answer.';
          const userContent = `DATA:\n${JSON.stringify(context ?? { inputs: safeInputs, sourcePages: safePages })}\n\nQUESTION:\n${q}`;

          if (provider === 'claude') {
            const resp = await fetch('https://api.anthropic.com/v1/messages', {
              method: 'POST',
              headers: {
                'x-api-key': creds.apiKey,
                'anthropic-version': '2023-06-01',
                'content-type': 'application/json',
              },
              body: JSON.stringify({
                model: creds.customModel || 'claude-3-5-sonnet-latest',
                max_tokens: 700,
                system: sysPrompt,
                messages: [{ role: 'user', content: userContent }],
              }),
            });
            if (resp.ok) {
              const json = (await resp.json()) as { content?: Array<{ text?: string }> };
              const text = json.content?.[0]?.text;
              if (text) {
                res.json({ answer: text, source: 'claude-relay' });
                return;
              }
            }
          } else if (provider === 'gpt' || (provider === 'cus' && creds.customEndpoint && isSafeExternalHttpsUrl(creds.customEndpoint))) {
            const targetUrl =
              provider === 'gpt'
                ? 'https://api.openai.com/v1/chat/completions'
                : creds.customEndpoint!;
            const resp = await fetch(targetUrl, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${creds.apiKey}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                model: creds.customModel || 'gpt-4o-mini',
                messages: [
                  { role: 'system', content: sysPrompt },
                  { role: 'user', content: userContent },
                ],
              }),
            });
            if (resp.ok) {
              const json = (await resp.json()) as { choices?: Array<{ message?: { content?: string } }> };
              const text = json.choices?.[0]?.message?.content;
              if (text) {
                res.json({ answer: text, source: `${provider}-relay` });
                return;
              }
            }
          }
        } catch (relayErr) {
          console.error('External AI relay error:', relayErr);
        }
      }
    }

    // 3. Deterministic local fallback
    const fallback = buildLocalCopilotAnswer(q, safeName, safeInputs, safePages, safeAssumptions);
    res.json({
      answer: `${fallback}\n\n[Local deterministic analyst active — sign in and save a provider key in Copilot settings or switch to Gemini (built in) for open-ended reasoning.]`,
      source: 'local-fallback',
    });
  } catch (error) {
    console.error('Copilot endpoint error:', error);
    res.status(500).json({ error: 'Copilot request failed' });
  }
});

app.post('/api/copilot/outlook', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const { companyName, ticker, outlookContext } = req.body ?? {};
    const safeName = typeof companyName === 'string' && companyName.trim() ? companyName.trim() : 'Company';
    const safeTicker = typeof ticker === 'string' && ticker.trim() ? ticker.trim() : '';

    const prompt =
      `Provide a concise, strictly educational equity research commentary (3 short paragraphs: Thesis & Drivers, Risk Sensitivities, and Suitability) for ${safeName} (${safeTicker}) grounded in the supplied financial context. Do NOT give buy/sell instructions or personalised investment advice. End with the educational disclaimer.`;

    try {
      const text = await askGeminiAnalyst(prompt, {
        companyName: safeName,
        ticker: safeTicker,
        ...(typeof outlookContext === 'object' && outlookContext ? outlookContext : {}),
      });
      res.json({
        narrative: `${text}\n\n${MANDATORY_OUTLOOK_DISCLAIMER}`,
        source: 'gemini-4-hydrogen',
      });
    } catch {
      res.json({
        narrative: `Educational research synthesis for ${safeName} (${safeTicker}) is anchored directly to the verified multi-year statement inputs and DCF scenario bands shown above.\n\n${MANDATORY_OUTLOOK_DISCLAIMER}`,
        source: 'deterministic-fallback',
      });
    }
  } catch {
    res.status(500).json({ error: 'Outlook synthesis failed' });
  }
});

async function startServer() {
  const isProd = process.env['NODE_ENV'] === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env['PORT'] || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`FinSight AI server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
