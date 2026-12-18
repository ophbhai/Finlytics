import { useState, type KeyboardEvent } from 'react';
import {
  ROW_MAP,
  STATEMENT_SCHEMA,
  computeCellDisplay,
  getCurrencySymbol,
} from '../finance/engine.ts';
import {
  HISTORICAL_YEARS,
  type CompanyProfile,
  type InputSeriesKey,
  type SeriesKey,
  type StatementTab,
} from '../finance/types.ts';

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

  const histYears = company.years.length ? company.years : [...HISTORICAL_YEARS];
  const lastIdx = histYears.length - 1;
  const sym = getCurrencySymbol(company.currency);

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
        <span className="text-xs text-[#8a8a95]">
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
          className="btn"
          disabled={editedKeys.size === 0}
          title={editedKeys.size === 0 ? 'No manual edits to restore' : 'Restore original filing numbers'}
          onClick={onResetEdits}
        >
          Reset edits
        </button>

        {editedKeys.size > 0 && (
          <span className="text-xs text-white font-medium num">
            {editedKeys.size} cell(s) edited
          </span>
        )}
        {resetNotice && <span className="text-xs up">{resetNotice}</span>}
      </div>

      <div
        className="flex flex-wrap items-center gap-2.5 px-2.5 py-1.5 border border-[#1d1d24] rounded-[6px] mb-2 text-xs bg-[#07070a]"
        aria-live="polite"
      >
        <span className="text-[#60a5fa] font-semibold min-w-[34px] num">{selectedCoord}</span>
        {selectedRow ? (
          <>
            <strong className="text-white">
              {selectedRow.l}
              {typeof selected?.col === 'number' ? ` · ${histYears[selected.col]}` : ''}
            </strong>
            <span className="mut">
              {selectedRow.e
                ? `= ${selectedRow.e.replace(/[a-z_]+/g, (dep) => ROW_MAP[dep]?.l ?? dep)} (calculated)`
                : `Input · source ${company.sourcePages[selectedRow.id as InputSeriesKey] ?? selectedRow.s ?? 'filing'} · edit to recalculate`}
            </span>
          </>
        ) : (
          <span className="mut">Select any cell to inspect its formula. Outlined cells are editable inputs.</span>
        )}
      </div>

      <div className="panel overflow-auto max-h-[64vh]">
        <table className="fs-table num">
          <thead>
            <tr>
              <th>{sym} {company.unitLabel}</th>
              {histYears.map((y) => (
                <th key={y}>{y}</th>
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
                      return (
                        <td
                          key={year}
                          tabIndex={0}
                          className={`${isSel ? 'sel' : ''} ${checkColor}`.trim()}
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
                        className={`editable-cell ${isEdited ? 'ed' : ''} ${isSel ? 'sel' : ''}`}
                        onSelect={() => setSelected({ rowId, col: colIdx, rowIdx })}
                        onCommit={(val) => onCellChange(inputKey, colIdx, val)}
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

      {selectedRefKey && (
        <div className="panel pb mt-3">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="font-semibold text-xs text-[#ecece9]">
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
                <div key={c.id} className="text-xs border-b border-[#18181d] pb-1">
                  <span className="text-white font-medium">{c.authorEmail}</span>
                  <span className="mut"> · {new Date(c.createdAt).toLocaleDateString()}</span>
                  <div className="text-[#ecece9] mt-0.5">{c.body}</div>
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
  className,
  onSelect,
  onCommit,
}: {
  value: number;
  label: string;
  className: string;
  onSelect: () => void;
  onCommit: (next: number) => void;
}) {
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);

  const displayed = focused ? text : String(value);

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.currentTarget.blur();
    }
  };

  return (
    <td className={className}>
      <input
        type="text"
        inputMode="decimal"
        aria-label={label}
        value={displayed}
        onFocus={() => {
          setFocused(true);
          setText(String(value));
          onSelect();
        }}
        onBlur={() => {
          setFocused(false);
          const parsed = parseFloat(text.replace(/,/g, ''));
          if (Number.isFinite(parsed) && parsed !== value) {
            onCommit(parsed);
          } else {
            setText(String(value));
          }
        }}
        onChange={(e) => {
          const raw = e.target.value;
          setText(raw);
          const parsed = parseFloat(raw.replace(/,/g, ''));
          if (Number.isFinite(parsed)) {
            onCommit(parsed);
          }
        }}
        onKeyDown={handleKeyDown}
        className="w-full h-full bg-transparent border-0 text-right px-2.5 py-1.5 text-inherit font-inherit num focus:outline-none"
      />
    </td>
  );
}
