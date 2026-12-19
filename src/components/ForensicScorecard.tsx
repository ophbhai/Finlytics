import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  companyToYearlyFinancials,
  computeForensicReport,
  type RedFlag,
} from '../utils/forensicEngine.ts';
import type { CompanyProfile } from '../finance/types.ts';
import type { AppMode } from '../navigation.ts';

interface ForensicScorecardProps {
  company: CompanyProfile;
  mode?: AppMode;
  compact?: boolean;
  onAskCopilot?: (prompt: string) => void;
  onOpenFull?: () => void;
}

const SEVERITY_STYLE: Record<RedFlag['severity'], string> = {
  High: 'bg-rose-500/12 text-rose-600 dark:text-rose-300 border-rose-500/30',
  Medium: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30',
  Watch: 'bg-zinc-500/12 text-zinc-700 dark:text-zinc-300 border-zinc-500/30',
};

export function ForensicScorecard({
  company,
  mode = 'analysis',
  compact = false,
  onAskCopilot,
  onOpenFull,
}: ForensicScorecardProps) {
  const [beneishOpen, setBeneishOpen] = useState(!compact);
  const [selectedCheckIdx, setSelectedCheckIdx] = useState<number>(0);

  const isPublicCompany = mode === 'analysis';
  const lastIdx = Math.max(0, company.years.length - 1);
  const latestYear = company.years[lastIdx] ?? 'Latest';

  const report = useMemo(() => {
    const curr = companyToYearlyFinancials(company, lastIdx, isPublicCompany);
    const prev = lastIdx >= 1 ? companyToYearlyFinancials(company, lastIdx - 1, isPublicCompany) : undefined;
    return computeForensicReport(curr, prev, isPublicCompany);
  }, [company, lastIdx, isPublicCompany]);

  const beneishSafe = report.beneishZone === 'Safe';
  const altmanSafe = report.altmanZone === 'Safe Zone';
  const altmanGrey = report.altmanZone === 'Grey Zone';
  const altmanLabel = report.altmanFormula === 'public' ? 'Altman Z-Score' : "Altman Z'-Score";
  const altmanThreshold = report.altmanFormula === 'public' ? '> 2.99 safe' : '> 2.90 safe';
  const activeCheck = report.piotroskiChecks[selectedCheckIdx] ?? report.piotroskiChecks[0];

  const cfoPct = report.cfoToPat !== null ? report.cfoToPat * 100 : null;
  const fcfPct = report.fcfToEbitda !== null ? report.fcfToEbitda * 100 : null;
  const cashTier =
    cfoPct !== null && cfoPct >= 95 && (fcfPct === null || fcfPct >= 50)
      ? 'High Quality'
      : (cfoPct !== null && cfoPct < 70) || (fcfPct !== null && fcfPct < 25)
        ? 'Divergent'
        : 'Balanced';

  const ask = (prompt: string) => {
    if (onAskCopilot) onAskCopilot(prompt);
  };

  return (
    <section
      aria-label="Forensic Accounting and Earnings Quality"
      className="panel p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[var(--mode-accent)]" aria-hidden="true" />
            <h3 className="text-[14px] font-semibold tracking-tight text-[var(--text-primary)]">
              Forensic Accounting &amp; Earnings Quality
            </h3>
            <span className="font-mono text-[11px] text-[var(--text-muted)]">
              · {latestYear} · {isPublicCompany ? 'Public Formula' : 'Private Z′ Model'}
            </span>
          </div>
          <p className="text-[12px] text-[var(--text-muted)] mt-0.5">
            {isPublicCompany
              ? 'Earnings-manipulation screening, public solvency zone, 9-point Piotroski meter, and cash conversion diagnostics.'
              : 'Private-company earnings quality, Z′-Score solvency stress test, 9-point Piotroski strength, and cash backing.'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {report.redFlags.length > 0 ? (
            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-rose-600 dark:text-rose-300">
              <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
              {report.redFlags.length} Flag{report.redFlags.length === 1 ? '' : 's'}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-emerald-600 dark:text-emerald-300">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              Clean Screen
            </span>
          )}
          {compact && onOpenFull && (
            <button
              type="button"
              onClick={onOpenFull}
              className="btn-magnetic-arrow text-[11.5px] font-medium text-[var(--mode-accent)] px-1.5 py-1 cursor-pointer bg-transparent border-0"
            >
              Full Forensics <span className="btn-arrow">→</span>
            </button>
          )}
        </div>
      </div>

      {/* 4 Equal-Height KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 items-stretch">
        {/* Beneish M-Score */}
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 flex flex-col justify-between h-full">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] uppercase tracking-[0.08em] font-semibold text-[var(--text-muted)]">
                Beneish M-Score
              </span>
              <span
                className={`font-mono text-[10.5px] font-semibold ${
                  report.beneishMScore === null
                    ? 'text-[var(--text-muted)]'
                    : beneishSafe
                      ? 'text-emerald-600 dark:text-emerald-300'
                      : 'text-rose-600 dark:text-rose-300'
                }`}
              >
                {report.beneishZone === 'Insufficient Data' ? 'N/A' : report.beneishZone}
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono tabular-nums text-[22px] font-semibold text-[var(--text-primary)]">
                {report.beneishMScore !== null ? report.beneishMScore.toFixed(2) : '—'}
              </span>
              <span className="font-mono text-[10.5px] text-[var(--text-muted)]">
                &lt; -1.78 safe
              </span>
            </div>
            <p className="text-[11px] text-[var(--text-secondary)] mt-1">
              {beneishSafe
                ? 'Low earnings manipulation probability'
                : report.beneishMScore === null
                  ? 'Requires prior year comparative data'
                  : 'Above -1.78 — inspect accruals & DSRI'}
            </p>
          </div>
          {!compact && report.beneishVariables.length > 0 && (
            <button
              type="button"
              onClick={() => setBeneishOpen((v) => !v)}
              aria-expanded={beneishOpen}
              className="mt-2.5 inline-flex items-center justify-between text-[11px] font-medium text-[var(--mode-accent)] hover:opacity-85 cursor-pointer pt-2 border-t border-[var(--border-subtle)] bg-transparent border-x-0 border-b-0"
            >
              <span>8-Variable Breakdown</span>
              {beneishOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>

        {/* Altman Z-Score / Z'-Score */}
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 flex flex-col justify-between h-full">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] uppercase tracking-[0.08em] font-semibold text-[var(--text-muted)]">
                {altmanLabel}
              </span>
              <span
                className={`font-mono text-[10.5px] font-semibold ${
                  report.altmanZScore === null
                    ? 'text-[var(--text-muted)]'
                    : altmanSafe
                      ? 'text-emerald-600 dark:text-emerald-300'
                      : altmanGrey
                        ? 'text-amber-600 dark:text-amber-300'
                        : 'text-rose-600 dark:text-rose-300'
                }`}
              >
                {report.altmanZone === 'Insufficient Data' ? 'N/A' : report.altmanZone}
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono tabular-nums text-[22px] font-semibold text-[var(--text-primary)]">
                {report.altmanZScore !== null ? report.altmanZScore.toFixed(2) : '—'}
              </span>
              <span className="font-mono text-[10.5px] text-[var(--text-muted)]">
                {altmanThreshold}
              </span>
            </div>
          </div>
          <div className="mt-3">
            <div className="relative h-2 rounded-full overflow-hidden bg-[var(--bg-hover)] flex">
              <div className="w-[36%] bg-rose-500/60" title="Distress Zone" />
              <div className="w-[24%] bg-amber-500/65" title="Grey Zone" />
              <div className="w-[40%] bg-emerald-500/65" title="Safe Zone" />
              {report.altmanZScore !== null && (
                <div
                  className="absolute top-0 bottom-0 w-1 rounded bg-white shadow ring-1 ring-black/40 transition-all duration-300"
                  style={{ left: `${Math.max(2, Math.min(97, (report.altmanZScore / 5) * 100))}%` }}
                />
              )}
            </div>
            <div className="flex justify-between font-mono text-[9.5px] text-[var(--text-muted)] mt-1">
              <span>0</span>
              <span>{report.altmanFormula === 'public' ? '1.81' : '1.23'}</span>
              <span>{report.altmanFormula === 'public' ? '2.99' : '2.90'}</span>
              <span>5.0+</span>
            </div>
          </div>
        </div>

        {/* Piotroski F-Score */}
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 flex flex-col justify-between h-full">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] uppercase tracking-[0.08em] font-semibold text-[var(--text-muted)]">
                Piotroski F-Score
              </span>
              <span
                className={`font-mono text-[10.5px] font-semibold ${
                  report.piotroskiFScore >= 7
                    ? 'text-emerald-600 dark:text-emerald-300'
                    : report.piotroskiFScore >= 4
                      ? 'text-amber-600 dark:text-amber-300'
                      : 'text-rose-600 dark:text-rose-300'
                }`}
              >
                {report.piotroskiFScore >= 7 ? 'Strong' : report.piotroskiFScore >= 4 ? 'Moderate' : 'Weak'}
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="font-mono tabular-nums text-[22px] font-semibold text-[var(--text-primary)]">
                {report.piotroskiFScore}
              </span>
              <span className="font-mono text-[13px] text-[var(--text-muted)]">/ 9</span>
            </div>
          </div>
          <div className="mt-2.5">
            <div className="flex items-center gap-1.5" role="group" aria-label="Piotroski 9-point checks">
              {report.piotroskiChecks.map((chk, idx) => {
                const isSelected = selectedCheckIdx === idx;
                return (
                  <button
                    key={chk.label}
                    type="button"
                    onClick={() => setSelectedCheckIdx(idx)}
                    title={`${chk.label}: ${chk.passed ? 'Pass' : 'Fail'} (${chk.detail})`}
                    aria-label={`${chk.label} ${chk.passed ? 'passed' : 'failed'}`}
                    className={`h-2.5 flex-1 rounded-full transition-all duration-150 cursor-pointer border-0 ${
                      chk.passed ? 'bg-[var(--mode-accent)]' : 'bg-[var(--bg-hover)]'
                    } ${isSelected ? 'ring-2 ring-[var(--text-primary)]/40 scale-y-125' : 'hover:opacity-85'}`}
                  />
                );
              })}
            </div>
            <p className="font-mono text-[10.5px] text-[var(--text-secondary)] mt-1.5 truncate">
              {activeCheck ? `${activeCheck.passed ? '✓' : '✕'} ${activeCheck.label}: ${activeCheck.detail}` : ''}
            </p>
          </div>
        </div>

        {/* Cash Conversion Quality */}
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 flex flex-col justify-between h-full">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] uppercase tracking-[0.08em] font-semibold text-[var(--text-muted)]">
                Cash Conversion
              </span>
              <span
                className={`font-mono text-[10.5px] font-semibold ${
                  cashTier === 'High Quality'
                    ? 'text-emerald-600 dark:text-emerald-300'
                    : cashTier === 'Balanced'
                      ? 'text-amber-600 dark:text-amber-300'
                      : 'text-rose-600 dark:text-rose-300'
                }`}
              >
                {cashTier}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2.5">
              <div>
                <div className="font-mono text-[10px] text-[var(--text-muted)]">CFO / PAT</div>
                <div className="font-mono tabular-nums text-[19px] font-semibold text-[var(--text-primary)]">
                  {cfoPct !== null && Number.isFinite(cfoPct) ? `${cfoPct.toFixed(1)}%` : '—'}
                </div>
              </div>
              <div>
                <div className="font-mono text-[10px] text-[var(--text-muted)]">FCF / EBITDA</div>
                <div className="font-mono tabular-nums text-[19px] font-semibold text-[var(--text-primary)]">
                  {fcfPct !== null && Number.isFinite(fcfPct) ? `${fcfPct.toFixed(1)}%` : '—'}
                </div>
              </div>
            </div>
          </div>
          <p className="text-[11px] text-[var(--text-secondary)] mt-1.5 leading-snug">
            {cashTier === 'High Quality'
              ? 'Operating cash strongly backs reported profit.'
              : cashTier === 'Divergent'
                ? 'Gap between reported profit and realized cash.'
                : 'Cash generation broadly tracks accrual profit.'}
          </p>
        </div>
      </div>

      {/* Expandable Beneish 8-Variable Breakdown */}
      {!compact && beneishOpen && report.beneishVariables.length > 0 && (
        <div className="mt-3.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-base)] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <span className="text-[11.5px] font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-[var(--mode-accent)]" aria-hidden="true" />
              Beneish M-Score — 8-Variable Forensic Decomposition
            </span>
            <span className="font-mono text-[10px] text-[var(--text-muted)]">
              M = −4.84 + 0.92·DSRI + 0.528·GMI + 0.404·AQI + 0.892·SGI + 0.115·DEPI − 0.172·SGAI + 4.679·TATA − 0.327·LVGI
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {report.beneishVariables.map((comp) => (
              <div
                key={comp.code}
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-semibold text-[var(--mode-accent)]">
                    {comp.code}
                  </span>
                  <span className="font-mono tabular-nums text-[13px] font-semibold text-[var(--text-primary)]">
                    {comp.value !== null && Number.isFinite(comp.value)
                      ? comp.value.toFixed(comp.code === 'TATA' ? 3 : 2)
                      : '—'}
                  </span>
                </div>
                <div className="text-[10.5px] text-[var(--text-secondary)] mt-0.5 truncate" title={comp.label}>
                  {comp.label}
                </div>
                <div className="text-[9.5px] text-[var(--text-muted)] mt-0.5 leading-tight">
                  {comp.note}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Full Piotroski 9-Check Checklist */}
      {!compact && (
        <div className="mt-3.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-base)] p-3.5">
          <div className="text-[11.5px] font-semibold text-[var(--text-primary)] mb-2">
            Piotroski 9-Point Fundamental Strength Checklist
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {report.piotroskiChecks.map((chk) => (
              <div
                key={chk.label}
                className={`rounded border px-2.5 py-1.5 flex items-center justify-between gap-2 ${
                  chk.passed
                    ? 'border-emerald-500/25 bg-emerald-500/5'
                    : 'border-rose-500/20 bg-rose-500/5'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[11.5px] font-medium text-[var(--text-primary)] truncate">
                    {chk.label}
                  </div>
                  <div className="font-mono text-[10px] text-[var(--text-muted)] truncate">
                    {chk.detail}
                  </div>
                </div>
                <span
                  className={`font-mono text-[10px] font-semibold shrink-0 ${
                    chk.passed ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-300'
                  }`}
                >
                  {chk.passed ? 'PASS' : 'FAIL'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Automated Red-Flag Alerts Feed */}
      <div className="mt-4 pt-3.5 border-t border-[var(--border-subtle)]">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
            Automated Red-Flag Feed
          </span>
          <span className="text-[11px] text-[var(--text-muted)] font-mono">
            {company.name} · {latestYear}
          </span>
        </div>

        {report.redFlags.length === 0 ? (
          <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/6 px-3.5 py-2.5 text-[12px] text-emerald-700 dark:text-emerald-300 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              No automated forensic red flags detected for this period.
            </span>
            {onAskCopilot && (
              <button
                type="button"
                onClick={() =>
                  ask(
                    `Run a deep forensic accounting sanity check on ${company.name} (${latestYear}), covering working capital velocity, accruals, and revenue recognition quality.`,
                  )
                }
                className="btn-magnetic-arrow inline-flex items-center gap-1 font-medium text-[11.5px] whitespace-nowrap cursor-pointer bg-transparent border-0 text-emerald-700 dark:text-emerald-300"
              >
                <Sparkles className="w-3 h-3 gemini-sparkle" aria-hidden="true" />
                Ask Gemini <span className="btn-arrow">→</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {(compact ? report.redFlags.slice(0, 2) : report.redFlags).map((flag) => (
              <div
                key={flag.id}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 flex flex-col justify-between gap-2.5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-mono text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border ${SEVERITY_STYLE[flag.severity]}`}
                    >
                      {flag.severity}
                    </span>
                    <span className="font-mono tabular-nums text-[11.5px] font-semibold text-[var(--text-primary)]">
                      {flag.metric}
                    </span>
                  </div>
                  <p className="text-[12px] text-[var(--text-secondary)] mt-2 leading-snug">
                    {flag.message}
                  </p>
                </div>
                {onAskCopilot && (
                  <button
                    type="button"
                    onClick={() => ask(flag.geminiPrompt)}
                    className="btn-gemini-pulse btn-magnetic-arrow self-start inline-flex items-center gap-1.5 rounded-md border border-[var(--mode-accent)]/35 bg-[var(--mode-accent-soft)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--mode-accent)] cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3 gemini-sparkle" aria-hidden="true" />
                    Ask Gemini to Investigate <span className="btn-arrow">→</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
