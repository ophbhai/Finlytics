import { useMemo } from 'react';
import { Download, Printer, ShieldCheck, Sparkles, X } from 'lucide-react';
import {
  SCENARIO_LABELS,
  computeDcf,
  formatNumber,
  formatPercent,
  getCurrencySymbol,
  getShortUnitLabel,
  getValue,
} from '../finance/engine.ts';
import { buildCsvSummary, triggerBrowserDownload } from '../finance/exports.ts';
import { companyToYearlyFinancials, computeForensicReport } from '../utils/forensicEngine.ts';
import type { CompanyProfile } from '../finance/types.ts';
import type { ChatMessage } from './CopilotPanel.tsx';
import { computeFootballFieldRanges } from './ValuationFootballField.tsx';

interface ExecutiveTearSheetModalProps {
  open: boolean;
  company: CompanyProfile;
  chatMessages: ChatMessage[];
  onClose: () => void;
}

export function ExecutiveTearSheetModal({
  open,
  company,
  chatMessages,
  onClose,
}: ExecutiveTearSheetModalProps) {
  const histYears = company.years.length ? company.years : ['FY20', 'FY21', 'FY22', 'FY23', 'FY24'];
  const n = Math.max(0, histYears.length - 1);
  const sym = getCurrencySymbol(company.currency);
  const unitShort = getShortUnitLabel(company.unitLabel);
  const A = company.assumptions;

  const dcf = useMemo(
    () => computeDcf(company.inputs, A, { lastIndex: n, historicalYears: histYears }),
    [company.inputs, A, n, histYears],
  );

  const forensic = useMemo(() => {
    const curr = companyToYearlyFinancials(company, n, true);
    const prev = n >= 1 ? companyToYearlyFinancials(company, n - 1, true) : undefined;
    return computeForensicReport(curr, prev, true);
  }, [company, n]);

  const footballField = useMemo(() => computeFootballFieldRanges(company), [company]);

  const latestGeminiThesis = useMemo(() => {
    const assistantMsgs = chatMessages.filter((m) => m.role === 'a' && m.text.trim().length > 20);
    if (assistantMsgs.length > 0) {
      const txt = assistantMsgs[assistantMsgs.length - 1].text.replace(/\s+/g, ' ').trim();
      return txt.length > 340 ? `${txt.slice(0, 337)}…` : txt;
    }
    const rev = getValue(company.inputs, 'rev', n);
    const ebitdaM = getValue(company.inputs, 'ebitdam', n) * 100;
    const fcfLast = dcf.f[dcf.f.length - 1]?.fcff ?? 0;
    return `Under the ${A.sc === 'custom' ? 'Custom' : SCENARIO_LABELS[A.sc]} scenario (${A.g.toFixed(1)}% CAGR, ${A.m.toFixed(1)}% target EBITDA margin, ${A.w.toFixed(1)}% WACC), ${company.name} delivers ${sym}${formatNumber(rev, company.currency)} ${unitShort} current revenue at ${ebitdaM.toFixed(1)}% EBITDA margin, scaling projected Year-5 unlevered FCF to ${sym}${formatNumber(fcfLast, company.currency)} ${unitShort} with an implied Enterprise Value of ${sym}${formatNumber(dcf.ev, company.currency)} ${unitShort}.`;
  }, [chatMessages, company, A, dcf, n, sym, unitShort]);

  if (!open) return null;

  const revLatest = getValue(company.inputs, 'rev', n);
  const ebitdaMarginLatest = getValue(company.inputs, 'ebitdam', n) * 100;
  const fcfLatest = getValue(company.inputs, 'cfo', n) - getValue(company.inputs, 'capex', n);

  const histSliceStart = Math.max(0, n - 2);
  const histCols = histYears.slice(histSliceStart, n + 1).map((yr, offset) => {
    const idx = histSliceStart + offset;
    return {
      label: yr,
      isFc: false,
      rev: getValue(company.inputs, 'rev', idx),
      ebitda: getValue(company.inputs, 'ebitda', idx),
      ebitdaM: getValue(company.inputs, 'ebitdam', idx) * 100,
      fcf: getValue(company.inputs, 'cfo', idx) - getValue(company.inputs, 'capex', idx),
    };
  });
  const fcCols = dcf.f.slice(0, 3).map((fy) => ({
    label: `${fy.y}E`,
    isFc: true,
    rev: fy.rev,
    ebitda: fy.ebitda,
    ebitdaM: fy.mg,
    fcf: fy.fcff,
  }));
  const tableCols = [...histCols, ...fcCols];

  const handleExportCsv = () => {
    const csv = buildCsvSummary(company.inputs, company.assumptions, histYears);
    triggerBrowserDownload(csv, `${company.ticker}_Boardroom_Model.csv`, 'text/csv;charset=utf-8');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="CFO Executive Boardroom Tear-Sheet"
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/80 backdrop-blur-sm p-4 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[920px] rounded-xl border border-white/[0.12] bg-[#0B0B0D] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Action Bar (hidden in print) */}
        <div className="print:hidden px-4 py-3 border-b border-white/[0.08] bg-[#111114] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#6366F1]" />
            <span className="text-[13px] font-semibold text-[#F5F5F7]">
              Boardroom Executive Tear-Sheet
            </span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#6366F1]/15 border border-[#6366F1]/30 text-[#a5b4fc]">
              1-Page PDF Ready
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="btn-tactile inline-flex items-center gap-1.5 h-[30px] px-2.5 rounded-md border border-white/[0.12] bg-[#0B0B0D] hover:bg-[#18181C] text-[11.5px] text-[#F5F5F7] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Model CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="btn-tactile inline-flex items-center gap-1.5 h-[30px] px-3 rounded-md bg-[#6366F1] hover:bg-[#4F46E5] text-white text-[11.5px] font-semibold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save as PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Tear-Sheet"
              className="w-[30px] h-[30px] inline-flex items-center justify-center rounded-md border border-white/[0.08] bg-[#0B0B0D] hover:bg-[#18181C] text-[#A1A1AA] hover:text-[#F5F5F7] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable 1-Page Executive Sheet */}
        <div id="boardroom-tearsheet-sheet" className="p-6 space-y-5 bg-[#050506] text-[#F5F5F7]">
          {/* Header */}
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-white/[0.1]">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#6366F1] mb-1">
                Private CFO Studio · Executive Valuation Memo
              </div>
              <h1 className="text-[22px] font-semibold tracking-tight">{company.name}</h1>
              <p className="text-[11.5px] text-[#A1A1AA] mt-0.5 font-mono">
                {company.accountingStandard} · {company.reportingBasis} · FY Ending {company.fiscalYearEnd} · Values in {sym} {unitShort}
              </p>
            </div>
            <div className="text-right font-mono tabular-nums">
              <span className="inline-flex items-center rounded-full border border-[#6366F1]/40 bg-[#6366F1]/15 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#a5b4fc]">
                {A.sc === 'custom' ? 'Custom Scenario' : SCENARIO_LABELS[A.sc]}
              </span>
              <div className="text-[10.5px] text-[#71717A] mt-1">
                Reporting Period: {histYears[0]} – {histYears[n]}
              </div>
            </div>
          </div>

          {/* 4-KPI Executive Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: `${histYears[n]} Revenue`, val: `${sym}${formatNumber(revLatest, company.currency)} ${unitShort}` },
              { label: 'EBITDA Margin', val: formatPercent(ebitdaMarginLatest) },
              { label: `${histYears[n]} Free Cash Flow`, val: `${sym}${formatNumber(fcfLatest, company.currency)} ${unitShort}` },
              { label: 'Implied Enterprise Value', val: `${sym}${formatNumber(dcf.ev, company.currency)} ${unitShort}`, accent: true },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className={`rounded-lg border p-3 ${
                  kpi.accent
                    ? 'border-[#6366F1]/40 bg-[#6366F1]/10'
                    : 'border-white/[0.08] bg-[#0B0B0D]'
                }`}
              >
                <div className="text-[10px] font-mono uppercase tracking-wider text-[#71717A]">
                  {kpi.label}
                </div>
                <div className={`font-mono tabular-nums text-[16px] font-semibold mt-1 ${kpi.accent ? 'text-[#a5b4fc]' : 'text-[#F5F5F7]'}`}>
                  {kpi.val}
                </div>
              </div>
            ))}
          </div>

          {/* Forensic Health Summary */}
          <div className="rounded-lg border border-white/[0.08] bg-[#0B0B0D] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA] mb-2.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#6366F1]" />
              Forensic Accounting &amp; Credit Health
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 font-mono tabular-nums text-[11.5px]">
              <div className="rounded border border-white/[0.08] bg-[#111114] px-3 py-2 flex items-center justify-between">
                <span className="text-[#A1A1AA]">Beneish M-Score</span>
                <span className={forensic.beneishZone === 'Safe' ? 'text-[#089981] font-semibold' : forensic.beneishZone === 'Red Flag' ? 'text-[#F23645] font-semibold' : 'text-[#A1A1AA]'}>
                  {forensic.beneishMScore !== null ? forensic.beneishMScore.toFixed(2) : '—'} · {forensic.beneishZone}
                </span>
              </div>
              <div className="rounded border border-white/[0.08] bg-[#111114] px-3 py-2 flex items-center justify-between">
                <span className="text-[#A1A1AA]">Altman Z&prime;-Score</span>
                <span className={forensic.altmanZone === 'Safe Zone' ? 'text-[#089981] font-semibold' : forensic.altmanZone === 'Distress Zone' ? 'text-[#F23645] font-semibold' : 'text-[#F59E0B] font-semibold'}>
                  {forensic.altmanZScore !== null ? forensic.altmanZScore.toFixed(2) : '—'} · {forensic.altmanZone}
                </span>
              </div>
              <div className="rounded border border-white/[0.08] bg-[#111114] px-3 py-2 flex items-center justify-between">
                <span className="text-[#A1A1AA]">Piotroski F-Score</span>
                <span className={forensic.piotroskiFScore >= 7 ? 'text-[#089981] font-semibold' : forensic.piotroskiFScore <= 3 ? 'text-[#F23645] font-semibold' : 'text-[#F59E0B] font-semibold'}>
                  {forensic.piotroskiFScore} / 9
                </span>
              </div>
            </div>
          </div>

          {/* 3Y Historical + 3Y Projected Financial Summary Table */}
          <div className="rounded-lg border border-white/[0.08] bg-[#0B0B0D] overflow-hidden">
            <div className="px-3.5 py-2 border-b border-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
              3-Year Historical + 3-Year Projected Summary ({sym} {unitShort})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right font-mono tabular-nums text-[11.5px] border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[10px] text-[#71717A]">
                    <th className="py-2 px-3 text-left font-medium">Metric</th>
                    {tableCols.map((c) => (
                      <th
                        key={c.label}
                        className={`py-2 px-3 font-medium ${c.isFc ? 'text-[#a5b4fc]' : ''}`}
                      >
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  <tr>
                    <td className="py-2 px-3 text-left font-sans text-[#E4E4E7]">Revenue</td>
                    {tableCols.map((c) => (
                      <td key={`rev-${c.label}`} className="py-2 px-3">
                        {formatNumber(c.rev, company.currency)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-left font-sans text-[#E4E4E7]">EBITDA</td>
                    {tableCols.map((c) => (
                      <td key={`eb-${c.label}`} className="py-2 px-3">
                        {formatNumber(c.ebitda, company.currency)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-left font-sans text-[#A1A1AA]">EBITDA Margin %</td>
                    {tableCols.map((c) => (
                      <td key={`em-${c.label}`} className="py-2 px-3 text-[#A1A1AA]">
                        {formatPercent(c.ebitdaM)}
                      </td>
                    ))}
                  </tr>
                  <tr className="font-semibold">
                    <td className="py-2 px-3 text-left font-sans text-[#F5F5F7]">Free Cash Flow</td>
                    {tableCols.map((c) => (
                      <td key={`fcf-${c.label}`} className="py-2 px-3 text-[#089981]">
                        {formatNumber(c.fcf, company.currency)}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Football Field Summary + Gemini Executive Thesis */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-lg border border-white/[0.08] bg-[#0B0B0D] p-3.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA] mb-2">
                Valuation Football Field ({sym} {unitShort} EV)
              </div>
              <div className="space-y-1.5 font-mono tabular-nums text-[11px]">
                {footballField.bars.map((b) => (
                  <div key={b.id} className="flex items-center justify-between gap-2">
                    <span className="font-sans text-[#E4E4E7] truncate">{b.label}</span>
                    <span className="text-[#A1A1AA] whitespace-nowrap">
                      {formatNumber(b.low, company.currency)} –{' '}
                      <strong className="text-[#F5F5F7]">{formatNumber(b.mid, company.currency)}</strong> –{' '}
                      {formatNumber(b.high, company.currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-[#6366F1]/30 bg-[#6366F1]/[0.06] p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#a5b4fc] mb-2">
                <Sparkles className="w-3.5 h-3.5" />
                Gemini Executive Thesis
              </div>
              <p className="text-[11.5px] leading-relaxed text-[#E4E4E7]">
                {latestGeminiThesis}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
