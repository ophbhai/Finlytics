import { useMemo } from 'react';
import { FileText, ShieldAlert, ShieldCheck, Sparkles } from 'lucide-react';
import {
  STATEMENT_SCHEMA,
  ROW_MAP,
  buildForecast,
  computeMarketMultiples,
  formatCell,
  formatMultiple,
  formatNumber,
  formatPercent,
  getCurrencySymbol,
  getForecastYears,
  getSeries,
  getShortUnitLabel,
  getValue,
} from '../finance/engine.ts';
import { HISTORICAL_YEARS, type CompanyProfile, type SeriesKey } from '../finance/types.ts';
import { CHART_PALETTE, ComboChart, MultiLineChart, Sparkline, StackedPercentChart } from './Charts.tsx';
import { GeminiInvestmentBriefCard } from './GeminiInvestmentBriefCard.tsx';
import { ForensicScorecard } from './ForensicScorecard.tsx';
import { CashFlowWaterfallCard } from './CashFlowWaterfallCard.tsx';
import { companyToYearlyFinancials, computeForensicReport } from '../utils/forensicEngine.ts';
import type { AppMode } from '../navigation.ts';
import type { InvestmentBrief } from './investmentBriefHelpers.ts';
import { ErrorBoundary } from './ErrorBoundary.tsx';

function isSafeSourceUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

interface DashboardViewProps {
  company: CompanyProfile;
  mode?: AppMode;
  showBriefCard?: boolean;
  investmentBrief?: InvestmentBrief | null;
  briefLoading?: boolean;
  briefError?: string | null;
  onRefreshBrief?: () => void;
  onDismissBrief?: () => void;
  onShowBrief?: () => void;
  onContinueAnalysis?: (brief: InvestmentBrief) => void;
  onAskCopilot?: (prompt: string) => void;
  onOpenForensics?: () => void;
  onOpenResearchMemo?: () => void;
}

export function DashboardView({
  company,
  mode = 'analysis',
  showBriefCard = false,
  investmentBrief = null,
  briefLoading = false,
  briefError = null,
  onRefreshBrief,
  onDismissBrief,
  onShowBrief,
  onContinueAnalysis,
  onAskCopilot,
  onOpenForensics,
  onOpenResearchMemo,
}: DashboardViewProps) {
  const inputs = company.inputs;
  const histYears = company.years.length ? company.years : [...HISTORICAL_YEARS];
  const fcYears = getForecastYears(histYears);
  const n = histYears.length - 1;
  const latestYr = histYears[n] ?? 'FY24';
  const sym = getCurrencySymbol(company.currency);

  const rev = getSeries(inputs, 'rev', histYears.length);
  const ebitda = getSeries(inputs, 'ebitda', histYears.length);
  const pat = getSeries(inputs, 'pat', histYears.length);
  const fcf = getSeries(inputs, 'fcf', histYears.length);
  const ebitdamPct = getSeries(inputs, 'ebitdam', histYears.length).map((v) => v * 100);
  const roeSeries = getSeries(inputs, 'roe', histYears.length);
  const ndSeries = getSeries(inputs, 'nd', histYears.length);
  const deSeries = getSeries(inputs, 'de', histYears.length);

  const revGrowthYoY = (rev[n] / rev[n - 1] - 1) * 100;
  const patGrowthYoY = (pat[n] / pat[n - 1] - 1) * 100;
  const marginDelta = ebitdamPct[n] - ebitdamPct[n - 1];
  const roeDelta = roeSeries[n] - roeSeries[n - 1];
  const ndImprovement = ndSeries[n - 1] - ndSeries[n];
  const fcfDelta = fcf[n] - fcf[n - 1];

  const forecast = buildForecast(inputs, company.assumptions, n, histYears);
  const multiples = computeMarketMultiples(inputs, company.assumptions, n);
  const unitShort = getShortUnitLabel(company.unitLabel);
  const combinedYears = [...histYears, ...fcYears];

  const forensicSummary = useMemo(() => {
    const isPublic = mode === 'analysis';
    const curr = companyToYearlyFinancials(company, n, isPublic);
    const prev = n >= 1 ? companyToYearlyFinancials(company, n - 1, isPublic) : undefined;
    return computeForensicReport(curr, prev, isPublic);
  }, [company, mode, n]);

  const kpis = [
    {
      label: `Revenue ${latestYr}`,
      value: `${sym}${formatNumber(rev[n], company.currency)}`,
      positive: revGrowthYoY >= 0,
      deltaText: `${formatPercent(revGrowthYoY)} YoY`,
      series: rev,
      color: CHART_PALETTE[0],
    },
    {
      label: 'EBITDA margin',
      value: formatPercent(ebitdamPct[n]),
      positive: marginDelta >= 0,
      deltaText: Number.isFinite(marginDelta) ? `${marginDelta >= 0 ? '+' : ''}${marginDelta.toFixed(1)} pts` : '—',
      series: ebitdamPct,
      color: CHART_PALETTE[1],
    },
    {
      label: 'Net profit',
      value: `${sym}${formatNumber(pat[n], company.currency)}`,
      positive: patGrowthYoY >= 0,
      deltaText: `${formatPercent(patGrowthYoY)} YoY`,
      series: pat,
      color: CHART_PALETTE[2],
    },
    {
      label: 'ROE',
      value: formatPercent(roeSeries[n] * 100),
      positive: roeDelta >= 0,
      deltaText: Number.isFinite(roeDelta) ? `${roeDelta >= 0 ? '+' : ''}${(roeDelta * 100).toFixed(1)} pts` : '—',
      series: roeSeries,
      color: CHART_PALETTE[3],
    },
    {
      label: 'Net debt / EBITDA',
      value: formatMultiple(ndSeries[n]),
      positive: ndImprovement >= 0,
      deltaText: Number.isFinite(ndImprovement)
        ? `${ndImprovement >= 0 ? '-' : '+'}${Math.abs(ndImprovement).toFixed(2)}x`
        : '—',
      series: ndSeries,
      color: CHART_PALETTE[0],
    },
    {
      label: 'Free cash flow',
      value: `${sym}${formatNumber(fcf[n], company.currency)}`,
      positive: fcfDelta >= 0,
      deltaText: Number.isFinite(fcfDelta)
        ? `${fcfDelta >= 0 ? '+' : ''}${formatNumber(fcfDelta, company.currency)}`
        : '—',
      series: fcf,
      color: CHART_PALETTE[1],
    },
  ];

  const costStructure = [
    { name: 'COGS / Materials', color: CHART_PALETTE[0], values: histYears.map((_, i) => (inputs.mat[i] / inputs.rev[i]) * 100) },
    { name: 'Employee', color: CHART_PALETTE[1], values: histYears.map((_, i) => (inputs.emp[i] / inputs.rev[i]) * 100) },
    { name: 'Other opex', color: CHART_PALETTE[2], values: histYears.map((_, i) => (inputs.oox[i] / inputs.rev[i]) * 100) },
    { name: 'D&A', color: CHART_PALETTE[4], values: histYears.map((_, i) => (inputs.da[i] / inputs.rev[i]) * 100) },
    { name: 'EBIT', color: CHART_PALETTE[3], values: histYears.map((_, i) => (getValue(inputs, 'ebit', i) / inputs.rev[i]) * 100) },
  ];

  const dupontRows: Array<{ label: string; values: string[] }> = [
    { label: 'Net margin', values: histYears.map((_, i) => formatPercent(getValue(inputs, 'patm', i) * 100)) },
    { label: 'Asset turnover', values: histYears.map((_, i) => formatMultiple(getValue(inputs, 'at', i))) },
    { label: 'Equity multiplier', values: histYears.map((_, i) => formatMultiple(getValue(inputs, 'ta', i) / inputs.equity[i])) },
    { label: 'ROE', values: histYears.map((_, i) => formatPercent(getValue(inputs, 'roe', i) * 100)) },
  ];

  const ratioGroups: Array<{
    group: string;
    items: Array<{ label: string; values: number[]; mode?: 'p' | 'x' } | SeriesKey>;
  }> = [
    {
      group: 'Growth',
      items: [
        { label: 'Revenue growth', values: rev.map((v, i) => (i ? v / rev[i - 1] - 1 : NaN)), mode: 'p' },
        { label: 'EBITDA growth', values: ebitda.map((v, i) => (i ? v / ebitda[i - 1] - 1 : NaN)), mode: 'p' },
        { label: 'PAT growth', values: pat.map((v, i) => (i ? v / pat[i - 1] - 1 : NaN)), mode: 'p' },
      ],
    },
    { group: 'Profitability', items: ['ebitdam', 'ebitm', 'roe', 'roce'] },
    { group: 'Liquidity', items: ['cr', 'qr'] },
    { group: 'Leverage', items: ['de', 'ic', 'nd'] },
    { group: 'Efficiency', items: ['at', 'it'] },
    { group: 'Cash flow', items: ['cfo', 'fcf'] },
  ];

  const safeSources =
    mode === 'analysis' ? (company.sourceUrls ?? []).filter((s) => isSafeSourceUrl(s.url)) : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2>Dashboard</h2>
          {onOpenForensics ? (
            <button
              type="button"
              onClick={onOpenForensics}
              className="inline-flex items-center gap-1.5 rounded-[5px] border px-2 py-0.5 text-[11px] font-medium font-num transition-colors cursor-pointer hover:border-[var(--border-strong)]"
              style={{
                background: forensicSummary.redFlags.length > 0 ? 'rgba(244, 63, 94, 0.08)' : 'rgba(16, 185, 129, 0.08)',
                borderColor: forensicSummary.redFlags.length > 0 ? 'rgba(244, 63, 94, 0.28)' : 'rgba(16, 185, 129, 0.28)',
                color: forensicSummary.redFlags.length > 0 ? 'var(--sem-neg)' : 'var(--sem-pos)',
              }}
              title="Open full Forensic Accounting & Earnings Quality scorecard"
            >
              {forensicSummary.redFlags.length > 0 ? (
                <ShieldAlert className="w-3.5 h-3.5" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5" />
              )}
              <span>
                F-Score {forensicSummary.piotroskiFScore}/9 ·{' '}
                {forensicSummary.redFlags.length > 0
                  ? `${forensicSummary.redFlags.length} Flag${forensicSummary.redFlags.length === 1 ? '' : 's'}`
                  : 'Clean'}
              </span>
            </button>
          ) : null}
          {mode === 'analysis' && !showBriefCard && onShowBrief && (
            <button
              type="button"
              onClick={onShowBrief}
              className="inline-flex items-center gap-1.5 rounded-[5px] border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer"
              style={{
                background: 'var(--mode-accent-soft)',
                borderColor: 'var(--mode-accent-border)',
                color: 'var(--mode-accent-text)',
              }}
            >
              <Sparkles className="w-3 h-3" />
              Show Verdict Card
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {onOpenResearchMemo && (
            <button
              type="button"
              onClick={onOpenResearchMemo}
              className="btn btn-tactile-press text-xs py-1 px-2.5 inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5 text-[var(--mode-accent)]" />
              Generate Research Memo
            </button>
          )}
          <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            {company.name} ({company.ticker}
            {mode === 'analysis' && company.exchange ? ` · ${company.exchange}` : ''}) ·{' '}
            {company.accountingStandard} ·{' '}
            {mode === 'company'
              ? company.isIllustrativeDemo
                ? 'Private demo workspace'
                : 'Uploaded company report'
              : company.isIllustrativeDemo
                ? 'Illustrative demo dataset'
                : safeSources.length > 0
                  ? 'Web market intelligence'
                  : 'Company dataset'}
          </span>
        </div>
      </div>

      {mode === 'analysis' && safeSources.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
          <span className="font-medium" style={{ color: 'var(--text-primary)' }}>Filing &amp; web sources:</span>
          {safeSources.slice(0, 5).map((src) => (
            <a
              key={src.url}
              href={src.url}
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:opacity-80 truncate max-w-[220px]"
              style={{ color: 'var(--mode-accent-text)', textDecorationColor: 'var(--mode-accent-border)' }}
              title={src.title}
            >
              {src.title}
            </a>
          ))}
        </div>
      )}

      {mode === 'analysis' && showBriefCard && onRefreshBrief && (
        <GeminiInvestmentBriefCard
          companyName={company.name}
          ticker={company.ticker}
          brief={investmentBrief}
          loading={briefLoading}
          error={briefError}
          onRefresh={onRefreshBrief}
          onDismiss={onDismissBrief}
          onContinueAnalysis={onContinueAnalysis}
        />
      )}

      <div className="grid grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-3">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="panel p-4 flex flex-col justify-between gap-2 hover:border-[var(--border-strong)]">
            <div className="text-[11px] font-medium uppercase tracking-[0.06em] whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
              {kpi.label}
            </div>
            <div className="text-[21px] font-semibold num leading-tight" style={{ color: 'var(--tx-strong)' }}>
              {kpi.value}
            </div>
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className={`num whitespace-nowrap ${kpi.positive ? 'delta-pill-pos' : 'delta-pill-neg'}`}>
                {kpi.positive ? '▲' : '▼'} {kpi.deltaText}
              </span>
              <Sparkline values={kpi.series} color={kpi.color} />
            </div>
          </div>
        ))}
      </div>

      {mode === 'analysis' && (
        <div className="panel px-4 py-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
          <div className="text-[10.5px] uppercase tracking-[0.08em] font-semibold" style={{ color: 'var(--text-muted)' }}>
            Market Multiples
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs">
            <div>
              <span className="mr-1.5" style={{ color: 'var(--text-muted)' }}>Share price</span>
              <span className="num font-semibold" style={{ color: 'var(--tx-strong)' }}>
                {sym}
                {formatNumber(company.assumptions.px, company.currency)}
              </span>
            </div>
            <div>
              <span className="mr-1.5" style={{ color: 'var(--text-muted)' }}>Market cap</span>
              <span className="num font-semibold" style={{ color: 'var(--tx-strong)' }}>
                {sym}
                {formatNumber(multiples.marketCap, company.currency)} {unitShort}
              </span>
            </div>
            <div>
              <span className="mr-1.5" style={{ color: 'var(--text-muted)' }}>P/E</span>
              <span className="num font-semibold" style={{ color: 'var(--tx-strong)' }}>{formatMultiple(multiples.peRatio)}</span>
            </div>
            <div>
              <span className="mr-1.5" style={{ color: 'var(--text-muted)' }}>P/B</span>
              <span className="num font-semibold" style={{ color: 'var(--tx-strong)' }}>{formatMultiple(multiples.pbRatio)}</span>
            </div>
            <div>
              <span className="mr-1.5" style={{ color: 'var(--text-muted)' }}>EV / EBITDA</span>
              <span className="num font-semibold" style={{ color: 'var(--tx-strong)' }}>{formatMultiple(multiples.evToEbitda)}</span>
            </div>
            {typeof company.marketMetrics?.beta === 'number' && Number.isFinite(company.marketMetrics.beta) && (
              <div>
                <span className="mr-1.5" style={{ color: 'var(--text-muted)' }}>Beta (1Y)</span>
                <span className="num font-semibold" style={{ color: 'var(--tx-strong)' }}>
                  {company.marketMetrics.beta.toFixed(2)}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-12 gap-4">
        <div className="panel col-span-12 lg:col-span-8">
          <div className="ph">
            Revenue and EBITDA
            <span>{sym} {company.unitLabel} · shaded = {company.assumptions.sc} forecast</span>
          </div>
          <div className="pb">
            <ErrorBoundary moduleName="Revenue & EBITDA Chart" compact resetKey={company.id}>
              <ComboChart
                labels={combinedYears}
                bars={[
                  { name: 'Revenue', color: CHART_PALETTE[0], values: [...rev, ...forecast.map((x) => x.rev)] },
                  { name: 'EBITDA', color: CHART_PALETTE[1], values: [...ebitda, ...forecast.map((x) => x.ebitda)] },
                ]}
                line={{
                  name: 'EBITDA margin',
                  color: CHART_PALETTE[3],
                  values: [...ebitdamPct, ...forecast.map((x) => x.mg)],
                }}
                forecastStartIndex={histYears.length}
                currency={company.currency}
                ariaLabel={`Revenue and EBITDA ${histYears.length}-year actual and ${fcYears.length}-year forecast combo chart`}
              />
            </ErrorBoundary>
          </div>
        </div>

        <div className="panel col-span-12 lg:col-span-4">
          <div className="ph">
            Cost structure
            <span>% of revenue</span>
          </div>
          <div className="pb">
            <ErrorBoundary moduleName="Cost Structure Chart" compact resetKey={company.id}>
              <StackedPercentChart
                labels={histYears}
                series={costStructure}
                ariaLabel={`${histYears.length}-year cost structure breakdown`}
              />
            </ErrorBoundary>
          </div>
        </div>

        <div className={`panel col-span-12 md:col-span-6 ${histYears.length > 6 ? 'lg:col-span-6' : 'lg:col-span-3'}`}>
          <div className="ph">
            Cash flow vs profit
            <span>{sym} {company.unitLabel}</span>
          </div>
          <div className="pb">
            <ErrorBoundary moduleName="Cash Flow Chart" compact resetKey={company.id}>
              <ComboChart
                labels={histYears}
                bars={[
                  { name: 'Net profit', color: CHART_PALETTE[2], values: pat },
                  { name: 'Operating cash flow', color: CHART_PALETTE[1], values: inputs.cfo },
                  { name: 'Free cash flow', color: CHART_PALETTE[3], values: fcf },
                ]}
                currency={company.currency}
                ariaLabel="Cash flow versus net profit"
              />
            </ErrorBoundary>
          </div>
        </div>

        <div className={`panel col-span-12 md:col-span-6 ${histYears.length > 6 ? 'lg:col-span-6' : 'lg:col-span-4'}`}>
          <div className="ph">
            Leverage
            <span>times</span>
          </div>
          <div className="pb">
            <ErrorBoundary moduleName="Leverage Chart" compact resetKey={company.id}>
              <MultiLineChart
                labels={histYears}
                series={[
                  { name: 'Debt / equity', color: CHART_PALETTE[0], values: deSeries },
                  { name: 'Net debt / EBITDA', color: CHART_PALETTE[4], values: ndSeries },
                ]}
                zeroBase
                formatValue={formatMultiple}
                ariaLabel="Debt to equity and net debt to EBITDA trend"
              />
            </ErrorBoundary>
          </div>
        </div>

        <div className={`panel col-span-12 ${histYears.length > 6 ? 'lg:col-span-12' : 'lg:col-span-5'}`}>
          <div className="ph">
            DuPont ROE
            <span>decomposition</span>
          </div>
          <div className="overflow-x-auto">
            <table className="fs-table num text-[12px]">
              <thead>
                <tr>
                  <th style={{ padding: '6px 8px' }} />
                  {histYears.map((y) => (
                    <th key={y} style={{ padding: '6px 6px' }}>{y}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dupontRows.map((row) => (
                  <tr key={row.label} className={row.label === 'ROE' ? 'b' : ''}>
                    <td style={{ padding: '6px 8px' }}>{row.label}</td>
                    {row.values.map((val, i) => (
                      <td key={i} style={{ padding: '6px 6px' }}>{val}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel col-span-12">
          <div className="ph">
            Ratio analysis
            <span>{histYears.length}-year ({histYears[0]}–{latestYr}) · liquidity uses proxy current items</span>
          </div>
          <div className="overflow-auto max-h-[60vh]">
            <table className="fs-table num">
              <thead>
                <tr>
                  <th>Metric</th>
                  {histYears.map((y) => (
                    <th key={y}>{y}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ratioGroups.map((grp) => (
                  <FragmentGroup
                    key={grp.group}
                    group={grp.group}
                    items={grp.items}
                    inputs={inputs}
                    currency={company.currency}
                    yearCount={histYears.length}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="col-span-12">
          <ErrorBoundary moduleName="Cash Flow Waterfall" compact resetKey={company.id}>
            <CashFlowWaterfallCard company={company} />
          </ErrorBoundary>
        </div>

        <div className="col-span-12">
          <ForensicScorecard
            company={company}
            mode={mode}
            compact
            onAskCopilot={onAskCopilot}
            onOpenFull={onOpenForensics}
          />
        </div>
      </div>
    </div>
  );
}

function FragmentGroup({
  group,
  items,
  inputs,
  currency,
  yearCount,
}: {
  group: string;
  items: Array<{ label: string; values: number[]; mode?: 'p' | 'x' } | SeriesKey>;
  inputs: CompanyProfile['inputs'];
  currency: string;
  yearCount: number;
}) {
  return (
    <>
      <tr className="h">
        <td colSpan={yearCount + 1}>{group}</td>
      </tr>
      {items.map((item) => {
        if (typeof item === 'string') {
          const def = ROW_MAP[item] ?? STATEMENT_SCHEMA.find((r) => r.id === item);
          const vals = getSeries(inputs, item, yearCount);
          return (
            <tr key={item}>
              <td>{def?.l ?? item}</td>
              {vals.map((v, i) => (
                <td key={i}>{formatCell({ m: def?.m }, v, currency)}</td>
              ))}
            </tr>
          );
        }
        return (
          <tr key={item.label}>
            <td>{item.label}</td>
            {item.values.map((v, i) => (
              <td key={i}>{formatCell({ m: item.mode }, v, currency)}</td>
            ))}
          </tr>
        );
      })}
    </>
  );
}
