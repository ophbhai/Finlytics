import { useState } from 'react';
import { MarkdownMessage } from './MarkdownMessage.tsx';
import {
  computeAltmanZScore,
  computeBeneishMScore,
} from '../finance/analytics.ts';
import {
  buildCsvSummary,
  buildExcelModelBytes,
  buildExecutiveSummaryMarkdown,
  buildPowerBiWorkbookBytes,
  buildRatioTrackerWorkbookBytes,
  triggerBrowserDownload,
} from '../finance/exports.ts';
import {
  STATEMENT_SCHEMA,
  evaluateRiskFlags,
  getCurrencySymbol,
  getShortUnitLabel,
} from '../finance/engine.ts';
import { HISTORICAL_YEARS, type CompanyProfile, type InputSeriesKey } from '../finance/types.ts';
import type { ChatMessage } from './CopilotPanel.tsx';

export function RedFlagsAuditView({ company }: { company: CompanyProfile }) {
  const years = company.years.length ? company.years : [...HISTORICAL_YEARS];
  const n = years.length - 1;
  const mScore = computeBeneishMScore(company.inputs, n);
  const marketCap = company.assumptions.px * company.assumptions.sh;
  const zScore = computeAltmanZScore(company.inputs, marketCap, n);
  const quantitativeFlags = evaluateRiskFlags(company.inputs, company.sourcePages, n, {
    currency: company.currency,
    unitLabel: company.unitLabel,
    latestYear: years[n],
  });

  return (
    <div className="space-y-3">
      <div>
        <h2>Red Flags & Audit Checks</h2>
        <div className="text-xs text-[#8e8e9a] mt-0.5">
          Quantitative forensic earnings-quality & solvency screens for {company.name} ({years[n]})
        </div>
      </div>

      {/* Forensic Composites */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        <div className="panel pb space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white">Beneish M-Score (8-Factor)</span>
            <span
              className={`text-[11px] font-medium px-2 py-0.5 rounded border ${
                mScore.mScore !== null && mScore.mScore > -1.78
                  ? 'border-[#6b2f2f] bg-[#1f0c0c] text-[#fca5a5]'
                  : 'border-[#1d4e3e] bg-[#0b1f18] text-[#6ee7b7]'
              }`}
            >
              {mScore.interpretation}
            </span>
          </div>
          <div className="num text-[26px] font-semibold text-white">
            {mScore.mScore !== null ? mScore.mScore.toFixed(2) : 'N/A'}
          </div>
          <div className="text-[11px] text-[#8e8e9a]">
            Benchmark threshold: values &le; -1.78 suggest low statistical earnings-manipulation likelihood. Educational screen only.
          </div>
          {mScore.components.length > 0 && (
            <div className="overflow-x-auto pt-1">
              <table className="fs-table num text-[11.5px]">
                <thead>
                  <tr>
                    <th>Index</th>
                    <th>Value</th>
                  </tr>
                </thead>
                <tbody>
                  {mScore.components.map((c) => (
                    <tr key={c.code}>
                      <td className="whitespace-normal! leading-snug">
                        <span className="text-white font-medium">{c.code}</span> · {c.label}
                      </td>
                      <td>{c.value !== null ? c.value : '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="panel pb space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white">Altman Z-Score (Solvency)</span>
            <span
              className={`text-[11px] font-medium px-2 py-0.5 rounded border ${
                zScore.zone.startsWith('Safe')
                  ? 'border-[#1d4e3e] bg-[#0b1f18] text-[#6ee7b7]'
                  : zScore.zone.startsWith('Grey')
                    ? 'border-white/[0.12] bg-[#111114] text-[#cbd5e1]'
                    : 'border-[#6b2f2f] bg-[#1f0c0c] text-[#fca5a5]'
              }`}
            >
              {zScore.zone}
            </span>
          </div>
          <div className="num text-[26px] font-semibold text-white">
            {zScore.zScore !== null ? zScore.zScore.toFixed(2) : 'N/A'}
          </div>
          <div className="text-[11px] text-[#8e8e9a]">
            Zones: Safe (&gt;2.99), Grey (1.81–2.99), Distress Watch (&lt;1.81).
          </div>
          {zScore.components.length > 0 && (
            <div className="overflow-x-auto pt-1">
              <table className="fs-table num text-[11.5px]">
                <thead>
                  <tr>
                    <th>Factor</th>
                    <th>Wt</th>
                    <th>Value</th>
                  </tr>
                </thead>
                <tbody>
                  {zScore.components.map((c) => (
                    <tr key={c.code}>
                      <td className="whitespace-normal! leading-snug">
                        <span className="text-white font-medium">{c.code}</span> · {c.label}
                      </td>
                      <td>{c.weight}x</td>
                      <td>{c.value !== null ? c.value : '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Automated Risk & Disclosure Matrix */}
      <div className="panel">
        <div className="ph">Audit & Compliance Screening Register</div>
        <div className="overflow-x-auto">
          <table className="fs-table text-[11.5px]">
            <thead>
              <tr>
                <th>Area</th>
                <th>Finding / Disclosure Check</th>
                <th>Evidence</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              {quantitativeFlags.map((f, i) => (
                <tr key={`${f.area}-${i}`}>
                  <td className="font-medium text-white">{f.area}</td>
                  <td className="whitespace-normal! leading-snug">{f.finding}</td>
                  <td className="num whitespace-normal!">{f.evidence}</td>
                  <td className="text-[#8e8e9a]">{f.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function AiAnalystView({
  company,
  messages,
  busy,
  onAsk,
}: {
  company: CompanyProfile;
  messages: ChatMessage[];
  busy: boolean;
  onAsk: (question: string) => void;
}) {
  const [draft, setDraft] = useState('');
  const quickQuestions = [
    `What drove ${company.name}'s revenue and margin trend?`,
    `Assess ${company.name}'s leverage, debt coverage, and FCF conversion.`,
    `Compare ${company.name}'s implied DCF value vs spot price.`,
    `List key audit & earnings-quality flags for ${company.name}.`,
  ];

  function submit() {
    const q = draft.trim();
    if (!q || busy) return;
    setDraft('');
    onAsk(q);
  }

  return (
    <div className="space-y-3">
      <div>
        <h2>Gemini Financial Analyst</h2>
        <div className="text-xs text-[#8e8e9a] mt-0.5">
          Focused filing Q&A grounded in {company.name}&apos;s statements ({company.years.length}-year series)
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {quickQuestions.map((q) => (
          <button
            key={q}
            type="button"
            className="btn text-xs py-1 px-2.5"
            onClick={() => onAsk(q)}
            disabled={busy}
          >
            {q}
          </button>
        ))}
      </div>

      <div className="panel pb space-y-2.5">
        <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-[8px] px-3.5 py-2.5 text-xs leading-relaxed border ${
                m.role === 'u'
                  ? 'bg-[#111114] border-[#6366f1]/35 text-white ml-8'
                  : 'bg-[#111114] border-white/[0.07] text-[#f1f5f9] mr-8'
              }`}
            >
              <div className="text-[10px] uppercase tracking-wider text-[#94a3b8] mb-1">
                {m.role === 'u' ? 'Prompt' : 'Gemini · Flash'}
              </div>
              {m.role === 'u' ? m.text : <MarkdownMessage text={m.text} />}
            </div>
          ))}
        </div>

        <div className="flex gap-2 pt-2 border-t border-[#1d1d24]">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit();
            }}
            placeholder={`Ask about ${company.ticker} margins, debt, cash flows, DCF, or filings…`}
            className="fs-input text-xs flex-1"
          />
          <button
            type="button"
            className="btn pri text-xs py-1.5 px-3"
            onClick={submit}
            disabled={busy || !draft.trim()}
          >
            {busy ? 'Analysing…' : 'Ask'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function FormulaAuditLogView({
  company,
  editedKeys,
}: {
  company: CompanyProfile;
  editedKeys: Set<string>;
}) {
  const inputRows = STATEMENT_SCHEMA.filter((r) => r.id && !r.e);
  const editedList = Array.from(editedKeys);

  return (
    <div className="space-y-3">
      <div>
        <h2>Formula & Audit Log</h2>
        <div className="text-xs text-[#8e8e9a] mt-0.5">
          Statement formula dependencies, page provenance, manual cell overrides, and Ind AS ↔ US GAAP mapping
        </div>
      </div>

      <div className="panel pb space-y-2">
        <div className="text-xs font-semibold text-white">
          Manual Spreadsheet Overrides ({editedList.length})
        </div>
        {editedList.length === 0 ? (
          <div className="text-xs text-[#8e8e9a]">
            No manual edits recorded for {company.name}; all figures match ingested source filings.
          </div>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {editedList.map((k) => (
              <span
                key={k}
                className="num text-[11px] px-2 py-0.5 rounded border border-white/[0.12] bg-[#111114] text-white"
              >
                {k}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="panel">
        <div className="ph">Source Provenance & Accounting Standard Mapping</div>
        <div className="overflow-x-auto">
          <table className="fs-table">
            <thead>
              <tr>
                <th>Standard Code</th>
                <th>Line Item</th>
                <th>Filing Citation / Page</th>
                <th>GAAP / Ind AS Mapping Note</th>
              </tr>
            </thead>
            <tbody>
              {inputRows.map((row) => (
                <tr key={row.id}>
                  <td className="num font-medium text-white">{row.id}</td>
                  <td>{row.l}</td>
                  <td className="text-[#cbd5e1]">
                    {company.sourcePages[row.id as InputSeriesKey] ?? row.s ?? 'Consolidated filing'}
                  </td>
                  <td className="text-[#8e8e9a]">
                    {company.accountingStandard === 'US GAAP'
                      ? 'ASC standardized tag'
                      : 'Ind AS Schedule III mapped'}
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

export function ExcelTemplatesView({ company }: { company: CompanyProfile }) {
  const [lastDownloaded, setLastDownloaded] = useState<string | null>(null);
  const slug = company.ticker.replace(/[^A-Za-z0-9_-]/g, '');
  const sym = getCurrencySymbol(company.currency);
  const unitShort = getShortUnitLabel(company.unitLabel);

  const templates = [
    {
      id: 'model',
      title: '3-Statement & DCF Financial Model (.xlsx)',
      desc: `Live Excel formulas across all ${company.years.length} historical years, 5Y forecast, sensitivity & DCF bridge in ${sym} ${unitShort}.`,
      file: `Finlytics_${slug}_Model.xlsx`,
      download: () =>
        triggerBrowserDownload(
          `Finlytics_${slug}_Model.xlsx`,
          buildExcelModelBytes(company, company.inputs, company.assumptions),
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ),
    },
    {
      id: 'ratios',
      title: 'Ratios, Beneish M-Score & Altman Z-Score Pack (.xlsx)',
      desc: 'Multi-year profitability, leverage, liquidity ratios paired with forensic earnings-quality and solvency tabs.',
      file: `Finlytics_${slug}_Ratios_Quality.xlsx`,
      download: () =>
        triggerBrowserDownload(
          `Finlytics_${slug}_Ratios_Quality.xlsx`,
          buildRatioTrackerWorkbookBytes(company),
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ),
    },
    {
      id: 'pbi',
      title: 'Power BI Star-Schema Dataset (.xlsx)',
      desc: 'Pre-modeled Dim_Year, Fact_Financials, and Fact_Forecast (Bear/Base/Bull) ready for Power BI Desktop.',
      file: `Finlytics_${slug}_PowerBI.xlsx`,
      download: () =>
        triggerBrowserDownload(
          `Finlytics_${slug}_PowerBI.xlsx`,
          buildPowerBiWorkbookBytes(company, company.inputs, company.assumptions),
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ),
    },
    {
      id: 'csv',
      title: 'Flat Time-Series CSV + AI Summary (.csv / .md)',
      desc: 'Lightweight historical + forecast summary table plus disclaimer-compliant executive summary.',
      file: `Finlytics_${slug}_Data.csv`,
      download: () => {
        triggerBrowserDownload(
          `Finlytics_${slug}_Data.csv`,
          buildCsvSummary(company.inputs, company.assumptions, company.years),
          'text/csv;charset=utf-8',
        );
        triggerBrowserDownload(
          `Finlytics_${slug}_Summary.md`,
          buildExecutiveSummaryMarkdown(company, company.inputs, company.assumptions),
          'text/markdown;charset=utf-8',
        );
      },
    },
  ];

  return (
    <div className="space-y-3">
      <div>
        <h2>Excel Templates & Modelling Packs</h2>
        <div className="text-xs text-[#8e8e9a] mt-0.5">
          Download formula-linked workbooks populated with {company.name}&apos;s active figures
        </div>
      </div>

      {lastDownloaded && (
        <div className="panel pb border-white/30 bg-[#111114] text-xs text-white">
          Downloaded {lastDownloaded}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {templates.map((t) => (
          <div key={t.id} className="panel pb flex flex-col justify-between gap-3">
            <div>
              <div className="text-[13px] font-semibold text-white">{t.title}</div>
              <div className="text-xs text-[#a1a1aa] mt-1 leading-relaxed">{t.desc}</div>
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#1d1d24]">
              <span className="num text-[11px] text-[#7c7c88] truncate">{t.file}</span>
              <button
                type="button"
                className="btn pri text-xs py-1 px-2.5"
                onClick={() => {
                  t.download();
                  setLastDownloaded(t.file);
                }}
              >
                Download
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
