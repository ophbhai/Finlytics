import { useState } from 'react';
import {
  MANDATORY_OUTLOOK_DISCLAIMER,
  buildInvestorOutlook,
} from '../finance/analytics.ts';
import {
  formatNumber,
  formatPercent,
  getCurrencySymbol,
  getShortUnitLabel,
} from '../finance/engine.ts';
import {
  buildInvestorOutlookMarkdown,
  triggerBrowserDownload,
} from '../finance/exports.ts';
import type { CompanyProfile } from '../finance/types.ts';
import { fetchWithResilience, formatApiErrorMessage } from '../lib/apiClient.ts';
import { optionalAuthHeaders } from '../lib/firebase.ts';
import { CHART_PALETTE, MultiLineChart } from './Charts.tsx';

interface OutlookViewProps {
  company: CompanyProfile;
  onJumpToView?: (view: 'fc' | 'val' | 'risk' | 'redflags') => void;
}

export function OutlookView({ company, onJumpToView }: OutlookViewProps) {
  const outlook = buildInvestorOutlook(company);
  const sym = getCurrencySymbol(company.currency);
  const unitShort = getShortUnitLabel(company.unitLabel);

  const [aiNarrative, setAiNarrative] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const stanceStyles =
    outlook.stance === 'Favourable Fundamentals'
      ? 'border-[#1d4e3e] bg-[#0b1f18] text-[#6ee7b7]'
      : outlook.stance === 'Balanced / Watch Closely'
        ? 'border-white/[0.12] bg-[#111114] text-[#cbd5e1]'
        : 'border-[#6b2f2f] bg-[#1f0c0c] text-[#fca5a5]';

  async function handleGenerateAiNarrative() {
    if (aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const headers = await optionalAuthHeaders();
      const resp = await fetchWithResilience(
        '/api/copilot/outlook',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({
            companyName: company.name,
            ticker: company.ticker,
            outlookContext: {
              accountingStandard: company.accountingStandard,
              currency: company.currency,
              unitLabel: company.unitLabel,
              stance: outlook.stance,
              score: outlook.score,
              pros: outlook.pros,
              risks: outlook.risks,
              scenarios: outlook.scenarios,
            },
          }),
        },
        { timeoutMs: 35000, retries: 1 },
      );
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || 'Could not generate commentary');
      }
      setAiNarrative(json.narrative || null);
    } catch (err) {
      setAiError(formatApiErrorMessage(err, 'Unable to deepen thesis right now.'));
    } finally {
      setAiLoading(false);
    }
  }

  function handleExportOutlook() {
    const slug = company.ticker.replace(/[^A-Za-z0-9_-]/g, '');
    const md = buildInvestorOutlookMarkdown(company, aiNarrative);
    triggerBrowserDownload(`Finlytics_${slug}_Investor_Outlook.md`, md, 'text/markdown;charset=utf-8');
  }

  const baseSc = outlook.scenarios[1];
  const fc3Years = baseSc?.horizonYears ?? ['FY25', 'FY26', 'FY27'];

  return (
    <div className="space-y-3">
      {/* Persistent Non-Dismissible Top Disclaimer Banner */}
      <div
        role="note"
        aria-label="Mandatory educational outlook disclaimer"
        className="rounded-[6px] border border-white/[0.12] bg-[#0b0b0d] px-3.5 py-2.5 text-[11.5px] leading-relaxed text-[#cbd5e1]"
      >
        {MANDATORY_OUTLOOK_DISCLAIMER}
      </div>

      {/* Header + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2>AI Forecast & Investor Outlook</h2>
          <div className="text-xs text-[#8e8e9a] mt-0.5">
            {company.name} ({company.ticker}) · {company.accountingStandard} · {sym} {company.unitLabel}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            className="btn text-xs py-1 px-2.5"
            onClick={handleGenerateAiNarrative}
            disabled={aiLoading}
          >
            {aiLoading ? 'Synthesising AI Thesis…' : 'Deepen Thesis with AI'}
          </button>
          <button
            type="button"
            className="btn pri text-xs py-1 px-2.5"
            onClick={handleExportOutlook}
          >
            Export Outlook (.md)
          </button>
        </div>
      </div>

      {/* Educational Stance + Suitability Snapshot */}
      <div className="grid grid-cols-12 gap-2.5">
        <div className="panel col-span-12 lg:col-span-7">
          <div className="ph">
            AI Investment Thesis & Educational Stance
            <span className="num">Fundamental score: {outlook.score}/100</span>
          </div>
          <div className="pb space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`text-xs font-semibold px-2.5 py-1 rounded border ${stanceStyles}`}>
                {outlook.stance}
              </span>
              <span className="text-xs text-[#a1a1aa]">
                Educational fundamental classification (not buy/sell advice)
              </span>
            </div>

            <p className="text-[13px] text-white leading-relaxed m-0">
              {outlook.thesisHeadline}
            </p>

            {aiNarrative && (
              <div className="rounded-[5px] border border-white/[0.10] bg-[#050506] p-2.5 text-xs text-[#d4d4dc] whitespace-pre-wrap leading-relaxed">
                {aiNarrative}
              </div>
            )}
            {aiError && <div className="text-xs text-[#f87171]">{aiError}</div>}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <div className="rounded-[5px] border border-[#1d2b24] bg-[#0b0b0d] p-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6ee7b7] mb-1.5">
                  Key Fundamental Strengths (Pros)
                </div>
                <ul className="m-0 pl-4 space-y-1.5 text-xs text-[#e4e4e7]">
                  {outlook.pros.map((pro) => (
                    <li key={pro}>{pro}</li>
                  ))}
                </ul>
              </div>

              <div className="rounded-[5px] border border-[#2e2022] bg-[#130a0b] p-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#fca5a5] mb-1.5">
                  Key Risks & Diligence Points
                </div>
                <ul className="m-0 pl-4 space-y-1.5 text-xs text-[#e4e4e7]">
                  {outlook.risks.map((risk) => (
                    <li key={risk}>{risk}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>

        {/* Suitability Snapshot & Cross-Links */}
        <div className="panel col-span-12 lg:col-span-5 flex flex-col">
          <div className="ph">
            Suitability Snapshot
            <span>Strategy Fit</span>
          </div>
          <div className="pb flex-1 flex flex-col justify-between gap-3">
            <div className="space-y-2.5">
              <div className="rounded-[5px] border border-white/[0.12] bg-[#111114] p-3">
                <div className="text-[10.5px] uppercase tracking-wider text-[#9fb0ce]">
                  Investor Profile Match
                </div>
                <div className="text-[15px] font-semibold text-white mt-0.5">
                  {outlook.suitabilityTag}
                </div>
                <p className="text-xs text-[#cbd5e1] mt-1.5 m-0 leading-relaxed">
                  {outlook.suitabilityDescription}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-[5px] border border-[#1d1d24] bg-[#050506] p-2.5">
                  <div className="text-[10.5px] text-[#8e8e9a]">Current Spot Price</div>
                  <div className="num text-[15px] font-semibold text-white mt-0.5">
                    {sym}
                    {formatNumber(company.assumptions.px, company.currency)}
                  </div>
                </div>
                <div className="rounded-[5px] border border-[#1d1d24] bg-[#050506] p-2.5">
                  <div className="text-[10.5px] text-[#8e8e9a]">Base DCF Implied Range</div>
                  <div className="num text-[15px] font-semibold text-white mt-0.5">
                    {sym}
                    {formatNumber(outlook.scenarios[0].impliedPricePerShare, company.currency)} –{' '}
                    {sym}
                    {formatNumber(outlook.scenarios[2].impliedPricePerShare, company.currency)}
                  </div>
                </div>
              </div>
            </div>

            {onJumpToView && (
              <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#1d1d24]">
                <button
                  type="button"
                  className="btn text-[11px] py-1 px-2"
                  onClick={() => onJumpToView('fc')}
                >
                  Edit 5Y Forecast
                </button>
                <button
                  type="button"
                  className="btn text-[11px] py-1 px-2"
                  onClick={() => onJumpToView('val')}
                >
                  DCF & WACC
                </button>
                <button
                  type="button"
                  className="btn text-[11px] py-1 px-2"
                  onClick={() => onJumpToView('redflags')}
                >
                  Audit & Red Flags
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 1–3 Year Future Outlook Scenarios Table + Chart */}
      <div className="grid grid-cols-12 gap-2.5">
        <div className="panel col-span-12">
          <div className="ph">
            1–3 Year Scenario Outlook Matrix
            <span>
              {sym} {unitShort} · Implied DCF / Share
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="fs-table num text-xs">
              <thead>
                <tr>
                  <th>Scenario</th>
                  <th>Growth</th>
                  <th>Yr3 Margin</th>
                  <th>{fc3Years[0]} Rev</th>
                  <th>{fc3Years[2]} Rev</th>
                  <th>{fc3Years[2]} FCF</th>
                  <th>DCF / Share</th>
                </tr>
              </thead>
              <tbody>
                {outlook.scenarios.map((row) => (
                  <tr key={row.scenario} className={row.scenario === 'base' ? 'b' : ''}>
                    <td>{row.label}</td>
                    <td>{formatPercent(row.revGrowthPct)}</td>
                    <td>{formatPercent(row.ebitdaMarginYr3Pct)}</td>
                    <td>
                      {sym}
                      {formatNumber(row.yr1Rev, company.currency)}
                    </td>
                    <td>
                      {sym}
                      {formatNumber(row.yr3Rev, company.currency)}
                    </td>
                    <td>
                      {sym}
                      {formatNumber(row.yr3Fcf, company.currency)}
                    </td>
                    <td>
                      {sym}
                      {formatNumber(row.impliedPricePerShare, company.currency)}{' '}
                      <span className={row.upsidePct >= 0 ? 'up' : 'dn'}>
                        ({Number.isFinite(row.upsidePct)
                          ? `${row.upsidePct >= 0 ? '+' : ''}${row.upsidePct.toFixed(1)}%`
                          : '—'})
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel col-span-12">
          <div className="ph">
            3-Year Revenue Trajectory ({fc3Years[0]}–{fc3Years[2]})
            <span>{sym} {unitShort}</span>
          </div>
          <div className="pb">
            <MultiLineChart
              labels={fc3Years}
              zeroBase
              series={outlook.scenarios.map((row, idx) => ({
                name: row.label.replace(' (1–3Y)', ''),
                color: [CHART_PALETTE[4], CHART_PALETTE[0], CHART_PALETTE[1]][idx],
                values: [row.yr1Rev, row.yr2Rev, row.yr3Rev],
                dashed: row.scenario !== 'base',
              }))}
              ariaLabel="1 to 3 year revenue outlook scenarios"
            />
          </div>
        </div>
      </div>

      {/* Persistent Non-Dismissible Footer Disclaimer */}
      <footer className="rounded-[6px] border border-[#2a2a36] bg-[#08080c] px-3.5 py-2.5 text-[11px] text-[#a1a1aa]">
        {MANDATORY_OUTLOOK_DISCLAIMER}
      </footer>
    </div>
  );
}
