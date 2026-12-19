import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, FileText, Printer, X } from 'lucide-react';
import {
  SCENARIO_LABELS,
  buildForecast,
  computeCapmWacc,
  computeDcf,
  computeMarketMultiples,
  deriveDefaultWaccInputs,
  evaluateRiskFlags,
  formatMultiple,
  formatNumber,
  formatPercent,
  getCurrencySymbol,
  getShortUnitLabel,
  getValue,
} from '../finance/engine.ts';
import { HISTORICAL_YEARS, type CompanyProfile, type ScenarioKey } from '../finance/types.ts';
import { companyToYearlyFinancials, computeForensicReport } from '../utils/forensicEngine.ts';
import type { AppMode } from '../navigation.ts';
import type { InvestmentBrief } from './investmentBriefHelpers.ts';

interface ResearchReportModalProps {
  open: boolean;
  company: CompanyProfile;
  allCompanies: CompanyProfile[];
  mode?: AppMode;
  investmentBrief?: InvestmentBrief | null;
  onClose: () => void;
  onDownloadPdf: () => void;
}

export function ResearchReportModal({
  open,
  company,
  allCompanies,
  mode = 'analysis',
  investmentBrief = null,
  onClose,
  onDownloadPdf,
}: ResearchReportModalProps) {
  const [copiedMd, setCopiedMd] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const histYears = company.years.length ? company.years : [...HISTORICAL_YEARS];
  const n = histYears.length - 1;
  const isPublic = mode === 'analysis';

  const forensic = useMemo(() => {
    const curr = companyToYearlyFinancials(company, n, isPublic);
    const prev = n >= 1 ? companyToYearlyFinancials(company, n - 1, isPublic) : undefined;
    return computeForensicReport(curr, prev, isPublic);
  }, [company, n, isPublic]);

  if (!open) return null;

  const latestYr = histYears[n] ?? 'FY24';
  const sym = getCurrencySymbol(company.currency);
  const unitShort = getShortUnitLabel(company.unitLabel);

  const multiples = computeMarketMultiples(company.inputs, company.assumptions, n);
  const dPerp = computeDcf(company.inputs, company.assumptions, {
    lastIndex: n,
    historicalYears: histYears,
  });
  const dExit = computeDcf(company.inputs, company.assumptions, {
    exitMultiple: company.assumptions.xm,
    lastIndex: n,
    historicalYears: histYears,
  });
  const forecast = buildForecast(company.inputs, company.assumptions, n, histYears);
  const waccInputs = deriveDefaultWaccInputs(company);
  const wacc = computeCapmWacc(waccInputs);
  const flags = evaluateRiskFlags(company.inputs, company.sourcePages, n, {
    currency: company.currency,
    unitLabel: company.unitLabel,
    latestYear: latestYr,
  }).filter((f) => f.severity !== '');

  // Football Field range summary
  const ebitdaLatest = getValue(company.inputs, 'ebitda', n);
  const patLatest = getValue(company.inputs, 'pat', n);
  const netDebt = getValue(company.inputs, 'debt', n) - getValue(company.inputs, 'cash', n);
  const shares = Math.max(1e-6, company.assumptions.sh);
  const epsLatest = patLatest / shares;
  const bearDcfPx = computeDcf(
    company.inputs,
    {
      ...company.assumptions,
      g: Math.max(1, company.assumptions.g - 3),
      m: Math.max(3, company.assumptions.m - 2),
      sc: 'bear',
    },
    { lastIndex: n, historicalYears: histYears },
  ).px;
  const bullDcfPx = computeDcf(
    company.inputs,
    {
      ...company.assumptions,
      g: company.assumptions.g + 3,
      m: Math.min(80, company.assumptions.m + 2),
      sc: 'bull',
    },
    { lastIndex: n, historicalYears: histYears },
  ).px;

  const footballRows = [
    {
      method: 'DCF · Perpetuity Growth',
      low: bearDcfPx,
      base: dPerp.px,
      high: bullDcfPx,
    },
    {
      method: `DCF · Exit EV/EBITDA (${company.assumptions.xm}x)`,
      low: dExit.px * 0.88,
      base: dExit.px,
      high: dExit.px * 1.12,
    },
    {
      method: 'Peer Comps · EV/EBITDA (10x–16x)',
      low: (10 * ebitdaLatest - netDebt) / shares,
      base: (13 * ebitdaLatest - netDebt) / shares,
      high: (16 * ebitdaLatest - netDebt) / shares,
    },
    ...(epsLatest > 0
      ? [
          {
            method: 'Peer Comps · P/E (14x–22x)',
            low: epsLatest * 14,
            base: epsLatest * 18,
            high: epsLatest * 22,
          },
        ]
      : []),
  ];

  const upsidePct = company.assumptions.px > 0 ? (dPerp.px / company.assumptions.px - 1) * 100 : 0;
  const stanceLabel =
    upsidePct >= 15 ? 'Implied Upside' : upsidePct <= -10 ? 'Implied Downside' : 'Fair Value Range';

  const peerList = isPublic ? allCompanies.filter((c) => c.id !== company.id).slice(0, 5) : [];
  const scenarioLabel = SCENARIO_LABELS[company.assumptions.sc as ScenarioKey] ?? 'Custom';
  const zLabel = isPublic ? 'Altman Z-Score' : "Altman Z'-Score (Private)";

  const buildMarkdown = () => {
    const lines: string[] = [
      `# ${isPublic ? 'Equity Research Memo' : 'Private Financial Quality Memo'}: ${company.name} (${company.ticker})`,
      `_Date: ${new Date().toISOString().slice(0, 10)} · ${company.accountingStandard} · ${company.currency} ${company.unitLabel} · Scenario: ${scenarioLabel}_`,
      '',
      '## Valuation & Capital Snapshot',
      ...(isPublic
        ? [
            `- **Current Share Price**: ${sym}${formatNumber(company.assumptions.px, company.currency)} (${stanceLabel})`,
            `- **DCF Target (Perpetuity)**: ${sym}${formatNumber(dPerp.px, company.currency)} (${formatPercent(upsidePct)} vs CMP)`,
            `- **DCF Target (Exit ${company.assumptions.xm}x)**: ${sym}${formatNumber(dExit.px, company.currency)}`,
            `- **Market Cap**: ${sym}${formatNumber(multiples.marketCap, company.currency)} ${unitShort}`,
            `- **Multiples**: P/E ${formatMultiple(multiples.peRatio)} · EV/EBITDA ${formatMultiple(multiples.evToEbitda)} · P/B ${formatMultiple(multiples.pbRatio)}`,
          ]
        : [
            `- **Enterprise Value (Perpetuity DCF)**: ${sym}${formatNumber(dPerp.ev, company.currency)} ${unitShort}`,
            `- **Equity Value (Perpetuity DCF)**: ${sym}${formatNumber(dPerp.eq, company.currency)} ${unitShort}`,
            `- **WACC**: ${company.assumptions.w}% · Terminal Growth: ${company.assumptions.tg}%`,
          ]),
      '',
      '## Forensic Accounting & Earnings Quality',
      `- **Beneish M-Score**: ${forensic.beneishMScore !== null ? forensic.beneishMScore.toFixed(2) : '—'} (${forensic.beneishZone})`,
      `- **${zLabel}**: ${forensic.altmanZScore !== null ? forensic.altmanZScore.toFixed(2) : '—'} (${forensic.altmanZone})`,
      `- **Piotroski F-Score**: ${forensic.piotroskiFScore}/9`,
      `- **Cash Conversion (CFO / PAT)**: ${forensic.cfoToPat !== null ? `${(forensic.cfoToPat * 100).toFixed(0)}%` : '—'}`,
      `- **Automated Red Flags**: ${forensic.redFlags.length === 0 ? 'None triggered' : forensic.redFlags.map((rf) => `${rf.severity}: ${rf.message}`).join(' | ')}`,
      '',
    ];

    if (isPublic && investmentBrief) {
      lines.push(
        `## Gemini Investment Thesis (${investmentBrief.stance})`,
        investmentBrief.stanceReason,
        '',
        '**Bull Case**',
        ...investmentBrief.bullCase.map((b) => `- ${b}`),
        '',
        '**Bear Case**',
        ...investmentBrief.bearCase.map((b) => `- ${b}`),
        '',
      );
    }

    if (isPublic) {
      lines.push(
        '## Football Field Valuation Summary',
        '| Method | Low | Base | High |',
        '| :--- | :---: | :---: | :---: |',
        ...footballRows.map(
          (r) =>
            `| ${r.method} | ${sym}${formatNumber(r.low, company.currency)} | ${sym}${formatNumber(r.base, company.currency)} | ${sym}${formatNumber(r.high, company.currency)} |`,
        ),
        '',
      );
    }

    lines.push(
      `## Historical Summary (${sym} ${unitShort})`,
      `| Metric | ${histYears.join(' | ')} |`,
      `| :--- | ${histYears.map(() => '---:').join(' | ')} |`,
      `| Revenue | ${histYears.map((_, i) => formatNumber(getValue(company.inputs, 'rev', i), company.currency)).join(' | ')} |`,
      `| EBITDA | ${histYears.map((_, i) => formatNumber(getValue(company.inputs, 'ebitda', i), company.currency)).join(' | ')} |`,
      `| PAT | ${histYears.map((_, i) => formatNumber(getValue(company.inputs, 'pat', i), company.currency)).join(' | ')} |`,
      `| Free Cash Flow | ${histYears.map((_, i) => formatNumber(getValue(company.inputs, 'fcf', i), company.currency)).join(' | ')} |`,
    );

    return lines.join('\n');
  };

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(buildMarkdown());
      setCopiedMd(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedMd(false);
        copyTimerRef.current = null;
      }, 2200);
    } catch {
      // Clipboard blocked in restricted sandbox — no-op safely
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${isPublic ? 'Equity Research Memo' : 'Private Financial Quality Memo'} for ${company.name}`}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex flex-col items-center justify-start overflow-y-auto p-3 sm:p-6 print:p-0 print:bg-white"
    >
      {/* Modal toolbar (hidden in print) */}
      <div className="w-full max-w-[900px] flex flex-wrap items-center justify-between gap-2 mb-3 bg-[#0b0b0d] border border-white/[0.12] rounded-[8px] px-3.5 py-2.5 print:hidden">
        <div className="text-xs text-[#f4f4f6] inline-flex items-center gap-2">
          <FileText className="w-3.5 h-3.5 text-[var(--mode-accent)]" />
          <strong className="text-white">
            {isPublic ? 'Institutional Research Memo' : 'Private Board Financial Memo'}
          </strong>
          <span className="text-[#94a3b8]">· {company.name} ({company.ticker})</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn text-xs py-1 px-2.5 inline-flex items-center gap-1.5"
            onClick={() => void handleCopyMarkdown()}
          >
            {copiedMd ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedMd ? 'Copied Markdown!' : 'Copy Markdown'}
          </button>
          <button type="button" className="btn pri text-xs py-1 px-3" onClick={onDownloadPdf}>
            Download PDF (.pdf)
          </button>
          <button
            type="button"
            className="btn text-xs py-1 px-2.5 inline-flex items-center gap-1.5"
            onClick={() => window.print()}
          >
            <Printer className="w-3.5 h-3.5" />
            Print / Save as PDF
          </button>
          <button
            type="button"
            className="btn text-xs py-1 px-2 inline-flex items-center gap-1"
            onClick={onClose}
            aria-label="Close memo"
          >
            <X className="w-3.5 h-3.5" />
            Close
          </button>
        </div>
      </div>

      {/* White paper institutional sheet */}
      <article
        id="research-pdf-sheet"
        className="modal-enter w-full max-w-[900px] bg-white text-[#0f172a] rounded-[6px] shadow-2xl overflow-hidden print:shadow-none print:rounded-none"
      >
        <header className="bg-[#050506] text-white px-6 py-5 border-b border-white/[0.12]">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] tracking-wider uppercase text-[#cbd5e1] font-semibold">
            <span>
              Finlytics · {isPublic ? 'Institutional Equity Research' : 'Company Studio Board Memo'}
            </span>
            <span>{new Date().toISOString().slice(0, 10)}</span>
          </div>
          <h1 className="font-editorial text-[26px] leading-tight font-semibold tracking-tight text-white mt-1.5">
            {company.name} ({company.ticker})
          </h1>
          <div className="text-xs text-[#94a3b8] mt-1">
            {isPublic ? `${company.exchange ?? company.market ?? 'Exchange'} · ` : 'Private Workspace · '}
            {company.accountingStandard} · {company.reportingBasis} · Units: {company.currency}{' '}
            {company.unitLabel} · Scenario: {scenarioLabel}
          </div>
        </header>

        <div className="p-6 space-y-5 text-[12px] leading-relaxed">
          {/* Top Callout Grid (strictly isolated by mode) */}
          <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#f8fafc] border border-[#cbd5e1] rounded-[4px] p-3.5">
            {isPublic ? (
              <>
                <div>
                  <div className="text-[10.5px] uppercase tracking-wide text-[#5e6472]">Current Price</div>
                  <div className="text-[17px] font-bold num text-[#14161b]">
                    {sym}
                    {formatNumber(company.assumptions.px, company.currency)}
                  </div>
                  <div className="text-[11px] text-[#5e6472]">{stanceLabel}</div>
                </div>
                <div>
                  <div className="text-[10.5px] uppercase tracking-wide text-[#5e6472]">DCF Target (Perp.)</div>
                  <div className="text-[17px] font-bold num text-[#14161b]">
                    {sym}
                    {formatNumber(dPerp.px, company.currency)}
                  </div>
                  <div className={`text-[11px] font-semibold num ${upsidePct >= 0 ? 'text-[#059669]' : 'text-[#e11d48]'}`}>
                    {formatPercent(upsidePct)} vs CMP
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] uppercase tracking-wide text-[#5e6472]">Market Cap</div>
                  <div className="text-[17px] font-bold num text-[#14161b]">
                    {sym}
                    {formatNumber(multiples.marketCap, company.currency)} {unitShort}
                  </div>
                  <div className="text-[11px] text-[#5e6472]">
                    Exit Target: {sym}
                    {formatNumber(dExit.px, company.currency)}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] uppercase tracking-wide text-[#5e6472]">Trading Multiples</div>
                  <div className="text-[14px] font-bold num text-[#14161b] mt-0.5">
                    P/E {formatMultiple(multiples.peRatio)} · P/B {formatMultiple(multiples.pbRatio)}
                  </div>
                  <div className="text-[11px] text-[#5e6472] num">
                    EV/EBITDA {formatMultiple(multiples.evToEbitda)} · WACC {company.assumptions.w}%
                  </div>
                </div>
              </>
            ) : (
              <>
                <div>
                  <div className="text-[10.5px] uppercase tracking-wide text-[#5e6472]">Revenue ({latestYr})</div>
                  <div className="text-[17px] font-bold num text-[#14161b]">
                    {sym}
                    {formatNumber(getValue(company.inputs, 'rev', n), company.currency)}
                  </div>
                  <div className="text-[11px] text-[#5e6472]">{unitShort}</div>
                </div>
                <div>
                  <div className="text-[10.5px] uppercase tracking-wide text-[#5e6472]">EBITDA Margin</div>
                  <div className="text-[17px] font-bold num text-[#14161b]">
                    {formatPercent(getValue(company.inputs, 'ebitdam', n) * 100)}
                  </div>
                  <div className="text-[11px] text-[#5e6472]">ROE {formatPercent(getValue(company.inputs, 'roe', n) * 100)}</div>
                </div>
                <div>
                  <div className="text-[10.5px] uppercase tracking-wide text-[#5e6472]">Enterprise Value (DCF)</div>
                  <div className="text-[17px] font-bold num text-[#14161b]">
                    {sym}
                    {formatNumber(dPerp.ev, company.currency)} {unitShort}
                  </div>
                  <div className="text-[11px] text-[#5e6472]">WACC {company.assumptions.w}%</div>
                </div>
                <div>
                  <div className="text-[10.5px] uppercase tracking-wide text-[#5e6472]">Piotroski F-Score</div>
                  <div className="text-[17px] font-bold num text-[#14161b]">{forensic.piotroskiFScore} / 9</div>
                  <div className="text-[11px] text-[#5e6472]">{forensic.altmanZone}</div>
                </div>
              </>
            )}
          </section>

          {/* Forensic Accounting & Earnings Quality */}
          <section>
            <h2 className="text-[12.5px] font-bold uppercase tracking-wider text-[#15171c] border-b-2 border-[#0f172a] pb-1 mb-2">
              Forensic Accounting &amp; Earnings Quality
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[11.5px]">
              <div className="border border-[#cbd5e1] rounded-[4px] p-2.5 bg-[#f8fafc]">
                <div className="text-[10px] uppercase text-[#5e6472]">Beneish M-Score</div>
                <div className="text-[16px] font-bold num mt-0.5">
                  {forensic.beneishMScore !== null ? forensic.beneishMScore.toFixed(2) : '—'}
                </div>
                <div className={`text-[10.5px] font-semibold ${forensic.beneishZone === 'Red Flag' ? 'text-[#e11d48]' : 'text-[#059669]'}`}>
                  {forensic.beneishZone}
                </div>
              </div>
              <div className="border border-[#cbd5e1] rounded-[4px] p-2.5 bg-[#f8fafc]">
                <div className="text-[10px] uppercase text-[#5e6472]">{zLabel}</div>
                <div className="text-[16px] font-bold num mt-0.5">
                  {forensic.altmanZScore !== null ? forensic.altmanZScore.toFixed(2) : '—'}
                </div>
                <div className={`text-[10.5px] font-semibold ${forensic.altmanZone === 'Distress Zone' ? 'text-[#e11d48]' : forensic.altmanZone === 'Grey Zone' ? 'text-[#d97706]' : 'text-[#059669]'}`}>
                  {forensic.altmanZone}
                </div>
              </div>
              <div className="border border-[#cbd5e1] rounded-[4px] p-2.5 bg-[#f8fafc]">
                <div className="text-[10px] uppercase text-[#5e6472]">Piotroski F-Score</div>
                <div className="text-[16px] font-bold num mt-0.5">{forensic.piotroskiFScore} / 9</div>
                <div className="text-[10.5px] text-[#475569]">
                  {forensic.piotroskiFScore >= 7 ? 'Strong Fundamentals' : forensic.piotroskiFScore >= 4 ? 'Moderate Quality' : 'Weak Fundamentals'}
                </div>
              </div>
              <div className="border border-[#cbd5e1] rounded-[4px] p-2.5 bg-[#f8fafc]">
                <div className="text-[10px] uppercase text-[#5e6472]">CFO / PAT Conversion</div>
                <div className="text-[16px] font-bold num mt-0.5">
                  {forensic.cfoToPat !== null ? `${(forensic.cfoToPat * 100).toFixed(0)}%` : '—'}
                </div>
                <div className="text-[10.5px] text-[#475569]">
                  FCF/EBITDA: {forensic.fcfToEbitda !== null ? `${(forensic.fcfToEbitda * 100).toFixed(0)}%` : '—'}
                </div>
              </div>
            </div>
            {forensic.redFlags.length > 0 && (
              <ul className="mt-2 list-disc pl-4 space-y-0.5 text-[11px] text-[#be123c]">
                {forensic.redFlags.map((rf) => (
                  <li key={rf.id}>
                    <strong>[{rf.severity} · {rf.metric}]</strong> {rf.message}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Gemini Bull / Bear Thesis (Mode 2 only) */}
          {isPublic && investmentBrief && (
            <section>
              <h2 className="text-[12.5px] font-bold uppercase tracking-wider text-[#15171c] border-b-2 border-[#0f172a] pb-1 mb-2">
                Gemini Investment Thesis · {investmentBrief.stance}
              </h2>
              <p className="text-[11.5px] text-[#334155] mb-2">{investmentBrief.stanceReason}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                <div className="border border-[#bbf7d0] bg-[#f0fdf4] rounded-[4px] p-2.5">
                  <div className="font-bold text-[#166534] uppercase text-[10px] tracking-wide mb-1">
                    Bull Case Catalysts
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5 text-[#14532d]">
                    {investmentBrief.bullCase.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </div>
                <div className="border border-[#fecdd3] bg-[#fff1f2] rounded-[4px] p-2.5">
                  <div className="font-bold text-[#9f1239] uppercase text-[10px] tracking-wide mb-1">
                    Bear Case Risks
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5 text-[#881337]">
                    {investmentBrief.bearCase.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>
          )}

          {/* Football Field Summary (Mode 2 only) */}
          {isPublic && (
            <section>
              <h2 className="text-[12.5px] font-bold uppercase tracking-wider text-[#15171c] border-b-2 border-[#0f172a] pb-1 mb-2">
                Football Field Valuation Summary ({sym} / share)
              </h2>
              <table className="w-full border-collapse text-[11px] num">
                <thead>
                  <tr className="bg-[#f1f3f7] text-[#3c4250]">
                    <th className="text-left py-1.5 px-2">Methodology</th>
                    <th className="text-right py-1.5 px-2">Bear / Low</th>
                    <th className="text-right py-1.5 px-2">Base / Mid</th>
                    <th className="text-right py-1.5 px-2">Bull / High</th>
                  </tr>
                </thead>
                <tbody>
                  {footballRows.map((r) => (
                    <tr key={r.method} className="border-b border-[#e5e7eb]">
                      <td className="py-1 px-2 text-left font-medium">{r.method}</td>
                      <td className="py-1 px-2 text-right">{sym}{formatNumber(r.low, company.currency)}</td>
                      <td className="py-1 px-2 text-right font-semibold">{sym}{formatNumber(r.base, company.currency)}</td>
                      <td className="py-1 px-2 text-right">{sym}{formatNumber(r.high, company.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {/* Historical Financials */}
          <section>
            <h2 className="text-[12.5px] font-bold uppercase tracking-wider text-[#15171c] border-b-2 border-[#0f172a] pb-1 mb-2">
              Historical Financial Summary ({sym} {unitShort})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[11px] num">
                <thead>
                  <tr className="bg-[#f1f3f7] text-[#3c4250]">
                    <th className="text-left py-1.5 px-2 font-semibold">Line Item</th>
                    {histYears.map((y) => (
                      <th key={y} className="text-right py-1.5 px-2 font-semibold">
                        {y}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      ['Revenue', 'rev', false],
                      ['EBITDA', 'ebitda', false],
                      ['EBITDA Margin %', 'ebitdam', true],
                      ['EBIT', 'ebit', false],
                      ['Profit After Tax', 'pat', false],
                      ['Cash From Operations', 'cfo', false],
                      ['Capital Expenditure', 'capex', false],
                      ['Free Cash Flow', 'fcf', false],
                      ['Total Borrowings', 'debt', false],
                      ['Total Equity', 'equity', false],
                      ['ROE %', 'roe', true],
                    ] as const
                  ).map(([lbl, id, isPct]) => (
                    <tr key={id} className="border-b border-[#e5e7eb]">
                      <td className="py-1 px-2 text-left font-medium">{lbl}</td>
                      {histYears.map((_, i) => {
                        const v = getValue(company.inputs, id, i);
                        return (
                          <td key={i} className="py-1 px-2 text-right">
                            {isPct ? formatPercent(v * 100) : formatNumber(v, company.currency)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Forecast & DCF */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <h2 className="text-[12.5px] font-bold uppercase tracking-wider text-[#15171c] border-b-2 border-[#0f172a] pb-1 mb-2">
                Five-Year Forecast ({scenarioLabel})
              </h2>
              <table className="w-full border-collapse text-[11px] num">
                <thead>
                  <tr className="bg-[#f1f3f7] text-[#3c4250]">
                    <th className="text-left py-1.5 px-2">Year</th>
                    <th className="text-right py-1.5 px-2">Revenue</th>
                    <th className="text-right py-1.5 px-2">EBITDA</th>
                    <th className="text-right py-1.5 px-2">Margin</th>
                    <th className="text-right py-1.5 px-2">FCFF</th>
                  </tr>
                </thead>
                <tbody>
                  {forecast.map((f) => (
                    <tr key={f.y} className="border-b border-[#e5e7eb]">
                      <td className="py-1 px-2 text-left font-medium">{f.y}</td>
                      <td className="py-1 px-2 text-right">{formatNumber(f.rev, company.currency)}</td>
                      <td className="py-1 px-2 text-right">{formatNumber(f.ebitda, company.currency)}</td>
                      <td className="py-1 px-2 text-right">{formatPercent(f.mg)}</td>
                      <td className="py-1 px-2 text-right">{formatNumber(f.fcff, company.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <h2 className="text-[12.5px] font-bold uppercase tracking-wider text-[#15171c] border-b-2 border-[#0f172a] pb-1 mb-2">
                DCF &amp; CAPM Cost of Capital
              </h2>
              <table className="w-full border-collapse text-[11px] num">
                <thead>
                  <tr className="bg-[#f1f3f7] text-[#3c4250]">
                    <th className="text-left py-1.5 px-2">Bridge Item</th>
                    <th className="text-right py-1.5 px-2">Perpetuity</th>
                    <th className="text-right py-1.5 px-2">Exit ({company.assumptions.xm}x)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-[#e5e7eb]">
                    <td className="py-1 px-2 text-left">Enterprise Value</td>
                    <td className="py-1 px-2 text-right">{formatNumber(dPerp.ev, company.currency)}</td>
                    <td className="py-1 px-2 text-right">{formatNumber(dExit.ev, company.currency)}</td>
                  </tr>
                  <tr className="border-b border-[#e5e7eb]">
                    <td className="py-1 px-2 text-left">(−) Net Debt</td>
                    <td className="py-1 px-2 text-right">{formatNumber(dPerp.nd, company.currency)}</td>
                    <td className="py-1 px-2 text-right">{formatNumber(dExit.nd, company.currency)}</td>
                  </tr>
                  <tr className="border-b border-[#e5e7eb] font-semibold">
                    <td className="py-1 px-2 text-left">Equity Value</td>
                    <td className="py-1 px-2 text-right">{formatNumber(dPerp.eq, company.currency)}</td>
                    <td className="py-1 px-2 text-right">{formatNumber(dExit.eq, company.currency)}</td>
                  </tr>
                  {isPublic && (
                    <tr className="border-b border-[#e5e7eb] font-semibold">
                      <td className="py-1 px-2 text-left">Implied Value / Share</td>
                      <td className="py-1 px-2 text-right">
                        {sym}
                        {formatNumber(dPerp.px, company.currency)}
                      </td>
                      <td className="py-1 px-2 text-right">
                        {sym}
                        {formatNumber(dExit.px, company.currency)}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <div className="text-[11px] text-[#4c5260] mt-1.5">
                CAPM WACC: Rf {waccInputs.riskFreeRatePct}% + Beta {waccInputs.beta} × ERP {waccInputs.equityRiskPremiumPct}% ={' '}
                <strong>Ke {wacc.costOfEquityPct}%</strong> · Computed WACC <strong>{wacc.waccPct}%</strong>
              </div>
            </div>
          </section>

          {/* Peer Group Multiples (Mode 2 only) */}
          {peerList.length > 0 && (
            <section>
              <h2 className="text-[12.5px] font-bold uppercase tracking-wider text-[#15171c] border-b-2 border-[#0f172a] pb-1 mb-2">
                Peer Group Multiples
              </h2>
              <table className="w-full border-collapse text-[11px] num">
                <thead>
                  <tr className="bg-[#f1f3f7] text-[#3c4250]">
                    <th className="text-left py-1.5 px-2">Company</th>
                    <th className="text-right py-1.5 px-2">Market Cap</th>
                    <th className="text-right py-1.5 px-2">EV / EBITDA</th>
                    <th className="text-right py-1.5 px-2">P/E</th>
                    <th className="text-right py-1.5 px-2">P/B</th>
                    <th className="text-right py-1.5 px-2">EBITDA %</th>
                    <th className="text-right py-1.5 px-2">ROE %</th>
                  </tr>
                </thead>
                <tbody>
                  {[company, ...peerList].map((c) => {
                    const cy = c.years.length ? c.years : [...HISTORICAL_YEARS];
                    const cn = cy.length - 1;
                    const cm = computeMarketMultiples(c.inputs, c.assumptions, cn);
                    const cs = getCurrencySymbol(c.currency);
                    const cu = getShortUnitLabel(c.unitLabel);
                    return (
                      <tr key={c.id} className={`border-b border-[#e5e7eb] ${c.id === company.id ? 'bg-[#f1f5f9] font-semibold' : ''}`}>
                        <td className="py-1 px-2 text-left">
                          {c.ticker} · {c.name}
                        </td>
                        <td className="py-1 px-2 text-right">
                          {cm.marketCap > 0 ? `${cs}${formatNumber(cm.marketCap, c.currency)} ${cu}` : '–'}
                        </td>
                        <td className="py-1 px-2 text-right">{formatMultiple(cm.evToEbitda)}</td>
                        <td className="py-1 px-2 text-right">{formatMultiple(cm.peRatio)}</td>
                        <td className="py-1 px-2 text-right">{formatMultiple(cm.pbRatio)}</td>
                        <td className="py-1 px-2 text-right">{formatPercent(getValue(c.inputs, 'ebitdam', cn) * 100)}</td>
                        <td className="py-1 px-2 text-right">{formatPercent(getValue(c.inputs, 'roe', cn) * 100)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          )}

          {/* Risks & Sources */}
          <section>
            <h2 className="text-[12.5px] font-bold uppercase tracking-wider text-[#15171c] border-b-2 border-[#0f172a] pb-1 mb-2">
              Quantitative Flags &amp; Sources
            </h2>
            <ul className="list-disc pl-4 space-y-1 text-[11px] text-[#2c303a]">
              {flags.map((f, i) => (
                <li key={i}>
                  <strong>[{f.area}]</strong> {f.finding} ({f.evidence || f.source})
                </li>
              ))}
            </ul>
            <div className="mt-2 pt-2 border-t border-[#e5e7eb] text-[10px] text-[#5e6472]">
              Sources:{' '}
              {isPublic && company.sourceUrls && company.sourceUrls.length > 0
                ? company.sourceUrls.map((s) => `${s.title} (${s.url})`).join(' · ')
                : company.filings.map((f) => `${f.fiscalYear} ${f.docType}: ${f.sourceFileName}`).join(' · ')}
            </div>
          </section>
        </div>
      </article>
    </div>
  );
}
