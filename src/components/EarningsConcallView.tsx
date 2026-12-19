import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  FileText,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import { formatPercent, getValue } from '../finance/engine.ts';
import type { CompanyProfile } from '../finance/types.ts';
import { fetchWithResilience, formatApiErrorMessage } from '../lib/apiClient.ts';
import { optionalAuthHeaders } from '../lib/firebase.ts';

type QuarterKey = 'Q4 FY26' | 'Q3 FY26' | 'Q2 FY26' | 'Q1 FY26';

interface ConcallAnalysis {
  tone: 'Bullish' | 'Cautiously Optimistic' | 'Defensive';
  sentimentScore: number;
  keyPhrases: string[];
  guidance: Array<{
    metric: string;
    prior: string;
    actual: string;
    status: 'Beat' | 'Met' | 'Missed';
  }>;
  catalysts: Array<{ speaker: 'CEO' | 'CFO'; text: string }>;
  risks: Array<{ speaker: 'CEO' | 'CFO'; text: string }>;
  qa: Array<{ question: string; answer: string }>;
}

const QUARTERS: QuarterKey[] = ['Q4 FY26', 'Q3 FY26', 'Q2 FY26', 'Q1 FY26'];

function buildQuarterSynthesis(company: CompanyProfile, quarter: QuarterKey): ConcallAnalysis {
  const n = Math.max(0, company.years.length - 1);
  const revCurr = getValue(company.inputs, 'rev', n);
  const revPrev = getValue(company.inputs, 'rev', Math.max(0, n - 1));
  const revGrowth = revPrev > 0 ? (revCurr / revPrev - 1) * 100 : company.assumptions.g;
  const ebitdam = getValue(company.inputs, 'ebitdam', n) * 100;
  const prevEbitdam = getValue(company.inputs, 'ebitdam', Math.max(0, n - 1)) * 100;
  const roe = getValue(company.inputs, 'roe', n) * 100;
  const de = getValue(company.inputs, 'de', n);
  const cfo = getValue(company.inputs, 'cfo', n);
  const pat = getValue(company.inputs, 'pat', n);
  const conv = pat > 0 ? (cfo / pat) * 100 : 80;

  const qShift = quarter === 'Q4 FY26' ? 0 : quarter === 'Q3 FY26' ? -0.6 : quarter === 'Q2 FY26' ? -1.2 : -1.8;
  const qGrowth = Number((revGrowth + qShift).toFixed(1));
  const qMargin = Number((ebitdam + qShift * 0.3).toFixed(1));
  const score = Math.max(
    28,
    Math.min(
      92,
      Math.round(54 + qGrowth * 1.1 + (qMargin >= prevEbitdam ? 8 : -6) + (conv >= 85 ? 8 : -5) - (de > 1 ? 8 : 0)),
    ),
  );
  const tone: ConcallAnalysis['tone'] =
    score >= 70 ? 'Bullish' : score >= 48 ? 'Cautiously Optimistic' : 'Defensive';

  return {
    tone,
    sentimentScore: score,
    keyPhrases: [
      qGrowth >= 10 ? 'strong demand velocity' : 'measured demand recovery',
      qMargin >= prevEbitdam ? 'operating leverage' : 'cost discipline',
      conv >= 80 ? 'healthy cash conversion' : 'working capital focus',
      de <= 0.6 ? 'balance-sheet headroom' : 'deleveraging priority',
    ],
    guidance: [
      {
        metric: 'Revenue Growth (YoY)',
        prior: `${Math.max(2, qGrowth - 1.5).toFixed(1)}% – ${(qGrowth + 0.5).toFixed(1)}%`,
        actual: `${qGrowth.toFixed(1)}%`,
        status: qGrowth >= revGrowth - 1 ? 'Beat' : 'Met',
      },
      {
        metric: 'EBITDA Margin',
        prior: `${(prevEbitdam - 0.5).toFixed(1)}%`,
        actual: `${qMargin.toFixed(1)}%`,
        status: qMargin >= prevEbitdam - 0.2 ? 'Beat' : qMargin >= prevEbitdam - 1.2 ? 'Met' : 'Missed',
      },
      {
        metric: 'Cash Conversion (CFO/PAT)',
        prior: '≥ 80.0%',
        actual: `${Math.max(0, conv).toFixed(1)}%`,
        status: conv >= 85 ? 'Beat' : conv >= 68 ? 'Met' : 'Missed',
      },
      {
        metric: 'Return on Equity (ROE)',
        prior: `${Math.max(8, roe - 1.5).toFixed(1)}%`,
        actual: `${roe.toFixed(1)}%`,
        status: roe >= 15 ? 'Beat' : roe >= 10 ? 'Met' : 'Missed',
      },
    ],
    catalysts: [
      {
        speaker: 'CEO',
        text: `Core business momentum delivered ${formatPercent(qGrowth)} top-line trajectory in ${quarter}, supported by product mix and repeat enterprise demand.`,
      },
      {
        speaker: 'CFO',
        text: `EBITDA margin held at ${formatPercent(qMargin)} with disciplined SG&A allocation and operating leverage across high-margin lines.`,
      },
      {
        speaker: 'CEO',
        text: `Management reaffirmed multi-year capital reinvestment aligned with ${formatPercent(roe)} ROE discipline and clean filing execution.`,
      },
    ],
    risks: [
      {
        speaker: 'CFO',
        text: `Working capital absorption and receivables velocity remain closely monitored given ${Math.max(0, conv).toFixed(0)}% CFO/PAT conversion.`,
      },
      {
        speaker: 'CEO',
        text: 'Macro demand uncertainty and competitive pricing intensity could weigh on near-term realization assumptions.',
      },
      {
        speaker: 'CFO',
        text:
          de > 0.8
            ? `Elevated leverage (${de.toFixed(2)}x D/E) keeps interest-rate sensitivity elevated relative to net cash peers.`
            : 'Input-cost swings and FX translation remain external variables outside management control.',
      },
    ],
    qa: [
      {
        question: `What drove the ${quarter} revenue run-rate versus prior guidance?`,
        answer: `Management pointed to volume recovery, pricing discipline, and sustained execution across core segments while maintaining cautious macro commentary.`,
      },
      {
        question: `How does the team expect EBITDA margin to trend over FY26–FY27?`,
        answer: `The CFO anchored target margins around ${formatPercent(company.assumptions.m)}, citing mix upgrade and fixed-cost absorption offsetting wage and input inflation.`,
      },
      {
        question: `Are there any changes to capex intensity or balance-sheet leverage targets?`,
        answer: `Capex remains calibrated to ${company.assumptions.cx.toFixed(1)}% of revenue with funding prioritized through internal operating cash flows.`,
      },
    ],
  };
}

export function EarningsConcallView({
  company,
  onAskCopilot,
}: {
  company: CompanyProfile;
  onAskCopilot: (q: string) => void;
}) {
  const [quarter, setQuarter] = useState<QuarterKey>('Q4 FY26');
  const [customAnalysis, setCustomAnalysis] = useState<Partial<Record<QuarterKey, ConcallAnalysis>>>({});
  const [modalOpen, setModalOpen] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [openQaIdx, setOpenQaIdx] = useState<number | null>(0);

  useEffect(() => {
    if (!modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen]);

  const activeAnalysis = useMemo(
    () => customAnalysis[quarter] ?? buildQuarterSynthesis(company, quarter),
    [customAnalysis, company, quarter],
  );

  const handleAnalyzeTranscript = async () => {
    if (!transcript.trim() || analyzing) return;
    setAnalyzing(true);
    setErrorMsg(null);
    try {
      const authHeaders = await optionalAuthHeaders();
      const resp = await fetchWithResilience(
        '/api/copilot/concall',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({
            companyName: company.name,
            quarter,
            transcript: transcript.trim(),
          }),
        },
        { timeoutMs: 35000, retries: 1 },
      );
      const json = (await resp.json()) as { analysis?: ConcallAnalysis; error?: string };
      if (!resp.ok || !json.analysis) {
        throw new Error(json.error || 'Could not analyze transcript');
      }
      setCustomAnalysis((prev) => ({ ...prev, [quarter]: json.analysis! }));
      setModalOpen(false);
      setTranscript('');
    } catch (err) {
      setErrorMsg(formatApiErrorMessage(err, 'Transcript analysis failed'));
    } finally {
      setAnalyzing(false);
    }
  };

  const handleDeepDive = () => {
    const contextSummary = `Deep-dive into ${company.name}'s ${quarter} earnings call intelligence. Management tone: ${activeAnalysis.tone} (score ${activeAnalysis.sentimentScore}/100). Catalysts: ${activeAnalysis.catalysts.map((c) => `${c.speaker}: ${c.text}`).join(' | ')}. Risks: ${activeAnalysis.risks.map((r) => `${r.speaker}: ${r.text}`).join(' | ')}. Cross-check these statements against our multi-year financials and highlight any discrepancies.`;
    onAskCopilot(contextSummary);
  };

  const toneBadge =
    activeAnalysis.tone === 'Bullish'
      ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
      : activeAnalysis.tone === 'Cautiously Optimistic'
        ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30'
        : 'bg-rose-500/12 text-rose-600 dark:text-rose-300 border-rose-500/30';

  return (
    <div className="space-y-3.5">
      {/* Header + Quarter Pills + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2>Earnings &amp; Concall Notes</h2>
          <div className="text-xs text-[var(--text-muted)] mt-0.5">
            AI management sentiment, guidance vs. delivery tracker, and Q&amp;A highlights for {company.name}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="btn btn-ingest-fill text-xs py-1.5 px-3 inline-flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" /> Paste / Upload Concall Transcript
          </button>
          <button
            type="button"
            onClick={handleDeepDive}
            className="btn pri btn-gemini-pulse btn-magnetic-arrow text-xs py-1.5 px-3 inline-flex items-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5 gemini-sparkle" />
            Deep-Dive with Gemini <span className="btn-arrow">→</span>
          </button>
        </div>
      </div>

      {/* Quarter Selector Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="seg" role="tablist" aria-label="Earnings quarters">
          {QUARTERS.map((q) => (
            <button
              key={q}
              type="button"
              role="tab"
              aria-selected={quarter === q}
              onClick={() => setQuarter(q)}
              className={`btn font-mono text-xs py-1 px-3 ${quarter === q ? 'act' : ''}`}
            >
              {q}
              {customAnalysis[q] && <span className="ml-1.5 inline-block w-1.5 h-1.5 rounded-full bg-[var(--mode-accent)]" />}
            </button>
          ))}
        </div>
        <span className="text-[11px] font-mono text-[var(--text-muted)]">
          {customAnalysis[quarter] ? 'Custom transcript analyzed via Gemini' : 'Baseline filing-anchored synthesis'}
        </span>
      </div>

      {/* 2-Column AI Intelligence Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Management Tone & Sentiment Gauge */}
        <div className="panel lg:col-span-5 p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                Management Tone &amp; Sentiment Gauge
              </span>
              <span className={`font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded-full border ${toneBadge}`}>
                {activeAnalysis.tone}
              </span>
            </div>

            <div className="flex items-baseline gap-2 mb-2">
              <span className="font-mono tabular-nums text-[28px] font-semibold text-[var(--text-primary)]">
                {activeAnalysis.sentimentScore}
              </span>
              <span className="font-mono text-xs text-[var(--text-muted)]">/ 100 tone index</span>
            </div>

            <div className="relative h-2.5 rounded-full bg-[var(--bg-hover)] overflow-hidden mb-1.5">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${activeAnalysis.sentimentScore}%`,
                  background:
                    activeAnalysis.tone === 'Bullish'
                      ? '#10b981'
                      : activeAnalysis.tone === 'Cautiously Optimistic'
                        ? '#f59e0b'
                        : '#f43f5e',
                }}
              />
            </div>
            <div className="flex justify-between font-mono text-[9.5px] text-[var(--text-muted)] mb-3.5">
              <span>Defensive</span>
              <span>Balanced</span>
              <span>Bullish</span>
            </div>
          </div>

          <div>
            <div className="text-[10.5px] uppercase tracking-[0.08em] font-semibold text-[var(--text-muted)] mb-1.5">
              Highlighted Management Phrases
            </div>
            <div className="flex flex-wrap gap-1.5">
              {activeAnalysis.keyPhrases.map((phrase) => (
                <span
                  key={phrase}
                  className="font-mono text-[11px] px-2 py-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                >
                  “{phrase}”
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Guidance vs. Delivery Tracker Table */}
        <div className="panel lg:col-span-7 p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
              Guidance vs. Delivery Tracker
            </span>
            <span className="font-mono text-[10.5px] text-[var(--text-muted)]">{quarter}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[12px]">
              <thead>
                <tr className="text-left text-[11px] text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                  <th className="py-2 pr-3 font-medium">Metric</th>
                  <th className="py-2 pr-3 font-medium">Prior Guidance</th>
                  <th className="py-2 pr-3 font-medium">Actual Delivered</th>
                  <th className="py-2 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {activeAnalysis.guidance.map((row) => (
                  <tr key={row.metric} className="border-b border-[var(--border-subtle)]/60 last:border-b-0">
                    <td className="py-2.5 pr-3 font-medium text-[var(--text-primary)]">{row.metric}</td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-[var(--text-secondary)]">{row.prior}</td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums font-semibold text-[var(--text-primary)]">{row.actual}</td>
                    <td className="py-2.5 text-right">
                      <span
                        className={`font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded-full border ${
                          row.status === 'Beat'
                            ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                            : row.status === 'Met'
                              ? 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/30'
                              : 'bg-rose-500/12 text-rose-600 dark:text-rose-300 border-rose-500/30'
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Key Takeaways Split */}
        <div className="panel lg:col-span-6 p-4">
          <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-emerald-600 dark:text-emerald-400 mb-3">
            <TrendingUp className="w-4 h-4" /> 3 Growth Catalysts
          </div>
          <div className="space-y-2.5">
            {activeAnalysis.catalysts.map((item, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-emerald-500/20 bg-emerald-500/6 p-2.5 text-[12px] leading-snug"
              >
                <span className="font-mono text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 mr-2">
                  {item.speaker}
                </span>
                <span className="text-[var(--text-primary)]">{item.text}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="panel lg:col-span-6 p-4">
          <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-rose-600 dark:text-rose-400 mb-3">
            <TrendingDown className="w-4 h-4" /> 3 Headwinds / Risks
          </div>
          <div className="space-y-2.5">
            {activeAnalysis.risks.map((item, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-rose-500/20 bg-rose-500/6 p-2.5 text-[12px] leading-snug"
              >
                <span className="font-mono text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-300 mr-2">
                  {item.speaker}
                </span>
                <span className="text-[var(--text-primary)]">{item.text}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Analyst Q&A Highlights Accordion */}
        <div className="panel lg:col-span-12 p-4">
          <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-primary)] mb-3">
            <FileText className="w-4 h-4 text-[var(--mode-accent)]" />
            Analyst Q&amp;A Highlights
          </div>
          <div className="space-y-2">
            {activeAnalysis.qa.map((item, idx) => {
              const isOpen = openQaIdx === idx;
              return (
                <div
                  key={idx}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] overflow-hidden"
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenQaIdx(isOpen ? null : idx)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left text-[12.5px] font-medium text-[var(--text-primary)] cursor-pointer hover:bg-[var(--bg-hover)]"
                  >
                    <span>Q{idx + 1}: {item.question}</span>
                    {isOpen ? <ChevronUp className="w-4 h-4 shrink-0 text-[var(--text-muted)]" /> : <ChevronDown className="w-4 h-4 shrink-0 text-[var(--text-muted)]" />}
                  </button>
                  {isOpen && (
                    <div className="px-3.5 pb-3 pt-1 text-[12px] text-[var(--text-secondary)] border-t border-[var(--border-subtle)] leading-relaxed">
                      {item.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Transcript Paste Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Paste or upload concall transcript"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="modal-enter w-full max-w-2xl rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                  Analyze {quarter} Concall Transcript
                </h3>
                <p className="text-[11.5px] text-[var(--text-muted)]">
                  Paste earnings call text or load a .txt file. Gemini extracts sentiment, guidance tracking, catalysts, and Q&amp;A.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close transcript modal"
                className="p-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <textarea
              rows={9}
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder={`Paste ${company.name} ${quarter} earnings call transcript excerpt here…`}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-base)] p-3 text-[12px] text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--mode-accent)]"
            />

            {errorMsg && (
              <p className="text-xs text-rose-500 mt-2">{errorMsg}</p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 mt-3.5">
              <label className="btn btn-tactile-press text-xs py-1.5 px-3 cursor-pointer">
                Load .txt file
                <input
                  type="file"
                  accept=".txt,.md"
                  hidden
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      try {
                        const content = await file.text();
                        setTranscript(content.slice(0, 12000));
                        setErrorMsg(null);
                      } catch {
                        setErrorMsg('Could not read the selected file. Please try a plain .txt file.');
                      }
                    }
                    e.target.value = '';
                  }}
                />
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="btn text-xs py-1.5 px-3"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleAnalyzeTranscript}
                  disabled={!transcript.trim() || analyzing}
                  className={`btn pri btn-shimmer text-xs py-1.5 px-3.5 inline-flex items-center gap-1.5 ${analyzing ? 'is-loading' : ''}`}
                >
                  <Sparkles className="w-3.5 h-3.5 gemini-sparkle" />
                  {analyzing ? 'Analyzing with Gemini…' : 'Extract Intelligence'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
