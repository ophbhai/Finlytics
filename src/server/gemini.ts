import { GoogleGenAI } from '@google/genai';

export function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env['GEMINI_API_KEY'];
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
    'You are FinSight AI, an investment banking and equity research analyst assistant. ' +
    'Answer ONLY from the provided company financial statements, ratios, page references, forecasts, and DCF figures. ' +
    'Format every point explicitly as either "FACT (p.XXX): ..." with exact page citations from the context, or "INTERPRETATION: ...". ' +
    'If the provided data cannot answer a question (for example, qualitative notes not yet parsed), state clearly what is missing without inventing numbers. Keep answers concise and dense.';

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    system_instruction: systemInstruction,
    input: `FINANCIAL CONTEXT:\n${JSON.stringify(contextPayload)}\n\nQUESTION:\n${question}`,
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Empty response from Gemini');
  }
  return text;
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
    'Map line items to these exact keys: rev (Revenue from operations), mat (Raw materials & consumables), emp (Employee benefits), oox (Other operating expenses), ' +
    'da (Depreciation & amortisation), int (Finance costs), tax (Tax expense), ppe (Property plant & equipment), inv (Inventories), rec (Trade receivables), ' +
    'cash (Cash & equivalents), oth (Other assets), pay (Trade payables), debt (Total borrowings), othl (Other liabilities), equity (Total equity), ' +
    'cfo (Cash from operations), capex (Capital expenditure). ' +
    'Also extract source page references (e.g. "p.112") for each key and summarize any auditor qualifications or key disclosures. ' +
    'Never invent numbers; use 0 only if explicitly zero or absent.';

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    input: [
      {
        type: 'document',
        mime_type: 'application/pdf',
        data: base64Pdf,
      },
      {
        type: 'text',
        text: prompt,
      },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          companyName: { type: 'string' },
          ticker: { type: 'string' },
          sector: { type: 'string' },
          accountingStandard: { type: 'string' },
          reportingBasis: { type: 'string' },
          auditorSummary: { type: 'string' },
          years: { type: 'array', items: { type: 'string' } },
          values: {
            type: 'object',
            properties: {
              rev: { type: 'array', items: { type: 'number' } },
              mat: { type: 'array', items: { type: 'number' } },
              emp: { type: 'array', items: { type: 'number' } },
              oox: { type: 'array', items: { type: 'number' } },
              da: { type: 'array', items: { type: 'number' } },
              int: { type: 'array', items: { type: 'number' } },
              tax: { type: 'array', items: { type: 'number' } },
              ppe: { type: 'array', items: { type: 'number' } },
              inv: { type: 'array', items: { type: 'number' } },
              rec: { type: 'array', items: { type: 'number' } },
              cash: { type: 'array', items: { type: 'number' } },
              oth: { type: 'array', items: { type: 'number' } },
              pay: { type: 'array', items: { type: 'number' } },
              debt: { type: 'array', items: { type: 'number' } },
              othl: { type: 'array', items: { type: 'number' } },
              equity: { type: 'array', items: { type: 'number' } },
              cfo: { type: 'array', items: { type: 'number' } },
              capex: { type: 'array', items: { type: 'number' } },
            },
          },
          sourcePages: {
            type: 'object',
            properties: {
              rev: { type: 'string' },
              mat: { type: 'string' },
              emp: { type: 'string' },
              oox: { type: 'string' },
              da: { type: 'string' },
              int: { type: 'string' },
              tax: { type: 'string' },
              ppe: { type: 'string' },
              inv: { type: 'string' },
              rec: { type: 'string' },
              cash: { type: 'string' },
              oth: { type: 'string' },
              pay: { type: 'string' },
              debt: { type: 'string' },
              othl: { type: 'string' },
              equity: { type: 'string' },
              cfo: { type: 'string' },
              capex: { type: 'string' },
            },
          },
        },
        required: ['companyName', 'ticker', 'values'],
      },
    },
    store: false,
  });

  const raw = interaction.output_text?.trim();
  if (!raw) throw new Error('Empty PDF extraction payload');
  return JSON.parse(raw) as ExtractedPdfStatement;
}
