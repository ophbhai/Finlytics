import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { computeAltmanZScore, computeBeneishMScore } from '../finance/analytics';
import { computeMarketMultiples } from '../finance/engine';
import {
  computeCashConversionQuality,
  computePiotroskiFScore,
  scanForensicRedFlags,
  type ForensicSeverity,
} from '../finance/forensics';
import type { CompanyProfile } from '../finance/types';

interface ForensicScorecardProps {
  company: CompanyProfile;
  compact?: boolean;
  onAskCopilot?: (prompt: string) => void;
  onOpenFull?: () => void;
}

const SEVERITY_STYLE: Record<ForensicSeverity, string> = {
  High: 'bg-rose-500/12 text-rose-600 dark:text-rose-300 border-rose-500/30',
  Medium: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30',
  Watch: 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-500/30',
};

export function ForensicScorecard({
  company,
  compact = false,
  onAskCopilot,
  onOpenFull,
}: ForensicScorecardProps) {
  const [beneishOpen, setBeneishOpen] = useState(!compact);
  const [selectedCheckId, setSelectedCheckId] = useState<string | null>(null);

  const lastIdx = Math.max(0, company.years.length - 1);
  const latestYear = company.years[lastIdx] ?? 'Latest';

  const { beneish, altman, piotroski, cashQuality, redFlags } = useMemo(() => {
    const multiples = computeMarketMultiples(company.inputs, company.assumptions, lastIdx);
    const mCap = Number.isFinite(multiples.marketCap) && multiples.marketCap > 0 ? multiples.marketCap : 0;
    return {
      beneish: computeBeneishMScore(company.inputs, lastIdx),
      altman: computeAltmanZScore(company.inputs, mCap, lastIdx),
      piotroski: computePiotroskiFScore(company.inputs, lastIdx),
      cashQuality: computeCashConversionQuality(company.inputs, lastIdx),
      redFlags: scanForensicRedFlags(company),
    };
  }, [company, lastIdx]);

  const beneishSafe = beneish.mScore !== null && beneish.mScore <= -1.78;
  const altmanSafe = altman.zScore !== null && altman.zScore > 2.99;
  const altmanGrey = altman.zScore !== null && altman.zScore >= 1.81 && altman.zScore <= 2.99;

  const activeCheck = piotroski.checks.find((c) => c.id === selectedCheckId) ?? piotroski.checks[0];

  const ask = (prompt: string) => {
    if (onAskCopilot) onAskCopilot(prompt);
  };

  return (
    <section
      aria-label="Forensic Accounting and Earnings Quality"
      className="card p-4 sm:p-5 border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[var(--mode-accent)]" />
            <h3 className="text-[14px] font-semibold tracking-tight text-[var(--text-primary)]">
              Forensic Accounting &amp; Earnings Quality
            </h3>
            <span className="font-mono text-[10.5px] px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
              {latestYear}
            </span>
          </div>
          <p className="text-[12px] text-[var(--text-muted)] mt-0.5">
            Institutional manipulation checks, solvency stress zone, 9-point Piotroski meter, and cash-backing diagnostics.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {redFlags.length > 0 ? (
            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium px-2 py-0.5 rounded-full border bg-rose-500/10 text-rose-600 dark:text-rose-300 border-rose-500/25">
              <AlertTriangle className="w-3 h-3" />
              {redFlags.length} Flag{redFlags.length === 1 ? '' : 's'}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium px-2 py-0.5 rounded-full border bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25">
              Clean Screen
            </span>
          )}
          {compact && onOpenFull && (
            <button
              type="button"
              onClick={onOpenFull}
              className="btn-magnetic-arrow text-[11.5px] font-medium text-[var(--mode-accent)] px-1.5 py-1 cursor-pointer"
            >
              Full Forensics <span className="btn-arrow">→</span>
            </button>
          )}
        </div>
      </div>

      {/* 4 Sleek KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        {/* Beneish M-Score */}
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 flex flex-col">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] uppercase tracking-[0.08em] font-semibold text-[var(--text-muted)]">
              Beneish M-Score
            </span>
            <span
              className={`font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded-full border ${
                beneish.mScore === null
                  ? 'bg-slate-500/10 text-slate-500 border-slate-500/25'
                  : beneishSafe
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                    : 'bg-rose-500/12 text-rose-600 dark:text-rose-300 border-rose-500/30'
              }`}
            >
              {beneish.mScore === null ? 'N/A' : beneishSafe ? 'Safe' : 'Red Flag'}
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-[22px] font-semibold text-[var(--text-primary)]">
              {beneish.mScore !== null ? beneish.mScore.toFixed(2) : '–'}
            </span>
            <span className="font-mono text-[10.5px] text-[var(--text-muted)]">
              threshold &lt; -1.78
            </span>
          </div>
          <p className="text-[11px] text-[var(--text-secondary)] mt-1">
            {beneishSafe
              ? 'Low earnings manipulation probability'
              : beneish.mScore === null
                ? 'Requires prior year comparative data'
                : 'Above -1.78 — inspect accruals & DSRI'}
          </p>
          {!compact && beneish.components.length > 0 && (
            <button
              type="button"
              onClick={() => setBeneishOpen((v) => !v)}
              aria-expanded={beneishOpen}
              className="mt-2.5 inline-flex items-center justify-between text-[11px] font-medium text-[var(--mode-accent)] hover:opacity-85 cursor-pointer pt-2 border-t border-[var(--border-subtle)]"
            >
              <span>8-Variable Breakdown</span>
              {beneishOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>

        {/* Altman Z-Score */}
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 flex flex-col">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] uppercase tracking-[0.08em] font-semibold text-[var(--text-muted)]">
              Altman Z-Score
            </span>
            <span
              className={`font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded-full border ${
                altman.zScore === null
                  ? 'bg-slate-500/10 text-slate-500 border-slate-500/25'
                  : altmanSafe
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                    : altmanGrey
                      ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30'
                      : 'bg-rose-500/12 text-rose-600 dark:text-rose-300 border-rose-500/30'
              }`}
            >
              {altman.zScore === null
                ? 'N/A'
                : altmanSafe
                  ? 'Safe Zone'
                  : altmanGrey
                    ? 'Grey Zone'
                    : 'Distress Zone'}
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-[22px] font-semibold text-[var(--text-primary)]">
              {altman.zScore !== null ? altman.zScore.toFixed(2) : '–'}
            </span>
            <span className="font-mono text-[10.5px] text-[var(--text-muted)]">
              &gt;2.99 safe
            </span>
          </div>
          <div className="mt-2.5">
            <div className="relative h-2 rounded-full overflow-hidden bg-[var(--bg-hover)] flex">
              <div className="w-[36%] bg-rose-500/60" title="Distress < 1.81" />
              <div className="w-[24%] bg-amber-500/65" title="Grey 1.81–2.99" />
              <div className="w-[40%] bg-emerald-500/65" title="Safe > 2.99" />
              {altman.zScore !== null && (
                <div
                  className="absolute top-0 bottom-0 w-1 rounded bg-white shadow ring-1 ring-slate-900/40 transition-all duration-300"
                  style={{ left: `${Math.max(2, Math.min(97, (altman.zScore / 5) * 100))}%` }}
                />
              )}
            </div>
            <div className="flex justify-between font-mono text-[9.5px] text-[var(--text-muted)] mt-1">
              <span>0</span>
              <span>1.81</span>
              <span>2.99</span>
              <span>5.0+</span>
            </div>
          </div>
        </div>

        {/* Piotroski F-Score */}
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 flex flex-col">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] uppercase tracking-[0.08em] font-semibold text-[var(--text-muted)]">
              Piotroski F-Score
            </span>
            <span
              className={`font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded-full border ${
                piotroski.score >= 7
                  ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                  : piotroski.score >= 4
                    ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30'
                    : 'bg-rose-500/12 text-rose-600 dark:text-rose-300 border-rose-500/30'
              }`}
            >
              {piotroski.tier.split(' ')[0]}
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-mono tabular-nums text-[22px] font-semibold text-[var(--text-primary)]">
              {piotroski.score}
            </span>
            <span className="font-mono text-[13px] text-[var(--text-muted)]">/ 9</span>
          </div>
          <div className="mt-2 flex items-center gap-1.5" role="group" aria-label="Piotroski 9-point checks">
            {piotroski.checks.map((chk) => {
              const isSelected = activeCheck?.id === chk.id;
              return (
                <button
                  key={chk.id}
                  type="button"
                  onClick={() => setSelectedCheckId(chk.id)}
                  title={`${chk.label}: ${chk.passed ? 'Pass' : 'Fail'} (${chk.detail})`}
                  aria-label={`${chk.label} ${chk.passed ? 'passed' : 'failed'}`}
                  className={`h-3 flex-1 rounded-full transition-all duration-150 cursor-pointer ${
                    chk.passed ? 'bg-emerald-500' : 'bg-rose-500/45'
                  } ${isSelected ? 'ring-2 ring-[var(--mode-accent)] ring-offset-1 ring-offset-[var(--bg-elevated)] scale-y-125' : 'hover:opacity-85'}`}
                />
              );
            })}
          </div>
          <p className="font-mono text-[10.5px] text-[var(--text-secondary)] mt-1.5 truncate">
            {activeCheck ? `${activeCheck.passed ? '✓' : '✕'} ${activeCheck.label}: ${activeCheck.detail}` : ''}
          </p>
        </div>

        {/* Cash Conversion Quality */}
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 flex flex-col">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] uppercase tracking-[0.08em] font-semibold text-[var(--text-muted)]">
              Cash Conversion
            </span>
            <span
              className={`font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded-full border ${
                cashQuality.tier === 'High Quality'
                  ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                  : cashQuality.tier === 'Balanced'
                    ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30'
                    : 'bg-rose-500/12 text-rose-600 dark:text-rose-300 border-rose-500/30'
              }`}
            >
              {cashQuality.tier}
            </span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2.5">
            <div>
              <div className="font-mono text-[10px] text-[var(--text-muted)]">CFO / PAT</div>
              <div className="font-mono tabular-nums text-[19px] font-semibold text-[var(--text-primary)]">
                {cashQuality.cfoToPatPct !== null ? `${cashQuality.cfoToPatPct.toFixed(1)}%` : '–'}
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] text-[var(--text-muted)]">FCF / EBITDA</div>
              <div className="font-mono tabular-nums text-[19px] font-semibold text-[var(--text-primary)]">
                {cashQuality.fcfToEbitdaPct !== null ? `${cashQuality.fcfToEbitdaPct.toFixed(1)}%` : '–'}
              </div>
            </div>
          </div>
          <p className="text-[11px] text-[var(--text-secondary)] mt-1.5 leading-snug">
            {cashQuality.note}
          </p>
        </div>
      </div>

      {/* Expandable Beneish 8-Variable Breakdown & Piotroski Matrix */}
      {!compact && beneishOpen && beneish.components.length > 0 && (
        <div className="mt-3.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-base)] p-3.5">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <span className="text-[11.5px] font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-[var(--mode-accent)]" />
              Beneish M-Score — 8-Variable Forensic Decomposition
            </span>
            <span className="font-mono text-[10.5px] text-[var(--text-muted)]">
              M = −4.84 + 0.92·DSRI + 0.528·GMI + 0.404·AQI + 0.892·SGI + 0.115·DEPI − 0.172·SGAI + 4.679·TATA − 0.327·LVGI
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {beneish.components.map((comp) => (
              <div
                key={comp.code}
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-semibold text-[var(--mode-accent)]">
                    {comp.code}
                  </span>
                  <span className="font-mono tabular-nums text-[13px] font-semibold text-[var(--text-primary)]">
                    {comp.value !== null ? comp.value.toFixed(comp.code === 'TATA' ? 3 : 2) : '–'}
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
            {piotroski.checks.map((chk) => (
              <div
                key={chk.id}
                className={`rounded border px-2.5 py-1.5 flex items-center justify-between gap-2 ${
                  chk.passed
                    ? 'border-emerald-500/25 bg-emerald-500/6'
                    : 'border-rose-500/25 bg-rose-500/6'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[11.5px] font-medium text-[var(--text-primary)] flex items-center gap-1.5">
                    <span
                      className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                        chk.passed ? 'bg-emerald-500' : 'bg-rose-500'
                      }`}
                    />
                    <span className="truncate">{chk.label}</span>
                  </div>
                  <div className="font-mono text-[10px] text-[var(--text-muted)] truncate pl-3.5">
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
          <span className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
            Automated Red-Flag Alerts Feed
          </span>
          <span className="text-[11px] text-[var(--text-muted)] font-mono">
            Rule-based scanner · {company.name}
          </span>
        </div>

        {redFlags.length === 0 ? (
          <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/6 px-3.5 py-2.5 text-[12px] text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
            <span>
              No automated earnings-quality red flags triggered for {company.name} in {latestYear}.
            </span>
            {onAskCopilot && (
              <button
                type="button"
                onClick={() =>
                  ask(
                    `Run a deep forensic accounting sanity check on ${company.name} (${latestYear}), covering working capital velocity, off-balance-sheet items, and revenue recognition quality.`,
                  )
                }
                className="btn-magnetic-arrow inline-flex items-center gap-1 font-medium text-[11.5px] whitespace-nowrap cursor-pointer"
              >
                <Sparkles className="w-3 h-3 gemini-sparkle" />
                Ask Gemini <span className="btn-arrow">→</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {(compact ? redFlags.slice(0, 2) : redFlags).map((flag) => (
              <div
                key={flag.id}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 flex flex-col justify-between gap-2"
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
                  <div className="text-[12.5px] font-semibold text-[var(--text-primary)] mt-1.5">
                    {flag.title}
                  </div>
                  <p className="text-[11.5px] text-[var(--text-secondary)] mt-0.5 leading-snug">
                    {flag.evidence}
                  </p>
                </div>
                {onAskCopilot && (
                  <button
                    type="button"
                    onClick={() => ask(flag.geminiPrompt)}
                    className="btn-gemini-pulse btn-magnetic-arrow self-start inline-flex items-center gap-1.5 rounded-md border border-[var(--mode-accent)]/35 bg-[var(--mode-accent-soft)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--mode-accent)] cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3 gemini-sparkle" />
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
