export type InvestmentStance =
  | 'Constructive / Accumulate'
  | 'Neutral / Hold'
  | 'Cautious / Avoid';

export interface InvestmentBrief {
  ticker: string;
  companyName: string;
  stance: InvestmentStance;
  stanceReason: string;
  bullCase: string[];
  bearCase: string[];
  futureOutlook: string;
  generatedAt: string;
  source: string;
  disclaimer: string;
}

export const BRIEF_DISCLAIMER =
  'AI-generated research for informational and educational purposes only — not personalised investment advice or a solicitation to buy or sell securities.';

export function buildBriefCacheKey(ticker: string, scenario = 'base'): string {
  const cleanTicker = ticker.trim().toUpperCase().replace(/\.(NS|BO)$/i, '') || 'UNKNOWN';
  const cleanScenario = scenario.trim().toLowerCase() || 'base';
  return `${cleanTicker}::${cleanScenario}`;
}

export function normalizeStance(raw?: string): InvestmentStance {
  const s = (raw || '').toLowerCase();
  if (s.includes('cautious') || s.includes('avoid') || s.includes('sell') || s.includes('underperform') || s.includes('bear')) {
    return 'Cautious / Avoid';
  }
  if (s.includes('constructive') || s.includes('accumulate') || s.includes('buy') || s.includes('outperform') || s.includes('bull')) {
    return 'Constructive / Accumulate';
  }
  return 'Neutral / Hold';
}

export function getStanceTone(stance: InvestmentStance): {
  bg: string;
  border: string;
  text: string;
  dot: string;
} {
  if (stance === 'Constructive / Accumulate') {
    return {
      bg: 'rgba(16, 185, 129, 0.13)',
      border: 'rgba(16, 185, 129, 0.42)',
      text: '#34d399',
      dot: '#10b981',
    };
  }
  if (stance === 'Cautious / Avoid') {
    return {
      bg: 'rgba(248, 113, 113, 0.13)',
      border: 'rgba(248, 113, 113, 0.42)',
      text: '#f87171',
      dot: '#ef4444',
    };
  }
  return {
    bg: 'rgba(245, 158, 11, 0.13)',
    border: 'rgba(245, 158, 11, 0.42)',
    text: '#fbbf24',
    dot: '#f59e0b',
  };
}

export function clampBullets(input: unknown, max = 3): string[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean)
    .slice(0, max);
}

export function normalizeInvestmentBrief(
  raw: Record<string, unknown>,
  meta: { ticker: string; companyName: string; source: string },
): InvestmentBrief {
  const stance = normalizeStance(typeof raw['stance'] === 'string' ? raw['stance'] : undefined);
  const stanceReason =
    typeof raw['stanceReason'] === 'string' && raw['stanceReason'].trim()
      ? raw['stanceReason'].trim()
      : 'Based on latest reported margins, leverage, cash conversion, and DCF/valuation multiples.';
  const bullCase = clampBullets(raw['bullCase'], 3);
  const bearCase = clampBullets(raw['bearCase'], 3);
  const futureOutlook =
    typeof raw['futureOutlook'] === 'string' && raw['futureOutlook'].trim()
      ? raw['futureOutlook'].trim()
      : 'Monitor revenue durability, operating leverage, and valuation sensitivity across base, bull, and bear scenarios.';

  return {
    ticker: meta.ticker,
    companyName: meta.companyName,
    stance,
    stanceReason,
    bullCase,
    bearCase,
    futureOutlook,
    generatedAt: new Date().toISOString(),
    source: meta.source,
    disclaimer: BRIEF_DISCLAIMER,
  };
}

export function formatBriefForCopilotChat(brief: InvestmentBrief): string {
  const bulls = brief.bullCase.map((b) => `• ${b}`).join('\n');
  const bears = brief.bearCase.map((r) => `• ${r}`).join('\n');
  return [
    `Investment Verdict · ${brief.companyName} (${brief.ticker})`,
    `Stance: ${brief.stance} — ${brief.stanceReason}`,
    bulls ? `\nBull Case:\n${bulls}` : '',
    bears ? `\nBear Case:\n${bears}` : '',
    `\n3–5Y Outlook:\n${brief.futureOutlook}`,
    `\n${brief.disclaimer}`,
  ]
    .filter(Boolean)
    .join('\n');
}
