import { useEffect } from 'react';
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

interface ResearchReportModalProps {
  open: boolean;
  company: CompanyProfile;
  allCompanies: CompanyProfile[];
  onClose: () => void;
  onDownloadPdf: () => void;
}

export function ResearchReportModal({
  open,
  company,
  allCompanies,
  onClose,
  onDownloadPdf,
}: ResearchReportModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const histYears = company.years.length ? company.years : [...HISTORICAL_YEARS];
  const n = histYears.length - 1;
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

  const upsidePct = company.assumptions.px > 0 ? (dPerp.px / company.assumptions.px - 1) * 100 : 0;
  const stanceLabel =
    upsidePct >= 15 ? 'Implied Upside' : upsidePct <= -10 ? 'Implied Downside' : 'Fair Value Range';

  const peerList = allCompanies
    .filter((c) => c.id !== company.id)
    .slice(0, 5);

  const scenarioLabel =
    SCENARIO_LABELS[company.assumptions.sc as ScenarioKey] ?? 'Custom';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Equity Research Report for ${company.name}`}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex flex-col items-center justify-start overflow-y-auto p-3 sm:p-6 print:p-0 print:bg-white"
    >
      {/* Modal toolbar (hidden in print) */}
      <div className="w-full max-w-[880px] flex flex-wrap items-center justify-between gap-2 mb-3 bg-[#0a0a0d] border border-[#272730] rounded-[6px] px-3 py-2 print:hidden">
        <div className="text-xs text-[#f4f4f6]">
          <strong className="text-white">Print-Ready Equity Research Report</strong> · {company.name} ({company.ticker})
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn pri text-xs py-1 px-3" onClick={onDownloadPdf}>
            Download PDF (.pdf)
          </button>
          <button type="button" className="btn text-xs py-1 px-3" onClick={() => window.print()}>
            Print / Save via Browser
          </button>
          <button type="button" className="btn text-xs py-1 px-2.5" onClick={onClose}>
            Close
          </button>
        </div>
      </div>

      {/* White paper institutional sheet */}
      <article
        id="research-pdf-sheet"
        className="modal-enter w-full max-w-[880px] bg-white text-[#0f172a] rounded-[6px] shadow-2xl overflow-hidden print:shadow-none print:rounded-none"
      >
        <header className="bg-[#0c0d12] text-white px-6 py-5 border-b border-[#334155]">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] tracking-wider uppercase text-[#cbd5e1] font-semibold">
            <span>Finlytics · Institutional Equity Research</span>
            <span>{new Date().toISOString().slice(0, 10)}</span>
          </div>
          <h1 className="text-[24px] leading-tight font-semibold tracking-tight text-white mt-1.5">
            {company.name} ({company.ticker})
          </h1>
          <div className="text-xs text-[#94a3b8] mt-1">
            {company.exchange ?? company.market ?? 'Exchange'} · {company.accountingStandard} ·{' '}
            {company.reportingBasis} · Units: {company.currency} {company.unitLabel} · Scenario: {scenarioLabel}
          </div>
        </header>

        <div className="p-6 space-y-5 text-[12px] leading-relaxed">
          {/* Valuation Callout Grid */}
          <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#f8fafc] border border-[#cbd5e1] rounded-[4px] p-3.5">
            <div>
              <div className="text-[11px] text-[#5e6472]">Current Price</div>
              <div className="text-[17px] font-bold num text-[#14161b]">
                {sym}
                {formatNumber(company.assumptions.px, company.currency)}
              </div>
              <div className="text-[11px] text-[#5e6472]">{stanceLabel}</div>
            </div>
            <div>
              <div className="text-[11px] text-[#5e6472]">DCF Target (Perpetuity)</div>
              <div className="text-[17px] font-bold num text-[#14161b]">
                {sym}
                {formatNumber(dPerp.px, company.currency)}
              </div>
              <div className={`text-[11px] font-semibold num ${upsidePct >= 0 ? 'text-[#157347]' : 'text-[#b42318]'}`}>
                {formatPercent(upsidePct)} vs CMP
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#5e6472]">Market Cap</div>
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
              <div className="text-[11px] text-[#5e6472]">Trading Multiples</div>
              <div className="text-[14px] font-bold num text-[#14161b] mt-0.5">
                P/E {formatMultiple(multiples.peRatio)} · P/B {formatMultiple(multiples.pbRatio)}
              </div>
              <div className="text-[11px] text-[#5e6472] num">
                EV/EBITDA {formatMultiple(multiples.evToEbitda)} · WACC {company.assumptions.w}%
              </div>
            </div>
          </section>

          {/* 1. Historical Financials */}
          <section>
            <h2 className="text-[13px] font-bold uppercase tracking-wider text-[#15171c] border-b-2 border-[#0f172a] pb-1 mb-2">
              1. Historical Financial Summary ({sym} {unitShort})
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

          {/* 2. Forecast & DCF */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <h2 className="text-[13px] font-bold uppercase tracking-wider text-[#15171c] border-b-2 border-[#0f172a] pb-1 mb-2">
                2. Five-Year Forecast ({scenarioLabel})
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
              <h2 className="text-[13px] font-bold uppercase tracking-wider text-[#15171c] border-b-2 border-[#0f172a] pb-1 mb-2">
                3. DCF & CAPM Cost of Capital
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
                </tbody>
              </table>
              <div className="text-[11px] text-[#4c5260] mt-1.5">
                CAPM WACC: Rf {waccInputs.riskFreeRatePct}% + Beta {waccInputs.beta} × ERP {waccInputs.equityRiskPremiumPct}% ={' '}
                <strong>Ke {wacc.costOfEquityPct}%</strong> · Computed WACC <strong>{wacc.waccPct}%</strong>
              </div>
            </div>
          </section>

          {/* 4. Peer Multiples */}
          {peerList.length > 0 && (
            <section>
              <h2 className="text-[13px] font-bold uppercase tracking-wider text-[#15171c] border-b-2 border-[#0f172a] pb-1 mb-2">
                4. Peer Group Multiples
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

          {/* 5. Risks & Sources */}
          <section>
            <h2 className="text-[13px] font-bold uppercase tracking-wider text-[#15171c] border-b-2 border-[#0f172a] pb-1 mb-2">
              {peerList.length > 0 ? '5.' : '4.'} Quantitative Flags & Sources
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
              {company.sourceUrls && company.sourceUrls.length > 0
                ? company.sourceUrls.map((s) => `${s.title} (${s.url})`).join(' · ')
                : company.filings.map((f) => `${f.fiscalYear} ${f.docType}: ${f.sourceFileName}`).join(' · ')}
            </div>
          </section>
        </div>
      </article>
    </div>
  );
}
