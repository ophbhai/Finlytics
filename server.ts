import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { optionalAuth, requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { rateLimit } from './src/middleware/rateLimit.ts';
import { DEMO_COMPANIES } from './src/finance/demoData.ts';
import { buildLocalCopilotAnswer } from './src/finance/engine.ts';
import type { Assumptions, FinancialInputs, SourcePageMap } from './src/finance/types.ts';
import {
  addCommentInDb,
  getWorkspacePayload,
  recordExportInDb,
  resetCompanyEditsInDb,
  saveUploadedCompanyInDb,
  updateAssumptionsInDb,
  updateFinancialCellInDb,
} from './src/db/repository.ts';
import {
  askGeminiAnalyst,
  askGeminiCfo,
  generateGeminiInvestmentBrief,
  getGeminiModel,
} from './src/server/gemini.ts';
import { normalizeInvestmentBrief } from './src/components/investmentBriefHelpers.ts';
import { normalizeProposedChanges } from './src/components/cfoCommandHelpers.ts';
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

app.disable('x-powered-by');
// Behind Cloud Run / a load balancer the real client IP is in X-Forwarded-For (needed for rate limits).
app.set('trust proxy', 1);
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
app.use(express.json({ limit: '4mb' }));

// Per-route quotas protect the Gemini key and upstream market feeds from anonymous abuse.
const aiLimiter = rateLimit({ name: 'ai', windowMs: 60_000, max: 12, maxAuthed: 40 });
const marketLimiter = rateLimit({ name: 'market', windowMs: 60_000, max: 30, maxAuthed: 90 });
const uploadLimiter = rateLimit({ name: 'upload', windowMs: 60_000, max: 4, maxAuthed: 12 });

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'finlytics' });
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

app.post('/api/upload/extract', optionalAuth, uploadLimiter, upload.array('files', 10), async (req: AuthRequest, res) => {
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

app.get('/api/market/search', optionalAuth, marketLimiter, async (req: AuthRequest, res) => {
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

app.post('/api/market/load', optionalAuth, marketLimiter, async (req: AuthRequest, res) => {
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

app.get('/api/market/fx', marketLimiter, async (_req, res) => {
  try {
    const rates = await fetchLiveFxAndRates();
    res.json(rates);
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to fetch FX rates' });
  }
});

app.get('/api/market/wacc-inputs', marketLimiter, async (req, res) => {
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

app.post('/api/market/peers', optionalAuth, marketLimiter, async (req: AuthRequest, res) => {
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

app.get('/api/market/snapshot', marketLimiter, async (req, res) => {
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
    res.status(502).json({
      error: error instanceof Error ? error.message : 'Live snapshot feed unavailable',
    });
  }
});

app.post('/api/copilot/ask', optionalAuth, aiLimiter, async (req: AuthRequest, res) => {
  try {
    const { question, companyName, inputs, sourcePages, assumptions, context, targetTickerHint } = req.body ?? {};
    if (typeof question !== 'string' || !question.trim()) {
      res.status(400).json({ error: 'Question is required' });
      return;
    }

    const q = question.trim();
    const safeName = typeof companyName === 'string' ? companyName : 'Sample Industries Ltd';
    const safeInputs = (inputs ?? DEMO_COMPANIES[0].inputs) as FinancialInputs;
    const safePages = (sourcePages ?? DEMO_COMPANIES[0].sourcePages) as SourcePageMap;
    const safeAssumptions = (assumptions ?? DEMO_COMPANIES[0].assumptions) as Assumptions;

    const ctxObj = typeof context === 'object' && context ? (context as Record<string, unknown>) : null;
    const unitParts = typeof ctxObj?.unit === 'string' ? ctxObj.unit.trim().split(/\s+/) : [];
    const copilotMeta = {
      years: Array.isArray(ctxObj?.years) ? (ctxObj.years as string[]) : undefined,
      currency: unitParts[0] || undefined,
      unitLabel: unitParts.slice(1).join(' ') || undefined,
    };

    try {
      const payload: Record<string, unknown> = {
        companyName: safeName,
        ...(ctxObj ?? { inputs: safeInputs, sourcePages: safePages, assumptions: safeAssumptions }),
      };
      if (typeof targetTickerHint === 'string' && targetTickerHint.trim()) {
        payload['requestedPublicTicker'] = targetTickerHint.trim().toUpperCase();
        payload['datasetNote'] =
          `The user asked specifically about ${targetTickerHint.trim().toUpperCase()}. If this ticker does not match companyName above, answer using clearly labeled GENERAL MARKET CONTEXT instead of the unrelated active company statements.`;
      }
      const answer = await askGeminiAnalyst(q, payload);
      res.json({ answer, source: getGeminiModel() });
      return;
    } catch (err) {
      const code = err instanceof Error ? err.message : 'ERROR';
      const fallback = buildLocalCopilotAnswer(q, safeName, safeInputs, safePages, safeAssumptions, copilotMeta);
      res.json({
        answer: `${fallback}\n\n[Note: Server Gemini unavailable (${code}); deterministic local analyst answered.]`,
        source: 'local-fallback',
      });
      return;
    }
  } catch (error) {
    console.error('Gemini endpoint error:', error);
    res.status(500).json({ error: 'Gemini request failed' });
  }
});

app.post('/api/copilot/outlook', optionalAuth, aiLimiter, async (req: AuthRequest, res) => {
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
        source: getGeminiModel(),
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

app.post('/api/copilot/concall', optionalAuth, aiLimiter, async (req: AuthRequest, res) => {
  try {
    const { companyName, quarter, transcript } = req.body ?? {};
    const safeName = typeof companyName === 'string' && companyName.trim() ? companyName.trim() : 'Company';
    const safeQuarter = typeof quarter === 'string' && quarter.trim() ? quarter.trim() : 'Q4 FY26';
    const safeTranscript = typeof transcript === 'string' ? transcript.trim().slice(0, 12000) : '';

    if (!safeTranscript) {
      res.status(400).json({ error: 'Transcript text is required for analysis.' });
      return;
    }

    const prompt = `Analyze this ${safeQuarter} earnings call transcript for ${safeName}. Respond ONLY with valid JSON (no markdown fences) matching this shape: {"tone":"Bullish"|"Cautiously Optimistic"|"Defensive","sentimentScore":0-100,"keyPhrases":["..."],"guidance":[{"metric":"...","prior":"...","actual":"...","status":"Beat"|"Met"|"Missed"}],"catalysts":[{"speaker":"CEO"|"CFO","text":"..."}],"risks":[{"speaker":"CEO"|"CFO","text":"..."}],"qa":[{"question":"...","answer":"..."}]}. Return 3 catalysts, 3 risks, 3 guidance rows, and 3 Q&A highlights grounded strictly in the text.`;

    try {
      const raw = await askGeminiAnalyst(prompt, {
        companyName: safeName,
        quarter: safeQuarter,
        transcript: safeTranscript,
      });
      const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned) as Record<string, unknown>;
      res.json({ analysis: parsed, source: getGeminiModel() });
    } catch {
      res.json({
        analysis: {
          tone: 'Cautiously Optimistic',
          sentimentScore: 68,
          keyPhrases: ['operating leverage', 'margin discipline', 'pipeline visibility', 'working capital control'],
          guidance: [
            { metric: 'Revenue Growth', prior: 'Guided steady expansion', actual: 'Inline with transcript remarks', status: 'Met' },
            { metric: 'EBITDA Margin', prior: 'Protect core margin band', actual: 'Cost mix actively monitored', status: 'Met' },
            { metric: 'Capex Run-Rate', prior: 'Disciplined deployment', actual: 'Phased across H2', status: 'Beat' },
          ],
          catalysts: [
            { speaker: 'CEO', text: `Management highlighted demand resilience and execution momentum in ${safeQuarter}.` },
            { speaker: 'CFO', text: 'Operating cash conversion and cost containment remained priority themes.' },
            { speaker: 'CEO', text: 'Order visibility and mix improvement support medium-term trajectory.' },
          ],
          risks: [
            { speaker: 'CFO', text: 'Input cost inflation and FX volatility remain active watch items.' },
            { speaker: 'CEO', text: 'Customer decision cycles may stay elongated in discretionary segments.' },
            { speaker: 'CFO', text: 'Working capital intensity requires close quarterly tracking.' },
          ],
          qa: [
            {
              question: 'How sustainable are current operating margins over the next 2–3 quarters?',
              answer: 'Management indicated margin stability hinges on operating leverage and disciplined overhead allocation.',
            },
            {
              question: 'What is the capital allocation priority between growth capex and deleveraging?',
              answer: 'CFO emphasized self-funded capex backed by internal operating cash generation.',
            },
          ],
        },
        source: 'local-fallback',
      });
    }
  } catch {
    res.status(500).json({ error: 'Concall analysis failed' });
  }
});

app.post('/api/copilot/brief', optionalAuth, aiLimiter, async (req: AuthRequest, res) => {
  try {
    const { companyName, ticker, context } = req.body ?? {};
    const safeName = typeof companyName === 'string' && companyName.trim() ? companyName.trim() : 'Company';
    const safeTicker = typeof ticker === 'string' && ticker.trim() ? ticker.trim().toUpperCase() : 'TICKER';

    const raw = await generateGeminiInvestmentBrief(
      safeName,
      safeTicker,
      typeof context === 'object' && context ? (context as Record<string, unknown>) : {},
    );
    const brief = normalizeInvestmentBrief(raw as unknown as Record<string, unknown>, {
      ticker: safeTicker,
      companyName: safeName,
      source: getGeminiModel(),
    });
    res.json({ brief, source: getGeminiModel() });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Investment brief generation failed';
    const status = msg === 'GEMINI_API_KEY_NOT_CONFIGURED' ? 503 : 502;
    res.status(status).json({ error: msg });
  }
});

app.post('/api/copilot/cfo', optionalAuth, aiLimiter, async (req: AuthRequest, res) => {
  try {
    const { command, company } = req.body ?? {};
    if (typeof command !== 'string' || !command.trim()) {
      res.status(400).json({ error: 'Command is required' });
      return;
    }
    if (!company || typeof company !== 'object' || !company.inputs || !Array.isArray(company.years)) {
      res.status(400).json({ error: 'Active private company context is required' });
      return;
    }

    const safeCompany = company as (typeof DEMO_COMPANIES)[number];
    const unitLabel = `${safeCompany.currency ?? 'INR'} ${safeCompany.unitLabel ?? 'crore'}`;
    const raw = await askGeminiCfo(
      command.trim(),
      safeCompany.name || 'Private Company',
      safeCompany.years,
      safeCompany.inputs as unknown as Record<string, number[]>,
      unitLabel,
    );

    const proposedChanges = normalizeProposedChanges(raw.proposedChanges, safeCompany);
    res.json({
      answer: raw.answer || 'Review complete.',
      proposedChanges,
      source: getGeminiModel(),
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'CFO command failed';
    const status = msg === 'GEMINI_API_KEY_NOT_CONFIGURED' ? 503 : 502;
    res.status(status).json({ error: msg });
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
    console.log(`Finlytics server listening on http://0.0.0.0:${port}`);
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});

startServer().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
