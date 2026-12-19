import { useEffect, useState, type KeyboardEvent } from 'react';
import { History, RotateCcw, Save } from 'lucide-react';
import {
  ROW_MAP,
  STATEMENT_SCHEMA,
  computeCellDisplay,
  formatNumber,
  getCurrencySymbol,
  getValue,
} from '../finance/engine.ts';
import { evaluateCellShortcut } from '../finance/forensics.ts';
import {
  HISTORICAL_YEARS,
  type CompanyProfile,
  type InputSeriesKey,
  type SeriesKey,
  type StatementTab,
} from '../finance/types.ts';
import { safeReadJson, safeWriteJson } from '../lib/safeStorage.ts';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { CashFlowWaterfallCard } from './CashFlowWaterfallCard.tsx';

const MARGIN_SPARKBAR_ROWS = new Set<SeriesKey>(['ebitdam', 'ebitm', 'patm']);

interface AuditEntry {
  id: string;
  timestamp: string;
  key: InputSeriesKey;
  lineItem: string;
  yearIndex: number;
  yearLabel: string;
  oldValue: number;
  newValue: number;
  source: 'Manual' | 'Gemini';
}

interface ModelSnapshot {
  id: string;
  label: string;
  createdAt: string;
  editCount: number;
}

interface StatementsViewProps {
  company: CompanyProfile;
  editedKeys: Set<string>;
  onCellChange: (key: InputSeriesKey, yearIndex: number, value: number) => void;
  onResetEdits: () => void;
  comments: Array<{ id: number; targetRef: string; body: string; authorEmail: string; createdAt: string }>;
  onAddComment: (targetRef: string, body: string) => Promise<void>;
  isSignedIn: boolean;
  onSignIn?: () => void;
  fiscalCalendar?: 'apr-mar' | 'jan-dec';
  resetNotice?: string | null;
}

function excelCol(idx: number): string {
  let num = idx + 2;
  let col = '';
  while (num > 0) {
    const rem = (num - 1) % 26;
    col = String.fromCharCode(65 + rem) + col;
    num = Math.floor((num - 1) / 26);
  }
  return col;
}

export function StatementsView({
  company,
  editedKeys,
  onCellChange,
  onResetEdits,
  comments,
  onAddComment,
  isSignedIn,
  onSignIn,
  fiscalCalendar = 'apr-mar',
  resetNotice = null,
}: StatementsViewProps) {
  const [tab, setTab] = useState<StatementTab>('is');
  const [selected, setSelected] = useState<{ rowId: SeriesKey; col: number | 'y' | 'g'; rowIdx: number } | null>(null);
  const [draftNote, setDraftNote] = useState('');
  const [postingNote, setPostingNote] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([]);
  const [snapshots, setSnapshots] = useState<ModelSnapshot[]>([]);
  const [snapshotName, setSnapshotName] = useState('');

  const auditStorageKey = `finlytics_audit_${company.id}`;
  const snapStorageKey = `finlytics_snaps_${company.id}`;

  useEffect(() => {
    const savedAudit = safeReadJson<AuditEntry[]>(
      auditStorageKey,
      [],
      (v): v is AuditEntry[] => Array.isArray(v),
    );
    const savedSnaps = safeReadJson<ModelSnapshot[]>(
      snapStorageKey,
      [],
      (v): v is ModelSnapshot[] => Array.isArray(v),
    );
    setAuditLog(savedAudit);
    setSnapshots(savedSnaps);
  }, [auditStorageKey, snapStorageKey]);

  const histYears = company.years.length ? company.years : [...HISTORICAL_YEARS];
  const lastIdx = histYears.length - 1;
  const sym = getCurrencySymbol(company.currency);

  const commitWithAudit = (
    inputKey: InputSeriesKey,
    yearIndex: number,
    newValue: number,
    source: 'Manual' | 'Gemini' = 'Manual',
  ) => {
    const oldValue = company.inputs[inputKey]?.[yearIndex] ?? 0;
    if (Math.abs(newValue - oldValue) < 1e-6) return;
    onCellChange(inputKey, yearIndex, newValue);
    const entry: AuditEntry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      key: inputKey,
      lineItem: ROW_MAP[inputKey]?.l ?? inputKey,
      yearIndex,
      yearLabel: histYears[yearIndex] ?? `Y${yearIndex + 1}`,
      oldValue,
      newValue,
      source,
    };
    setAuditLog((prev) => {
      const next = [entry, ...prev].slice(0, 50);
      safeWriteJson(auditStorageKey, next);
      return next;
    });
  };

  const revertAuditEntry = (entry: AuditEntry) => {
    onCellChange(entry.key, entry.yearIndex, entry.oldValue);
    setAuditLog((prev) => {
      const next = prev.filter((item) => item.id !== entry.id);
      safeWriteJson(auditStorageKey, next);
      return next;
    });
  };

  const saveSnapshot = () => {
    const label = snapshotName.trim() || `Board Deck v${snapshots.length + 1}`;
    const snap: ModelSnapshot = {
      id: `${Date.now()}`,
      label,
      createdAt: new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
      editCount: editedKeys.size,
    };
    setSnapshots((prev) => {
      const next = [snap, ...prev].slice(0, 12);
      safeWriteJson(snapStorageKey, next);
      return next;
    });
    setSnapshotName('');
  };

  const visibleRows = STATEMENT_SCHEMA.filter((r) => r.tab === tab);
  const selectedRow = selected ? ROW_MAP[selected.rowId] : null;
  const selectedCoord = selected
    ? `${excelCol(selected.col === 'y' ? histYears.length : selected.col === 'g' ? histYears.length + 1 : selected.col)}${selected.rowIdx + 2}`
    : '—';

  const selectedRefKey =
    selected && typeof selected.col === 'number'
      ? `${selected.rowId}:${histYears[selected.col]}`
      : selected
        ? `${selected.rowId}:${selected.col}`
        : null;

  const activeComments = selectedRefKey
    ? comments.filter((c) => c.targetRef === selectedRefKey)
    : [];

  // Live Balance Sheet Tie-Check (Assets - Liabilities & Equity) on latest fiscal year
  const latestChkRaw = getValue(company.inputs, 'chk', lastIdx);
  const chkDelta = Number.isFinite(latestChkRaw) ? latestChkRaw : 0;
  const isBalanced = Math.abs(chkDelta) < 0.5;
  const activeColIdx = selected && typeof selected.col === 'number' ? selected.col : lastIdx;
  const evaluatedFormula =
    selectedRow?.e && typeof selected?.col === 'number'
      ? selectedRow.e.replace(/[a-z_]+/g, (dep) => {
          const val = getValue(company.inputs, dep as SeriesKey, activeColIdx);
          return Number.isFinite(val) ? formatNumber(val, company.currency) : dep;
        })
      : null;
  const selectedValueDisplay =
    selectedRow && selected
      ? computeCellDisplay(company.inputs, selectedRow.id!, selected.col, lastIdx, company.currency)
      : null;

  const handleNoteSubmit = async () => {
    if (!selectedRefKey || !draftNote.trim()) return;
    setPostingNote(true);
    try {
      await onAddComment(selectedRefKey, draftNote.trim());
      setDraftNote('');
    } finally {
      setPostingNote(false);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2>Statements</h2>
        <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
          {company.name} · {company.accountingStandard} · {company.currency} {company.unitLabel} ·{' '}
          {fiscalCalendar === 'apr-mar' ? 'Apr–Mar FY' : 'Jan–Dec FY'}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2 my-2">
        <div className="seg" role="tablist" aria-label="Financial statements">
          {(
            [
              ['is', 'Income statement'],
              ['bs', 'Balance sheet'],
              ['cf', 'Cash flow'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={`btn ${tab === key ? 'act' : ''}`}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="btn btn-tactile-press"
          disabled={editedKeys.size === 0}
          title={editedKeys.size === 0 ? 'No manual edits to restore' : 'Restore original filing numbers'}
          onClick={onResetEdits}
        >
          Reset edits
        </button>

        <button
          type="button"
          className={`btn btn-tactile-press inline-flex items-center gap-1.5 ${auditOpen ? 'act' : ''}`}
          aria-expanded={auditOpen}
          onClick={() => setAuditOpen((v) => !v)}
        >
          <History className="w-3.5 h-3.5" />
          Audit Trail ({auditLog.length})
        </button>

        {editedKeys.size > 0 && (
          <span className="text-xs font-medium font-mono text-[var(--mode-accent)]">
            {editedKeys.size} cell(s) edited · +10% / *1.15 supported
          </span>
        )}
        {resetNotice && <span className="text-xs up">{resetNotice}</span>}
      </div>

      {auditOpen && (
        <div className="panel p-3.5 mb-2.5 border border-[var(--mode-accent)]/30 bg-[var(--bg-surface)]">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div>
              <div className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                Change History &amp; Snapshots
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Double-click any editable cell and enter shortcuts like <span className="font-mono">+10%</span>, <span className="font-mono">-5%</span>, <span className="font-mono">*1.15</span>, or <span className="font-mono">+=250</span>.
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                placeholder="e.g. Board Deck v1"
                value={snapshotName}
                onChange={(e) => setSnapshotName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && saveSnapshot()}
                className="fs-input text-xs w-40 py-1 px-2"
                aria-label="Snapshot name"
              />
              <button
                type="button"
                onClick={saveSnapshot}
                className="btn pri btn-shimmer text-xs py-1 px-2.5 inline-flex items-center gap-1"
              >
                <Save className="w-3 h-3" /> Save Snapshot
              </button>
            </div>
          </div>

          {snapshots.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-2.5">
              {snapshots.map((sn) => (
                <span
                  key={sn.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--mode-accent)]/30 bg-[var(--mode-accent-soft)] px-2.5 py-0.5 text-[10.5px] font-mono text-[var(--text-primary)]"
                >
                  <strong className="font-sans">{sn.label}</strong> · {sn.createdAt} ({sn.editCount} edits)
                </span>
              ))}
            </div>
          )}

          {auditLog.length === 0 ? (
            <div className="text-[11.5px] text-[var(--text-muted)] py-2">
              No edits recorded yet. Edit any cell in Income Statement, Balance Sheet, or Cash Flow to log changes here.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-48">
              <table className="w-full text-[11.5px] font-mono">
                <thead>
                  <tr className="text-left text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                    <th className="py-1 pr-3 font-sans">Time</th>
                    <th className="py-1 pr-3 font-sans">Line Item</th>
                    <th className="py-1 pr-3">Year</th>
                    <th className="py-1 pr-3">Old → New</th>
                    <th className="py-1 pr-3 font-sans">Source</th>
                    <th className="py-1 text-right font-sans">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLog.map((entry) => (
                    <tr key={entry.id} className="border-b border-[var(--border-subtle)]/60">
                      <td className="py-1.5 pr-3 text-[var(--text-muted)]">{entry.timestamp}</td>
                      <td className="py-1.5 pr-3 font-sans text-[var(--text-primary)]">{entry.lineItem}</td>
                      <td className="py-1.5 pr-3 text-[var(--text-secondary)]">{entry.yearLabel}</td>
                      <td className="py-1.5 pr-3 tabular-nums">
                        <span className="text-[var(--text-muted)]">{formatNumber(entry.oldValue, company.currency)}</span>
                        <span className="mx-1.5">→</span>
                        <span className="text-indigo-500 font-semibold">{formatNumber(entry.newValue, company.currency)}</span>
                      </td>
                      <td className="py-1.5 pr-3 font-sans">
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                          {entry.source}
                        </span>
                      </td>
                      <td className="py-1.5 text-right font-sans">
                        <button
                          type="button"
                          onClick={() => revertAuditEntry(entry)}
                          className="inline-flex items-center gap-1 text-[11px] text-[var(--mode-accent)] hover:underline cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" /> Revert
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Formula Audit & Provenance Inspector Bar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2 border rounded-[6px] mb-2.5 text-xs"
        style={{
          background: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
        aria-live="polite"
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
          <span
            className="num font-semibold px-1.5 py-0.5 rounded-[4px] border shrink-0 text-[11px]"
            style={{
              background: 'var(--mode-accent-soft)',
              borderColor: 'var(--mode-accent-border)',
              color: 'var(--mode-accent-text)',
            }}
          >
            fx {selectedCoord}
          </span>
          {selectedRow ? (
            <>
              <strong className="shrink-0" style={{ color: 'var(--tx-strong)' }}>
                {selectedRow.l}
                {typeof selected?.col === 'number' ? ` · ${histYears[selected.col]}` : ''}
              </strong>
              {selectedRow.e ? (
                <code
                  className="num text-[11px] px-2 py-0.5 rounded-[4px] border break-words"
                  style={{
                    background: 'var(--bg-base)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  = {selectedRow.e.replace(/[a-z_]+/g, (dep) => ROW_MAP[dep]?.l ?? dep)}
                  {evaluatedFormula ? `  [${evaluatedFormula}] = ${selectedValueDisplay}` : ''}
                </code>
              ) : (
                <span className="num text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Direct Input · <strong style={{ color: 'var(--text-primary)' }}>{selectedValueDisplay}</strong>
                </span>
              )}
              <span
                className="num text-[10.5px] px-1.5 py-0.5 rounded-[4px] border shrink-0"
                style={{
                  background: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                {selectedRow.e
                  ? 'Derived Formula'
                  : `Provenance: ${company.sourcePages[selectedRow.id as InputSeriesKey] ?? selectedRow.s ?? 'Filing'}`}
              </span>
            </>
          ) : (
            <span className="mut">
              Select any cell to inspect its <span className="num">fx</span> formula &amp; filing provenance. Dashed cells are editable inputs.
            </span>
          )}
        </div>

        <span
          className={`num inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[4px] border text-[11px] font-medium shrink-0 ${
            isBalanced ? 'delta-pill-pos' : ''
          }`}
          style={
            isBalanced
              ? undefined
              : {
                  background: 'rgba(245, 158, 11, 0.14)',
                  borderColor: 'rgba(245, 158, 11, 0.4)',
                  color: 'var(--sem-warn)',
                }
          }
          title={`Latest fiscal year (${histYears[lastIdx]}) Assets minus Liabilities & Equity`}
        >
          <span
            aria-hidden="true"
            className="w-1.5 h-1.5 rounded-full"
            style={{ background: isBalanced ? 'var(--sem-pos)' : 'var(--sem-warn)' }}
          />
          Tie-Check Status: {isBalanced ? 'Balanced' : 'Check Needed'} (Δ{' '}
          {Number.isFinite(chkDelta) ? Math.abs(chkDelta).toFixed(2) : '—'})
        </span>
      </div>

      <ErrorBoundary moduleName="Financial Statements Table" compact resetKey={`${company.id}-${tab}`}>
      <div className="panel overflow-auto max-h-[64vh]">
        <table className="fs-table num">
          <thead>
            <tr>
              <th>{sym} {company.unitLabel}</th>
              {histYears.map((y) => (
                <th key={y} title="Historical reported (Actual)">
                  {y}
                  <span className="block text-[9px] font-normal tracking-wider uppercase opacity-65">Actual</span>
                </th>
              ))}
              <th>YoY</th>
              <th>{lastIdx}Y CAGR</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row, rowIdx) => {
              if (row.t === 'h') {
                return (
                  <tr key={row.l} className="h">
                    <td colSpan={histYears.length + 4}>{row.l}</td>
                  </tr>
                );
              }
              if (!row.id) return null;
              const rowId = row.id;
              const rowClass = `${row.b ? 'b' : ''}${row.m ? ' p' : ''}`;
              const sourceText = row.e
                ? 'calculated'
                : company.sourcePages[rowId as InputSeriesKey] ?? row.s ?? '—';

              return (
                <tr key={rowId} className={rowClass}>
                  <td>{row.l}</td>
                  {histYears.map((year, colIdx) => {
                    const isSel = selected?.rowId === rowId && selected?.col === colIdx;
                    if (row.e) {
                      const disp = computeCellDisplay(company.inputs, rowId, colIdx, lastIdx, company.currency);
                      const checkColor =
                        rowId === 'chk'
                          ? Math.abs(parseFloat(disp.replace(/,/g, '')) || 0) < 0.5
                            ? 'up'
                            : 'dn'
                          : '';
                      const isMarginBar = MARGIN_SPARKBAR_ROWS.has(rowId);
                      const rawMetric = isMarginBar ? getValue(company.inputs, rowId, colIdx) : NaN;
                      const barPct =
                        isMarginBar && Number.isFinite(rawMetric)
                          ? Math.max(0, Math.min(100, Math.abs(rawMetric) * 100))
                          : 0;
                      const barColor =
                        rawMetric < 0 ? 'rgba(244, 63, 94, 0.14)' : 'var(--mode-accent-soft)';
                      return (
                        <td
                          key={year}
                          tabIndex={0}
                          className={`${isSel ? 'sel' : ''} ${checkColor} ${isMarginBar ? 'sparkbar-cell' : ''}`.trim()}
                          style={
                            isMarginBar && barPct > 0
                              ? {
                                  backgroundImage: `linear-gradient(to left, ${barColor} ${barPct.toFixed(1)}%, transparent ${barPct.toFixed(1)}%)`,
                                }
                              : undefined
                          }
                          onClick={() => setSelected({ rowId, col: colIdx, rowIdx })}
                          onFocus={() => setSelected({ rowId, col: colIdx, rowIdx })}
                        >
                          {disp}
                        </td>
                      );
                    }

                    const inputKey = rowId as InputSeriesKey;
                    const isEdited = editedKeys.has(`${inputKey}:${colIdx}`);
                    const rawValue = company.inputs[inputKey][colIdx];

                    return (
                      <EditableNumericCell
                        key={`${company.id}-${inputKey}-${year}`}
                        value={rawValue}
                        label={`${row.l} ${year}`}
                        isEdited={isEdited}
                        className={`editable-cell relative ${isEdited ? 'ed' : ''} ${isSel ? 'sel' : ''}`}
                        onSelect={() => setSelected({ rowId, col: colIdx, rowIdx })}
                        onCommit={(val) => commitWithAudit(inputKey, colIdx, val, 'Manual')}
                      />
                    );
                  })}
                  <td
                    tabIndex={0}
                    className={selected?.rowId === rowId && selected?.col === 'y' ? 'sel' : ''}
                    onClick={() => setSelected({ rowId, col: 'y', rowIdx })}
                    onFocus={() => setSelected({ rowId, col: 'y', rowIdx })}
                  >
                    {computeCellDisplay(company.inputs, rowId, 'y', lastIdx, company.currency)}
                  </td>
                  <td
                    tabIndex={0}
                    className={selected?.rowId === rowId && selected?.col === 'g' ? 'sel' : ''}
                    onClick={() => setSelected({ rowId, col: 'g', rowIdx })}
                    onFocus={() => setSelected({ rowId, col: 'g', rowIdx })}
                  >
                    {computeCellDisplay(company.inputs, rowId, 'g', lastIdx, company.currency)}
                  </td>
                  <td className="mut text-xs">{sourceText}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      </ErrorBoundary>

      {tab === 'cf' && (
        <div className="mt-3">
          <ErrorBoundary moduleName="Cash Flow Waterfall" compact resetKey={company.id}>
            <CashFlowWaterfallCard company={company} />
          </ErrorBoundary>
        </div>
      )}

      {selectedRefKey && (
        <div className="panel pb mt-3">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="font-semibold text-xs" style={{ color: 'var(--text-primary)' }}>
              Analyst annotation · {selectedRefKey}
            </span>
            {!isSignedIn && (
              <div className="flex items-center gap-2">
                <span className="mut text-xs">Sign in to save notes to PostgreSQL</span>
                {onSignIn && (
                  <button type="button" className="btn text-[11px] py-0.5 px-2" onClick={onSignIn}>
                    Sign in
                  </button>
                )}
              </div>
            )}
          </div>
          {activeComments.length > 0 && (
            <div className="space-y-1.5 mb-2">
              {activeComments.map((c) => (
                <div
                  key={c.id}
                  className="text-xs border-b pb-1"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <span className="font-medium" style={{ color: 'var(--text-primary)' }}>{c.authorEmail}</span>
                  <span className="mut"> · {new Date(c.createdAt).toLocaleDateString()}</span>
                  <div className="mt-0.5" style={{ color: 'var(--text-secondary)' }}>{c.body}</div>
                </div>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <input
              type="text"
              className="fs-input flex-1 text-xs"
              placeholder={isSignedIn ? 'Add a cell review note or source verification…' : 'Sign in to add cell notes'}
              value={draftNote}
              disabled={!isSignedIn || postingNote}
              onChange={(e) => setDraftNote(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleNoteSubmit()}
            />
            <button
              type="button"
              className="btn"
              disabled={!isSignedIn || postingNote || !draftNote.trim()}
              onClick={handleNoteSubmit}
            >
              Add note
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function EditableNumericCell({
  value,
  label,
  isEdited,
  className,
  onSelect,
  onCommit,
}: {
  value: number;
  label: string;
  isEdited: boolean;
  className: string;
  onSelect: () => void;
  onCommit: (next: number) => void;
}) {
  const [text, setText] = useState(String(value));
  const [editing, setEditing] = useState(false);

  const displayed = editing ? text : String(value);

  const commitText = () => {
    setEditing(false);
    const evaluated = evaluateCellShortcut(value, text);
    if (evaluated !== null && Math.abs(evaluated - value) > 1e-6) {
      onCommit(evaluated);
    } else {
      setText(String(value));
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.currentTarget.blur();
    } else if (e.key === 'Escape') {
      setText(String(value));
      setEditing(false);
      e.currentTarget.blur();
    }
  };

  return (
    <td
      className={className}
      onDoubleClick={() => {
        setEditing(true);
        setText(String(value));
        onSelect();
      }}
      title={isEdited ? 'Edited cell (hover Audit Trail to revert)' : 'Double-click or type math shortcuts like +10%, -5%, *1.15'}
    >
      {isEdited && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 right-0 w-0 h-0 border-t-[7px] border-t-indigo-500 border-l-[7px] border-l-transparent"
        />
      )}
      <input
        type="text"
        aria-label={label}
        value={displayed}
        onFocus={() => {
          setEditing(true);
          setText(String(value));
          onSelect();
        }}
        onBlur={commitText}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={handleKeyDown}
        className="w-full h-full bg-transparent border-0 text-right px-2.5 py-1.5 text-inherit font-inherit num font-mono tabular-nums focus:outline-none"
      />
    </td>
  );
}
