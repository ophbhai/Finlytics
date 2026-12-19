import { useEffect, useRef, useState, type DragEvent } from 'react';
import { EXTRACTION_STAGES } from '../server/ingestion.ts';
import { optionalAuthHeaders } from '../lib/firebase.ts';
import { fetchWithResilience, formatApiErrorMessage } from '../lib/apiClient.ts';
import type { CompanyProfile } from '../finance/types.ts';

interface UploadViewProps {
  onComplete: (company: CompanyProfile, notice: string) => void;
}

export function UploadView({ onComplete }: UploadViewProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [selectedNames, setSelectedNames] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stageIdx, setStageIdx] = useState(-1);
  const [liveLog, setLiveLog] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
      }
      abortRef.current?.abort();
    };
  }, []);

  async function processFiles(files: File[]) {
    if (running) return;
    setErrorMsg(null);
    setRunning(true);
    setSelectedNames(files.length ? files.map((f) => f.name) : ['Sample_Annual_Report_FY24.pdf']);
    setProgress(4);
    setStageIdx(0);
    setLiveLog('Starting extraction pipeline…');
    setElapsedSec(0);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const startTime = Date.now();
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
    }
    timerRef.current = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startTime) / 1000));
    }, 500);

    try {
      const formData = new FormData();
      files.forEach((f) => formData.append('files', f));
      const authHeaders = await optionalAuthHeaders();

      const resp = await fetchWithResilience(
        '/api/upload/extract',
        {
          method: 'POST',
          headers: authHeaders,
          body: formData,
        },
        { timeoutMs: 45000, retries: 0, signal: controller.signal },
      );

      if (!resp.ok || !resp.body) {
        throw new Error(`Upload failed (${resp.status})`);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let completedPayload: { company: CompanyProfile; notice: string } | null = null;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() ?? '';

        for (const chunk of chunks) {
          const eventMatch = chunk.match(/^event:\s*(.+)$/m);
          const dataMatch = chunk.match(/^data:\s*(.+)$/m);
          if (!eventMatch || !dataMatch) continue;
          const eventType = eventMatch[1].trim();
          let data: Record<string, any>;
          try {
            data = JSON.parse(dataMatch[1]);
          } catch {
            continue;
          }

          if (eventType === 'progress') {
            setStageIdx(Number(data.stageIndex) || 0);
            setProgress(Number(data.progress) || 0);
            setLiveLog(String(data.log ?? ''));
            await new Promise((r) => setTimeout(r, 180));
          } else if (eventType === 'complete') {
            completedPayload = data as { company: CompanyProfile; notice: string };
          } else if (eventType === 'error') {
            throw new Error(String(data.error || 'Extraction failed'));
          }
        }
      }

      setProgress(100);
      setStageIdx(EXTRACTION_STAGES.length);
      setLiveLog('Done. Opening Statements editor…');
      await new Promise((r) => setTimeout(r, 350));

      if (completedPayload) {
        onComplete(completedPayload.company, completedPayload.notice);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setErrorMsg(formatApiErrorMessage(err, 'Extraction failed'));
    } finally {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setRunning(false);
    }
  }

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files.length) {
      processFiles(Array.from(e.dataTransfer.files));
    }
  };

  const activeStep = running ? (progress < 35 ? 1 : progress < 78 ? 2 : 3) : selectedNames.length > 0 && progress === 100 ? 3 : 1;

  const steps = [
    { num: 1, title: 'Upload File', desc: 'Drop .csv, .xlsx, or .pdf' },
    { num: 2, title: 'Auto-Map Line Items', desc: 'P&L / Balance Sheet / Cash Flow' },
    { num: 3, title: 'Tie-Check & Load', desc: 'Assets = Liabilities + Equity' },
  ];

  return (
    <div>
      <h2>Smart Statement Upload &amp; Mapping Wizard</h2>
      <p className="mut mt-1">
        Upload annual reports, quarterly results, or structured Excel/CSV statements. Line items auto-map to our linked 3-statement model with live balance-sheet tie-checking.
      </p>

      {/* 3-Step Interactive Stepper */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 my-3.5" aria-label="Upload wizard steps">
        {steps.map((s) => {
          const isDone = running ? activeStep > s.num : progress === 100;
          const isCurrent = activeStep === s.num;
          return (
            <div
              key={s.num}
              className={`rounded-lg border px-3.5 py-2.5 transition-all duration-200 flex items-center gap-3 ${
                isCurrent
                  ? 'border-[var(--mode-accent)] bg-[var(--mode-accent-soft)]'
                  : isDone
                    ? 'border-emerald-500/35 bg-emerald-500/8'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
              }`}
            >
              <span
                className={`w-6 h-6 rounded-full font-mono text-[11px] font-semibold flex items-center justify-center shrink-0 ${
                  isDone
                    ? 'bg-emerald-500 text-white'
                    : isCurrent
                      ? 'bg-[var(--mode-accent)] text-white'
                      : 'bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-subtle)]'
                }`}
              >
                {isDone ? '✓' : s.num}
              </span>
              <div className="min-w-0">
                <div className="text-[12px] font-semibold text-[var(--text-primary)] truncate">{s.title}</div>
                <div className="text-[10.5px] text-[var(--text-muted)] truncate">{s.desc}</div>
              </div>
            </div>
          );
        })}
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragEnter={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        className={`border border-dashed rounded-[10px] p-8 text-center my-3 transition-colors ${
          dragOver
            ? 'border-[var(--mode-accent)] bg-[var(--mode-accent-soft)]'
            : 'border-[var(--border-strong)] bg-[var(--bg-surface)]'
        }`}
      >
        <p className="m-0 mb-1 text-[14px] font-medium text-[var(--text-primary)]">
          Drop PDF, Excel (.xlsx/.xls), or CSV statements here
        </p>
        <p className="m-0 mb-4 text-[11.5px] text-[var(--text-muted)]">
          Supports multi-year P&amp;L, Balance Sheet, and Cash Flow schedules · Private &amp; workspace-isolated
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <button
            type="button"
            className="btn pri btn-shimmer"
            onClick={() => inputRef.current?.click()}
            disabled={running}
          >
            Choose files
          </button>
          <button
            type="button"
            className={`btn btn-ingest-fill ${running ? 'is-loading' : ''}`}
            onClick={() => processFiles([])}
            disabled={running}
          >
            Run 5-year sample ingestion
          </button>
        </div>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,.xlsx,.xls,.csv"
          hidden
          onChange={(e) => {
            const list = e.target.files ? Array.from(e.target.files) : [];
            if (list.length) processFiles(list);
            e.target.value = '';
          }}
        />
        {selectedNames.length > 0 && (
          <div className="mut mt-3 text-xs font-mono">Queue: {selectedNames.join(', ')}</div>
        )}
      </div>

      {running && (
        <div className="panel pb mt-3" aria-live="polite">
          <div className="load-bar">
            <i style={{ width: `${progress}%` }} />
          </div>
          <div className="flex justify-between items-center text-xs mut mt-2 mb-2">
            <span>{stageIdx < EXTRACTION_STAGES.length ? `${EXTRACTION_STAGES[Math.max(0, stageIdx)]}…` : 'Completed'}</span>
            <span className="num">{elapsedSec}s elapsed</span>
          </div>
          <div className="space-y-1">
            {EXTRACTION_STAGES.map((stage, idx) => {
              const state = idx < stageIdx ? 'done' : idx === stageIdx ? 'run' : '';
              return (
                <div
                  key={stage}
                  className={`stage-row flex items-center gap-2.5 py-0.5 text-xs ${state} ${
                    state === 'done'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : state === 'run'
                        ? 'text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)]'
                  }`}
                >
                  <span className="stage-dot" />
                  <span>{stage}</span>
                </div>
              );
            })}
          </div>
          <div className="mut text-xs mt-2">{liveLog}</div>
          <div className="skeleton-line w-4/5 mt-3" />
          <div className="skeleton-line w-3/5 mt-2" />
        </div>
      )}

      {errorMsg && (
        <div className="panel pb mt-3 border-rose-500/40 text-rose-600 dark:text-rose-400">
          {errorMsg}
        </div>
      )}

      {/* Auto-Mapping Reference Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 mt-4">
        {[
          { group: 'Income Statement (P&L)', items: ['Revenue / Net Sales → rev', 'COGS / Materials → mat', 'Employee Benefit → emp', 'Depreciation & Amort → da', 'Finance Costs → int'] },
          { group: 'Balance Sheet (BS)', items: ['Net PP&E / Fixed Assets → ppe', 'Inventories → inv', 'Trade Receivables → rec', 'Total Borrowings → debt', 'Shareholders Equity → equity'] },
          { group: 'Cash Flow & Tie-Check', items: ['Operating Cash Flow → cfo', 'Capital Expenditure → capex', 'Total Assets = L + E → chk', 'Unit Normalization → Cr / Mn'] },
        ].map((card) => (
          <div key={card.group} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
            <div className="text-[11.5px] font-semibold text-[var(--text-primary)] mb-1.5">{card.group}</div>
            <ul className="space-y-1 text-[11px] font-mono text-[var(--text-secondary)]">
              {card.items.map((item) => (
                <li key={item} className="truncate">• {item}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <p className="mut text-xs mt-3">
        Excel/CSV spreadsheets with standard line-item labels parse directly on the server. PDF annual reports run through server-side extraction when configured, verifying Balance Sheet tie-checks before loading into Statements.
      </p>
    </div>
  );
}
