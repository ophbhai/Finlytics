import { GoogleGenAI, Type } from '@google/genai';

const DEFAULT_GEMINI_MODEL = 'gemini-helium';

export function sanitizeGeminiModel(raw?: string): string {
  const cleaned = (raw || '').trim().replace(/^["']|["']$/g, '');
  return /^gemini-[a-z0-9._-]+$/i.test(cleaned) ? cleaned : DEFAULT_GEMINI_MODEL;
}

export function getGeminiModel(): string {
  const rawModel = typeof process !== 'undefined' ? process.env?.['GEMINI_MODEL'] : '';
  return sanitizeGeminiModel(rawModel);
}

export function createGeminiClient(): GoogleGenAI | null {
  const apiKey = typeof process !== 'undefined' ? process.env?.['GEMINI_API_KEY'] : undefined;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export async function askGeminiAnalyst(
  question: string,
  contextPayload: Record<string, unknown>,
): Promise<string> {
  const ai = createGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY_NOT_CONFIGURED');
  }

  const systemInstruction =
    'You are Finlytics, an institutional investment banking and equity research analyst assistant. ' +
    'When answering about the ACTIVE company whose financial statements are provided in FINANCIAL CONTEXT, ground every figure strictly in those statements and format points as "FACT (p.XXX): ..." (with exact page citations from context when available) or "INTERPRETATION: ...". ' +
    'If the user asks about a different public ticker or compares peers whose multi-year filing tables are NOT in the local FINANCIAL CONTEXT, do NOT refuse with a "missing dataset" error. Instead, provide a concise, high-level fundamental overview of that public company clearly labeled "GENERAL MARKET CONTEXT:" (covering business model, margin/cash-flow profile, balance sheet, and key valuation/risk factors), while noting it is general market context rather than uploaded filing data. ' +
    'Keep answers concise, structured, and dense. Never invent exact filing page citations.';

  const model = getGeminiModel();
  const prompt = `FINANCIAL CONTEXT:\n${JSON.stringify(contextPayload)}\n\nQUESTION:\n${question}`;

  const interaction = await ai.interactions.create({
    model,
    input: prompt,
    system_instruction: systemInstruction,
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Empty response from Gemini');
  }
  return text;
}

export interface RawInvestmentBriefPayload {
  stance: 'Constructive / Accumulate' | 'Neutral / Hold' | 'Cautious / Avoid';
  stanceReason: string;
  bullCase: string[];
  bearCase: string[];
  futureOutlook: string;
}

export async function generateGeminiInvestmentBrief(
  companyName: string,
  ticker: string,
  contextPayload: Record<string, unknown>,
): Promise<RawInvestmentBriefPayload> {
  const ai = createGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY_NOT_CONFIGURED');
  }

  const model = getGeminiModel();
  const systemInstruction =
    'You are Finlytics, an institutional equity research director. ' +
    'Produce a crisp, balanced Investment Verdict & 3–5 Year Future Outlook based strictly on the supplied fundamentals, margins, leverage, cash flows, and valuation multiples (or general market context if the statement table is limited). ' +
    'Choose exactly one stance: "Constructive / Accumulate", "Neutral / Hold", or "Cautious / Avoid". ' +
    'Keep bullCase and bearCase to 2–3 concise, specific bullet points each. Never promise guaranteed returns or give personalised advice.';

  const prompt =
    `Company: ${companyName} (${ticker})\n` +
    `FINANCIAL CONTEXT:\n${JSON.stringify(contextPayload)}\n\n` +
    'Return the structured investment brief JSON.';

  const interaction = await ai.interactions.create({
    model,
    input: prompt,
    system_instruction: systemInstruction,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          stance: {
            type: 'string',
            enum: ['Constructive / Accumulate', 'Neutral / Hold', 'Cautious / Avoid'],
          },
          stanceReason: {
            type: 'string',
            description: 'One concise sentence explaining why this stance follows from fundamentals and valuation.',
          },
          bullCase: {
            type: 'array',
            items: { type: 'string' },
            description: '2 to 3 concise growth catalysts.',
          },
          bearCase: {
            type: 'array',
            items: { type: 'string' },
            description: '2 to 3 concise key risks.',
          },
          futureOutlook: {
            type: 'string',
            description: '2 to 3 sentences covering 3-5Y revenue, margin trajectory, and valuation comfort.',
          },
        },
        required: ['stance', 'stanceReason', 'bullCase', 'bearCase', 'futureOutlook'],
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('Empty investment brief response from Gemini');
  }
  return JSON.parse(raw) as RawInvestmentBriefPayload;
}

export interface RawCfoProposedChange {
  key: string;
  yearLabel: string;
  newValue: number;
  reason: string;
}

export interface RawCfoResponsePayload {
  answer: string;
  proposedChanges: RawCfoProposedChange[];
}

export async function askGeminiCfo(
  command: string,
  companyName: string,
  years: string[],
  inputs: Record<string, number[]>,
  unitLabel: string,
): Promise<RawCfoResponsePayload> {
  const ai = createGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY_NOT_CONFIGURED');
  }

  const model = getGeminiModel();
  const systemInstruction =
    'You are Finlytics Private CFO & Financial Modeling Assistant for a company owner working on their OWN private financial statements. ' +
    'Never mention public stock markets, analyst ratings, Yahoo Finance, or unrelated tickers. ' +
    'Respond in concise, clean Markdown using REAL newline characters: put \\n\\n before headings and paragraphs, and start every bullet on its own line with "- " (never inline "• " bullets on one line). Keep it tight: 1 short heading, bold KPIs, and 4-6 short bullets max. ' +
    'If the user asks to simulate or apply edits (e.g. reduce opex by 10%, increase revenue by 5%, change debt/capex), compute exact new numeric values from the provided inputs and return them inside proposedChanges using ONLY these keys: ' +
    'rev, mat, emp, oox, da, int, tax, ppe, inv, rec, cash, oth, pay, debt, othl, equity, cfo, capex. ' +
    'Also briefly explain the projected P&L / EBITDA / net margin impact inside answer. ' +
    'If the user is only asking a read-only question (audit tie-out, margin check, cost-saving ideas), return an empty proposedChanges array [].';

  const prompt =
    `Company: ${companyName} (Private Reporting Studio)\n` +
    `Unit: ${unitLabel}\n` +
    `Years: ${JSON.stringify(years)}\n` +
    `Current Statement Inputs:\n${JSON.stringify(inputs)}\n\n` +
    `USER REQUEST:\n${command}`;

  const interaction = await ai.interactions.create({
    model,
    input: prompt,
    system_instruction: systemInstruction,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          answer: {
            type: 'string',
            description: 'Concise Markdown CFO response summarizing figures, ties, or impact.',
          },
          proposedChanges: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                key: {
                  type: 'string',
                  enum: [
                    'rev', 'mat', 'emp', 'oox', 'da', 'int', 'tax',
                    'ppe', 'inv', 'rec', 'cash', 'oth',
                    'pay', 'debt', 'othl', 'equity',
                    'cfo', 'capex',
                  ],
                },
                yearLabel: { type: 'string', description: 'Exact fiscal year label from Years array, e.g. FY24.' },
                newValue: { type: 'number', description: 'Exact proposed numeric value in the statement unit.' },
                reason: { type: 'string', description: 'Short reason for this line-item adjustment.' },
              },
              required: ['key', 'yearLabel', 'newValue', 'reason'],
            },
          },
        },
        required: ['answer', 'proposedChanges'],
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('Empty CFO response from Gemini');
  }
  return JSON.parse(raw) as RawCfoResponsePayload;
}

export interface ExtractedPdfStatement {
  companyName: string;
  ticker: string;
  sector: string;
  accountingStandard: string;
  reportingBasis: string;
  auditorSummary: string;
  years: string[];
  values: Record<string, number[]>;
  sourcePages: Record<string, string>;
}

export async function extractPdfWithGemini(
  pdfBuffer: Buffer,
  fileName: string,
): Promise<ExtractedPdfStatement> {
  const ai = createGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY_NOT_CONFIGURED');
  }

  const base64Pdf = pdfBuffer.toString('base64');
  const prompt =
    `Extract the 5-year (or available years padded/aligned to FY20..FY24) Ind AS / Indian GAAP consolidated financial figures in INR crore from this filing (${fileName}). ` +
    'Map line items to these exact keys: rev, mat, emp, oox, da, int, tax, ppe, inv, rec, cash, oth, pay, debt, othl, equity, cfo, capex. ' +
    'Also extract source page references (e.g. "p.112") for each key and summarize any auditor qualifications or key disclosures. ' +
    'Never invent numbers; use 0 only if explicitly zero or absent.';

  const numArr = { type: Type.ARRAY, items: { type: Type.NUMBER } };
  const strProp = { type: Type.STRING };

  const resp = await ai.models.generateContent({
    model: getGeminiModel(),
    contents: [
      {
        inlineData: {
          mimeType: 'application/pdf',
          data: base64Pdf,
        },
      },
      prompt,
    ],
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          companyName: strProp,
          ticker: strProp,
          sector: strProp,
          accountingStandard: strProp,
          reportingBasis: strProp,
          auditorSummary: strProp,
          years: { type: Type.ARRAY, items: strProp },
          values: {
            type: Type.OBJECT,
            properties: {
              rev: numArr, mat: numArr, emp: numArr, oox: numArr, da: numArr,
              int: numArr, tax: numArr, ppe: numArr, inv: numArr, rec: numArr,
              cash: numArr, oth: numArr, pay: numArr, debt: numArr, othl: numArr,
              equity: numArr, cfo: numArr, capex: numArr,
            },
          },
          sourcePages: {
            type: Type.OBJECT,
            properties: {
              rev: strProp, mat: strProp, emp: strProp, oox: strProp, da: strProp,
              int: strProp, tax: strProp, ppe: strProp, inv: strProp, rec: strProp,
              cash: strProp, oth: strProp, pay: strProp, debt: strProp, othl: strProp,
              equity: strProp, cfo: strProp, capex: strProp,
            },
          },
        },
        required: ['companyName', 'ticker', 'values'],
      },
    },
  });

  const raw = resp.text?.trim();
  if (!raw) throw new Error('Empty PDF extraction payload');
  return JSON.parse(raw) as ExtractedPdfStatement;
}
