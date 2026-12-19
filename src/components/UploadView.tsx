import { useRef, useState, type DragEvent } from 'react';
import { EXTRACTION_STAGES } from '../server/ingestion.ts';
import { optionalAuthHeaders } from '../lib/firebase.ts';
import type { CompanyProfile } from '../finance/types.ts';

interface UploadViewProps {
  onComplete: (company: CompanyProfile, notice: string) => void;
}

export function UploadView({ onComplete }: UploadViewProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [selectedNames, setSelectedNames] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stageIdx, setStageIdx] = useState(-1);
  const [liveLog, setLiveLog] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function processFiles(files: File[]) {
    if (running) return;
    setErrorMsg(null);
    setRunning(true);
    setSelectedNames(files.length ? files.map((f) => f.name) : ['Sample_Annual_Report_FY24.pdf']);
    setProgress(4);
    setStageIdx(0);
    setLiveLog('Starting extraction pipeline…');
    setElapsedSec(0);

    const startTime = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startTime) / 1000));
    }, 500);

    try {
      const formData = new FormData();
      files.forEach((f) => formData.append('files', f));
      const authHeaders = await optionalAuthHeaders();

      const resp = await fetch('/api/upload/extract', {
        method: 'POST',
        headers: authHeaders,
        body: formData,
      });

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
          const data = JSON.parse(dataMatch[1]);

          if (eventType === 'progress') {
            setStageIdx(data.stageIndex);
            setProgress(data.progress);
            setLiveLog(data.log);
            await new Promise((r) => setTimeout(r, 180));
          } else if (eventType === 'complete') {
            completedPayload = data;
          } else if (eventType === 'error') {
            throw new Error(data.error || 'Extraction failed');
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
      setErrorMsg(err instanceof Error ? err.message : 'Extraction failed');
    } finally {
      window.clearInterval(timer);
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

  return (
    <div>
      <h2>Upload reports</h2>
      <p className="mut mt-1">
        Upload annual reports (multi-year history), quarterly results, presentations, transcripts, or structured Excel/CSV statements.
      </p>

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
        className={`border border-dashed rounded-[8px] p-8 text-center my-3 transition-colors ${
          dragOver ? 'border-white bg-[#13131a]' : 'border-[#34343f] bg-[#07070a]'
        }`}
      >
        <p className="m-0 mb-3 text-[#ecece9]">Drop PDF, Excel (.xlsx/.xls), or CSV statements here</p>
        <div className="flex flex-wrap justify-center gap-2">
          <button
            type="button"
            className="btn pri"
            onClick={() => inputRef.current?.click()}
            disabled={running}
          >
            Choose files
          </button>
          <button
            type="button"
            className="btn"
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
          <div className="mut mt-3 text-xs">Queue: {selectedNames.join(', ')}</div>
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
                      ? 'text-[#4fd18b]'
                      : state === 'run'
                        ? 'text-[#ecece9]'
                        : 'text-[#7d7d87]'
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
        <div className="panel pb mt-3 border-[#5a2520] text-[#ff6b5e]">
          {errorMsg}
        </div>
      )}

      <p className="mut text-xs mt-3">
        Excel/CSV spreadsheets with standard line-item labels parse directly on the server. PDF annual reports use server-side extraction when configured; otherwise the staged pipeline loads an illustrative sample company transparently. Looking up a public company on NSE/BSE or NYSE/NASDAQ? Use the top search bar with any custom timeline (3Y–10Y+) to load financials directly from live market filings.
      </p>
    </div>
  );
}
