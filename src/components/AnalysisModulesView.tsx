import { useState } from 'react';
import { computeCommonSizeStatements } from '../finance/analytics.ts';
import {
  formatMultiple,
  formatNumber,
  formatPercent,
  getCurrencySymbol,
  getSeries,
  getShortUnitLabel,
  getValue,
} from '../finance/engine.ts';
import { HISTORICAL_YEARS, type CompanyProfile } from '../finance/types.ts';
import { CHART_PALETTE, MultiLineChart } from './Charts.tsx';

export function RatiosKpiView({ company }: { company: CompanyProfile }) {
  const years = company.years.length ? company.years : [...HISTORICAL_YEARS];
  const n = years.length - 1;

  const groups: Array<{
    title: string;
    rows: Array<{ label: string; key: string; mode: 'p' | 'x' }>;
  }> = [
    {
      title: 'Profitability & Return Ratios',
      rows: [
        { label: 'EBITDA margin', key: 'ebitdam', mode: 'p' },
        { label: 'EBIT margin', key: 'ebitm', mode: 'p' },
        { label: 'Net margin (PAT %)', key: 'patm', mode: 'p' },
        { label: 'Return on Equity (ROE)', key: 'roe', mode: 'p' },
        { label: 'Return on Capital Employed (ROCE)', key: 'roce', mode: 'p' },
        { label: 'FCF conversion of PAT', key: 'conv', mode: 'p' },
      ],
    },
    {
      title: 'Liquidity, Leverage & Efficiency',
      rows: [
        { label: 'Current ratio (proxy)', key: 'cr', mode: 'x' },
        { label: 'Quick ratio (proxy)', key: 'qr', mode: 'x' },
        { label: 'Debt / Equity', key: 'de', mode: 'x' },
        { label: 'Net debt / EBITDA', key: 'nd', mode: 'x' },
        { label: 'Interest coverage (EBIT / Int)', key: 'ic', mode: 'x' },
        { label: 'Asset turnover', key: 'at', mode: 'x' },
        { label: 'Inventory turnover', key: 'it', mode: 'x' },
      ],
    },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2>Ratios & KPIs</h2>
          <div className="text-xs text-[#8e8e9a] mt-0.5">
            {years.length}-year profitability, return on capital, liquidity, leverage, and turnover metrics for {company.name}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {[
          ['ROE (' + years[n] + ')', formatPercent(getValue(company.inputs, 'roe', n) * 100)],
          ['ROCE (' + years[n] + ')', formatPercent(getValue(company.inputs, 'roce', n) * 100)],
          ['Debt / Equity', formatMultiple(getValue(company.inputs, 'de', n))],
          ['Interest Cover', formatMultiple(getValue(company.inputs, 'ic', n))],
        ].map(([label, val]) => (
          <div key={label} className="panel pb">
            <div className="text-[11px] text-[#8e8e9a]">{label}</div>
            <div className="num text-[22px] font-semibold text-white mt-0.5">{val}</div>
          </div>
        ))}
      </div>

      <div className="panel">
        <div className="ph">
          Return & Margin Trajectory
          <span>% across {years[0]}–{years[n]}</span>
        </div>
        <div className="pb">
          <MultiLineChart
            labels={years}
            series={[
              {
                name: 'EBITDA Margin %',
                color: CHART_PALETTE[0],
                values: getSeries(company.inputs, 'ebitdam', years.length).map((v) => v * 100),
              },
              {
                name: 'ROE %',
                color: CHART_PALETTE[1],
                values: getSeries(company.inputs, 'roe', years.length).map((v) => v * 100),
              },
              {
                name: 'ROCE %',
                color: CHART_PALETTE[3],
                values: getSeries(company.inputs, 'roce', years.length).map((v) => v * 100),
              },
            ]}
            ariaLabel="Multi-year ROE, ROCE, and EBITDA margin trajectory"
          />
        </div>
      </div>

      {groups.map((grp) => (
        <div key={grp.title} className="panel">
          <div className="ph">{grp.title}</div>
          <div className="overflow-x-auto">
            <table className="fs-table num">
              <thead>
                <tr>
                  <th>Ratio / Metric</th>
                  {years.map((y) => (
                    <th key={y}>{y}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grp.rows.map((r) => (
                  <tr key={r.key}>
                    <td>{r.label}</td>
                    {years.map((y, idx) => {
                      const val = getValue(company.inputs, r.key as never, idx);
                      return (
                        <td key={y}>
                          {r.mode === 'p' ? formatPercent(val * 100) : formatMultiple(val)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}

export function CommonSizeView({ company }: { company: CompanyProfile }) {
  const [stmtTab, setStmtTab] = useState<'is' | 'bs'>('is');
  const years = company.years.length ? company.years : [...HISTORICAL_YEARS];
  const { incomeStatement, balanceSheet } = computeCommonSizeStatements(company.inputs, years.length);
  const rows = stmtTab === 'is' ? incomeStatement : balanceSheet;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2>Common-Size & Structural Trend</h2>
          <div className="text-xs text-[#8e8e9a] mt-0.5">
            {stmtTab === 'is'
              ? 'Income Statement normalized as % of Revenue from operations'
              : 'Balance Sheet normalized as % of Total Assets'}
          </div>
        </div>
        <div className="seg" role="group" aria-label="Common-size statement toggle">
          <button
            type="button"
            className={`btn text-xs py-1 px-2.5 ${stmtTab === 'is' ? 'act' : ''}`}
            onClick={() => setStmtTab('is')}
          >
            Income Statement (% Rev)
          </button>
          <button
            type="button"
            className={`btn text-xs py-1 px-2.5 ${stmtTab === 'bs' ? 'act' : ''}`}
            onClick={() => setStmtTab('bs')}
          >
            Balance Sheet (% Assets)
          </button>
        </div>
      </div>

      <div className="panel">
        <div className="ph">
          {company.name} ({company.accountingStandard})
          <span>YoY Δ in basis points (bps)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="fs-table num">
            <thead>
              <tr>
                <th>Line Item</th>
                {years.map((y) => (
                  <th key={y}>{y}</th>
                ))}
                <th>YoY Δ (bps)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className={row.isBold ? 'b' : ''}>
                  <td>{row.label}</td>
                  {row.pctByYear.map((pct, i) => (
                    <td key={years[i]}>{formatPercent(pct)}</td>
                  ))}
                  <td
                    className={
                      row.yoyChangeBps === null
                        ? ''
                        : row.yoyChangeBps >= 0
                          ? 'up'
                          : 'dn'
                    }
                  >
                    {row.yoyChangeBps === null
                      ? '–'
                      : `${row.yoyChangeBps >= 0 ? '+' : ''}${row.yoyChangeBps} bps`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function SegmentBreakdownView({
  company,
  onAskCopilot,
}: {
  company: CompanyProfile;
  onAskCopilot: (q: string) => void;
}) {
  const years = company.years.length ? company.years : [...HISTORICAL_YEARS];
  const n = years.length - 1;
  const latestRev = getValue(company.inputs, 'rev', n);
  const sym = getCurrencySymbol(company.currency);
  const unitShort = getShortUnitLabel(company.unitLabel);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2>Segment & Geography Breakdown</h2>
          <div className="text-xs text-[#8e8e9a] mt-0.5">
            {company.name} · {company.accountingStandard === 'US GAAP' ? 'ASC 280 Segment Reporting' : 'Ind AS 108 Operating Segments'}
          </div>
        </div>
        <button
          type="button"
          className="btn pri text-xs py-1 px-2.5"
          onClick={() =>
            onAskCopilot(
              `Explain ${company.name}'s revenue segments, geographic mix, and margin structure from the uploaded filings.`,
            )
          }
        >
          Ask AI Analyst on Segments
        </button>
      </div>

      <div className="panel pb space-y-2">
        <div className="text-xs font-semibold text-white">
          Consolidated Baseline Loaded ({sym}{formatNumber(latestRev, company.currency)} {unitShort} in {years[n]})
        </div>
        <p className="text-xs text-[#a1a1aa] m-0 leading-relaxed">
          {company.isIllustrativeDemo
            ? 'Segment note: Primary consolidated revenue is active in this workspace. Upload annual report Notes to Accounts (PDF) or run an AI Analyst query to extract division-by-division revenue and EBIT splits.'
            : `Exchange XBRL summary feeds deliver consolidated totals first; primary ${company.market === 'US' ? 'SEC 10-K Note on Segment Information (ASC 280)' : 'Annual Report Ind AS 108 Segment Note'} PDFs are required for audited vertical-level splits.`}
        </p>
      </div>

      <div className="panel">
        <div className="ph">
          Cost Structure & Margin Attribution ({years[n]})
          <span>Consolidated vertical mix</span>
        </div>
        <div className="overflow-x-auto">
          <table className="fs-table num">
            <thead>
              <tr>
                <th>Revenue / Cost Layer</th>
                <th>{years[n]} Amount ({sym} {unitShort})</th>
                <th>% of Consolidated Revenue</th>
                <th>Source Citation</th>
              </tr>
            </thead>
            <tbody>
              {[
                ['Consolidated Revenue', getValue(company.inputs, 'rev', n), 100, company.sourcePages.rev ?? 'Consolidated P&L'],
                ['COGS / Raw Materials', getValue(company.inputs, 'mat', n), (getValue(company.inputs, 'mat', n) / latestRev) * 100, company.sourcePages.mat ?? 'Statement Note'],
                ['Employee Benefits', getValue(company.inputs, 'emp', n), (getValue(company.inputs, 'emp', n) / latestRev) * 100, company.sourcePages.emp ?? 'Statement Note'],
                ['Other Operating Expenses', getValue(company.inputs, 'oox', n), (getValue(company.inputs, 'oox', n) / latestRev) * 100, company.sourcePages.oox ?? 'Statement Note'],
                ['Operating EBITDA', getValue(company.inputs, 'ebitda', n), getValue(company.inputs, 'ebitdam', n) * 100, 'Computed'],
              ].map(([lbl, amt, pct, src]) => (
                <tr key={String(lbl)}>
                  <td>{lbl}</td>
                  <td>
                    {sym}
                    {formatNumber(Number(amt), company.currency)}
                  </td>
                  <td>{formatPercent(Number(pct))}</td>
                  <td className="text-[#8e8e9a]">{src}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function ShareholdingView({ company }: { company: CompanyProfile }) {
  const isUS = company.market === 'US' || company.currency === 'USD';
  const cleanTicker = company.ticker.replace(/\.(NS|BO)$/i, '').toUpperCase();
  const sym = getCurrencySymbol(company.currency);
  const marketCap = company.assumptions.px * company.assumptions.sh;

  return (
    <div className="space-y-3">
      <div>
        <h2>Shareholding & Capital Structure</h2>
        <div className="text-xs text-[#8e8e9a] mt-0.5">
          {isUS
            ? 'US SEC DEF 14A / 13F Institutional & Insider Ownership Framework'
            : 'India SEBI Reg. 31 Promoter, FII, DII & Public Shareholding Framework'}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        <div className="panel pb">
          <div className="text-[11px] text-[#8e8e9a]">Diluted Shares Outstanding</div>
          <div className="num text-[20px] font-semibold text-white mt-0.5">
            {company.assumptions.sh.toFixed(2)} {company.unitLabel}
          </div>
        </div>
        <div className="panel pb">
          <div className="text-[11px] text-[#8e8e9a]">Implied Market Capitalization</div>
          <div className="num text-[20px] font-semibold text-white mt-0.5">
            {sym}
            {formatNumber(marketCap, company.currency)} {getShortUnitLabel(company.unitLabel)}
          </div>
        </div>
        <div className="panel pb">
          <div className="text-[11px] text-[#8e8e9a]">Governance Jurisdiction</div>
          <div className="text-[16px] font-semibold text-white mt-1">
            {isUS ? 'SEC · NYSE / NASDAQ' : 'SEBI · NSE / BSE'}
          </div>
        </div>
      </div>

      <div className="panel pb space-y-2.5">
        <div className="text-xs font-semibold text-white">
          {isUS
            ? 'Institutional & Insider Disclosure Categories (US)'
            : 'Shareholding Pattern Verification Checklist (India)'}
        </div>
        <p className="text-xs text-[#a1a1aa] m-0 leading-relaxed">
          {isUS
            ? `Financial statement feeds report diluted share count (${company.assumptions.sh.toFixed(1)}M). Verify beneficial ownership (>5% holders, Form 13F institutional concentration, and executive Form 4 insider holdings) directly in ${cleanTicker}'s latest DEF 14A Proxy Statement.`
            : `Financial statement feeds capture diluted share count (${company.assumptions.sh.toFixed(1)} cr). Review quarterly SEBI Regulation 31 shareholding filings on NSE/BSE for Promoter holding %, Promoter Pledge %, FII/FPI vs Domestic Mutual Fund (DII) flows, and public float.`}
        </p>

        {!company.isIllustrativeDemo && (
          <div className="flex flex-wrap gap-2 pt-1">
            <a
              href={
                isUS
                  ? `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&company=${encodeURIComponent(cleanTicker)}&type=DEF+14A`
                  : `https://www.nseindia.com/get-quotes/equity?symbol=${encodeURIComponent(cleanTicker)}`
              }
              target="_blank"
              rel="noopener noreferrer"
              className="btn text-xs py-1 px-2.5"
            >
              {isUS ? 'Open SEC DEF 14A Filings ↗' : 'Open NSE Shareholding Disclosure ↗'}
            </a>
          </div>
        )}
      </div>
    </div>
  );
}

export function EarningsConcallView({
  company,
  onAskCopilot,
}: {
  company: CompanyProfile;
  onAskCopilot: (q: string) => void;
}) {
  const prompts = [
    `Summarise the last ${company.years.length} years of ${company.name} revenue growth and margin trajectory.`,
    `What caused changes in ${company.name}'s operating expenses and EBITDA margins?`,
    `Explain ${company.name}'s debt position, interest cover, and capital expenditure intensity.`,
    `What are the key audit and earnings-quality risks in ${company.name}'s statements?`,
  ];

  return (
    <div className="space-y-3">
      <div>
        <h2>Earnings & Concall Notes</h2>
        <div className="text-xs text-[#8e8e9a] mt-0.5">
          Guidance tracking, earnings transcript diligence & direct filing Q&A for {company.name}
        </div>
      </div>

      <div className="panel pb space-y-2.5">
        <div className="text-xs font-semibold text-white">One-Click Concall & Filing Queries</div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {prompts.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onAskCopilot(p)}
              className="text-left rounded-[6px] border border-[#24242f] bg-[#0b0b11] hover:border-white/45 px-3 py-2 text-xs text-[#e4e4e7] transition-colors cursor-pointer"
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      <div className="panel">
        <div className="ph">Filing Context & Auditor Summary</div>
        <div className="pb space-y-2 text-xs text-[#cbd5e1]">
          {company.filings.map((f, i) => (
            <div key={i} className="rounded-[5px] border border-[#1d1d24] bg-[#08080c] p-2.5">
              <div className="font-semibold text-white">
                {f.fiscalYear} · {f.docType}
              </div>
              <div className="text-[#a1a1aa] mt-1">{f.auditorSummary}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
