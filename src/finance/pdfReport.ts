import { jsPDF } from 'jspdf';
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
  getShortUnitLabel,
  getValue,
} from './engine.ts';
import { HISTORICAL_YEARS, type CompanyProfile } from './types.ts';

function pdfCurrencyPrefix(currency = 'INR'): string {
  const c = currency.toUpperCase();
  if (c === 'USD') return 'USD ';
  if (c === 'EUR') return 'EUR ';
  if (c === 'GBP') return 'GBP ';
  return 'INR ';
}

function asciiClean(text: string): string {
  return text
    .replace(/₹/g, 'INR ')
    .replace(/–|—/g, '-')
    .replace(/×/g, 'x')
    .replace(/·/g, '|')
    .replace(/Δ/g, 'Chg ')
    .replace(/[^\x20-\x7E\n]/g, ' ');
}

export function buildEquityResearchPdfBytes(
  company: CompanyProfile,
  peerCompanies: CompanyProfile[] = [],
): Uint8Array {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentW = pageW - margin * 2;
  let y = 16;

  const histYears = company.years.length ? company.years : [...HISTORICAL_YEARS];
  const n = histYears.length - 1;
  const latestYr = histYears[n] ?? 'FY24';
  const curPrefix = pdfCurrencyPrefix(company.currency);
  const unitShort = getShortUnitLabel(company.unitLabel);

  const multiples = computeMarketMultiples(company.inputs, company.assumptions, n);
  const dcfPerp = computeDcf(company.inputs, company.assumptions, {
    lastIndex: n,
    historicalYears: histYears,
  });
  const dcfExit = computeDcf(company.inputs, company.assumptions, {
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

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageH - 16) {
      doc.addPage();
      y = 16;
    }
  };

  const drawSectionHeading = (title: string) => {
    ensureSpace(14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(asciiClean(title.toUpperCase()), margin, y);
    y += 1.8;
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.5);
    doc.line(margin, y, margin + contentW, y);
    y += 5;
  };

  const drawTable = (
    headers: string[],
    rows: string[][],
    colWidths: number[],
    alignRightCols: number[] = [],
  ) => {
    const rowH = 5.6;
    ensureSpace(rowH * 2 + 4);

    // Header bar
    doc.setFillColor(242, 243, 247);
    doc.rect(margin, y - 3.8, contentW, rowH, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(55, 60, 72);
    let x = margin + 1.5;
    headers.forEach((h, i) => {
      const text = asciiClean(h);
      if (alignRightCols.includes(i)) {
        doc.text(text, x + colWidths[i] - 3, y, { align: 'right' });
      } else {
        doc.text(text, x, y);
      }
      x += colWidths[i];
    });
    y += rowH - 0.8;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    rows.forEach((row, rIdx) => {
      ensureSpace(rowH + 2);
      if (rIdx % 2 === 1) {
        doc.setFillColor(250, 250, 252);
        doc.rect(margin, y - 3.8, contentW, rowH, 'F');
      }
      doc.setTextColor(28, 30, 36);
      let cx = margin + 1.5;
      row.forEach((cell, i) => {
        const clipped = asciiClean(cell).slice(0, 44);
        if (alignRightCols.includes(i)) {
          doc.text(clipped, cx + colWidths[i] - 3, y, { align: 'right' });
        } else {
          doc.text(clipped, cx, y);
        }
        cx += colWidths[i];
      });
      doc.setDrawColor(230, 232, 238);
      doc.setLineWidth(0.15);
      doc.line(margin, y + 1.5, margin + contentW, y + 1.5);
      y += rowH;
    });
    y += 3;
  };

  // --- Top Institutional Masthead ---
  doc.setFillColor(12, 13, 18);
  doc.rect(0, 0, pageW, 28, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(248, 250, 252);
  doc.text('FINSIGHT AI  |  INSTITUTIONAL EQUITY RESEARCH NOTE', margin, 9);
  doc.setTextColor(180, 186, 198);
  doc.setFont('helvetica', 'normal');
  doc.text(
    asciiClean(
      `${company.accountingStandard} | ${company.reportingBasis} | Units: ${company.currency} ${company.unitLabel} | Date: ${new Date().toISOString().slice(0, 10)}`,
    ),
    margin,
    23.5,
  );
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(255, 255, 255);
  doc.text(asciiClean(`${company.name} (${company.ticker})`), margin, 17.5);
  y = 36;

  // --- Valuation & Multiples Summary Banner ---
  const upsidePct = company.assumptions.px > 0 ? (dcfPerp.px / company.assumptions.px - 1) * 100 : 0;
  const stance =
    upsidePct >= 15 ? 'IMPLIED UPSIDE (>15%)' : upsidePct <= -10 ? 'IMPLIED DOWNSIDE' : 'FAIRLY VALUED RANGE';
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.rect(margin, y - 4, contentW, 20, 'FD');

  const kpiCols = [
    ['Current Price', `${curPrefix}${formatNumber(company.assumptions.px, company.currency)}`],
    ['DCF Target (Perp)', `${curPrefix}${formatNumber(dcfPerp.px, company.currency)} (${formatPercent(upsidePct)})`],
    ['Market Cap', `${curPrefix}${formatNumber(multiples.marketCap, company.currency)} ${unitShort}`],
    ['P/E | P/B | EV/EBITDA', `${formatMultiple(multiples.peRatio)} | ${formatMultiple(multiples.pbRatio)} | ${formatMultiple(multiples.evToEbitda)}`],
  ];
  kpiCols.forEach(([lbl, val], idx) => {
    const bx = margin + 3 + idx * (contentW / 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(asciiClean(lbl), bx, y + 1);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(asciiClean(val), bx, y + 7);
  });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(30, 41, 59);
  doc.text(
    asciiClean(
      `Model Stance: ${stance}  |  Scenario: ${SCENARIO_LABELS[company.assumptions.sc as keyof typeof SCENARIO_LABELS] ?? 'Custom'}  |  WACC: ${company.assumptions.w}% (CAPM: ${wacc.waccPct}%)`,
    ),
    margin + 3,
    y + 13,
  );
  y += 23;

  // --- 1. Historical Financial Summary ---
  drawSectionHeading(`1. Historical Financial Performance (${curPrefix}${unitShort})`);
  const displayHistIndices =
    histYears.length > 8 ? histYears.map((_, i) => i).slice(-8) : histYears.map((_, i) => i);
  const pdfHistYears = displayHistIndices.map((i) => histYears[i]);
  const yrCount = pdfHistYears.length;
  const labelW = 46;
  const yrW = (contentW - labelW) / yrCount;
  const histHeaders = ['Line Item', ...pdfHistYears];
  const histAlign = pdfHistYears.map((_, i) => i + 1);
  const histColWidths = [labelW, ...pdfHistYears.map(() => yrW)];
  const histMetricRows: Array<{ label: string; id: Parameters<typeof getValue>[1]; pct?: boolean }> = [
    { label: 'Revenue from operations', id: 'rev' },
    { label: 'EBITDA', id: 'ebitda' },
    { label: 'EBITDA margin %', id: 'ebitdam', pct: true },
    { label: 'EBIT', id: 'ebit' },
    { label: 'Profit after tax (PAT)', id: 'pat' },
    { label: 'Cash from operations (CFO)', id: 'cfo' },
    { label: 'Capital expenditure', id: 'capex' },
    { label: 'Free cash flow (FCF)', id: 'fcf' },
    { label: 'Total borrowings', id: 'debt' },
    { label: 'Total equity', id: 'equity' },
    { label: 'Return on equity (ROE %)', id: 'roe', pct: true },
  ];
  const histTableRows = histMetricRows.map((m) => [
    m.label,
    ...displayHistIndices.map((idx) => {
      const val = getValue(company.inputs, m.id, idx);
      return m.pct ? formatPercent(val * 100) : formatNumber(val, company.currency);
    }),
  ]);
  drawTable(histHeaders, histTableRows, histColWidths, histAlign);

  // --- 2. Five-Year Financial Forecast ---
  drawSectionHeading(
    `2. Five-Year Projections (${SCENARIO_LABELS[company.assumptions.sc as keyof typeof SCENARIO_LABELS] ?? 'Custom'} Scenario)`,
  );
  const fcHeaders = ['Projected Metric', ...forecast.map((f) => f.y)];
  const fcColW = [labelW, ...forecast.map(() => (contentW - labelW) / 5)];
  const fcRows = [
    ['Revenue', ...forecast.map((f) => formatNumber(f.rev, company.currency))],
    ['EBITDA', ...forecast.map((f) => formatNumber(f.ebitda, company.currency))],
    ['EBITDA margin %', ...forecast.map((f) => formatPercent(f.mg))],
    ['EBIT', ...forecast.map((f) => formatNumber(f.ebit, company.currency))],
    ['Capex', ...forecast.map((f) => formatNumber(f.capex, company.currency))],
    ['Unlevered FCF (FCFF)', ...forecast.map((f) => formatNumber(f.fcff, company.currency))],
  ];
  drawTable(fcHeaders, fcRows, fcColW, [1, 2, 3, 4, 5]);

  // --- 3. Valuation & Cost of Capital Bridge ---
  drawSectionHeading('3. DCF Valuation Bridge & CAPM Cost of Capital');
  const dcfHeaders = ['Valuation Component', 'Perpetuity Growth', `Exit Multiple (${company.assumptions.xm}x)`];
  const dcfRows = [
    ['Sum of PV of FCFF (5Y)', formatNumber(dcfPerp.pv, company.currency), formatNumber(dcfExit.pv, company.currency)],
    ['PV of Terminal Value', formatNumber(dcfPerp.pvtv, company.currency), formatNumber(dcfExit.pvtv, company.currency)],
    ['Enterprise Value (EV)', formatNumber(dcfPerp.ev, company.currency), formatNumber(dcfExit.ev, company.currency)],
    ['(-) Net Debt', formatNumber(dcfPerp.nd, company.currency), formatNumber(dcfExit.nd, company.currency)],
    ['Implied Equity Value', formatNumber(dcfPerp.eq, company.currency), formatNumber(dcfExit.eq, company.currency)],
    [`Implied Share Price (${curPrefix.trim()})`, formatNumber(dcfPerp.px, company.currency), formatNumber(dcfExit.px, company.currency)],
    [
      'CAPM Inputs (Rf / Beta / ERP)',
      `${waccInputs.riskFreeRatePct}% / ${waccInputs.beta} / ${waccInputs.equityRiskPremiumPct}%`,
      `Ke ${wacc.costOfEquityPct}% | WACC ${wacc.waccPct}%`,
    ],
  ];
  drawTable(dcfHeaders, dcfRows, [74, 54, 54], [1, 2]);

  // --- 4. Peer Trading Multiples (if peers available) ---
  const compsList = [
    company,
    ...peerCompanies.filter((p) => p.id !== company.id && p.ticker !== company.ticker),
  ].slice(0, 6);
  if (compsList.length > 1) {
    drawSectionHeading('4. Peer Trading Multiples (Reported Units)');
    const compHeaders = ['Company', 'Mkt Cap', 'EV/EBITDA', 'P/E', 'P/B', 'EBITDA %', 'ROE %'];
    const compRows = compsList.map((c) => {
      const cy = c.years.length ? c.years : [...HISTORICAL_YEARS];
      const cn = cy.length - 1;
      const cm = computeMarketMultiples(c.inputs, c.assumptions, cn);
      const cp = pdfCurrencyPrefix(c.currency);
      const cu = getShortUnitLabel(c.unitLabel);
      return [
        `${c.ticker} (${c.currency})`,
        cm.marketCap > 0 ? `${cp}${formatNumber(cm.marketCap, c.currency)} ${cu}` : '-',
        formatMultiple(cm.evToEbitda),
        formatMultiple(cm.peRatio),
        formatMultiple(cm.pbRatio),
        formatPercent(getValue(c.inputs, 'ebitdam', cn) * 100),
        formatPercent(getValue(c.inputs, 'roe', cn) * 100),
      ];
    });
    drawTable(compHeaders, compRows, [38, 38, 22, 20, 20, 22, 22], [1, 2, 3, 4, 5, 6]);
  }

  // --- 5. Risk & Compliance Flags ---
  drawSectionHeading(compsList.length > 1 ? '5. Risk & Quantitative Flags' : '4. Risk & Quantitative Flags');
  const riskHeaders = ['Severity', 'Area', 'Finding', 'Evidence'];
  const riskRows = flags.slice(0, 8).map((f) => [
    f.severity === 'hi' ? 'HIGH' : f.severity === 'me' ? 'MEDIUM' : 'OK',
    f.area,
    f.finding,
    f.evidence || '-',
  ]);
  drawTable(riskHeaders, riskRows, [20, 30, 88, 44], []);

  // --- Footer / Citations ---
  ensureSpace(22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(55, 60, 72);
  doc.text('SOURCES & DISCLOSURE NOTICE', margin, y);
  y += 4;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(95, 100, 112);

  const srcText =
    company.sourceUrls && company.sourceUrls.length > 0
      ? company.sourceUrls.map((s) => `${s.title}: ${s.url}`).join(' | ')
      : company.filings.map((f) => `${f.fiscalYear} ${f.docType}: ${f.sourceFileName}`).join(' | ');
  const wrappedSrc = doc.splitTextToSize(asciiClean(srcText || 'Uploaded financial statements'), contentW);
  doc.text(wrappedSrc.slice(0, 4), margin, y);
  y += Math.min(4, wrappedSrc.length) * 3.5 + 2;
  doc.text(
    'Generated by FinSight AI. Figures reflect extracted filings, live exchange quotes, and user model assumptions. Verify primary filings before investment action.',
    margin,
    y,
  );

  return new Uint8Array(doc.output('arraybuffer'));
}
