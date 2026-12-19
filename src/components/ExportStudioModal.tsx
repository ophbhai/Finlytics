import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  X,
} from 'lucide-react';
import type { CompanyProfile } from '../finance/types.ts';
import { getCurrencySymbol } from '../finance/engine.ts';

type ExportKind = 'xl' | 'pbi' | 'dax' | 'csv' | 'rep' | 'pdf';
type StudioTab = 'excel' | 'powerbi' | 'pdf';

interface ExportStudioModalProps {
  open: boolean;
  company: CompanyProfile;
  onClose: () => void;
  onExport: (kind: ExportKind) => void;
  onPreviewPdf: () => void;
}

const SAMPLE_DAX = `Revenue YoY % =
VAR PrevRev = CALCULATE([Total Revenue], DATEADD(Dim_Date[Date], -1, YEAR))
RETURN DIVIDE([Total Revenue] - PrevRev, PrevRev, BLANK())

EBITDA Margin =
DIVIDE([EBITDA], [Total Revenue], 0)

ROIC =
DIVIDE([EBIT] * (1 - [Effective Tax Rate]), [Invested Capital], 0)`;

export function ExportStudioModal({
  open,
  company,
  onClose,
  onExport,
  onPreviewPdf,
}: ExportStudioModalProps) {
  const [selected, setSelected] = useState<StudioTab>('excel');
  const [copiedDax, setCopiedDax] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const sym = getCurrencySymbol(company.currency);
  const yearRange =
    company.years.length > 0
      ? `${company.years[0]}–${company.years[company.years.length - 1]}`
      : '5Y Historical';

  const handleCopyDax = async () => {
    try {
      await navigator.clipboard.writeText(SAMPLE_DAX);
      setCopiedDax(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedDax(false);
        copyTimerRef.current = null;
      }, 1800);
    } catch {
      setCopiedDax(false);
    }
  };

  const cards: Array<{
    id: StudioTab;
    title: string;
    badge: string;
    desc: string;
    meta: string;
    Icon: typeof FileSpreadsheet;
  }> = [
    {
      id: 'excel',
      title: 'Excel Financial Model',
      badge: '.xlsx / .csv',
      desc: 'Linked 3-Statement model, DCF valuation bridges, and active scenario assumptions with live formulas.',
      meta: `${yearRange} · ${sym} ${company.unitLabel} · ${company.accountingStandard}`,
      Icon: FileSpreadsheet,
    },
    {
      id: 'powerbi',
      title: 'Power BI Star Schema',
      badge: '.xlsx + DAX',
      desc: 'Normalized Fact_Financials, Dim_Date, and Dim_Account tables with production-ready DAX measures.',
      meta: `3 Star-Schema Tables · 3 Core KPI Measures`,
      Icon: BarChart3,
    },
    {
      id: 'pdf',
      title: 'Executive Research PDF',
      badge: '.pdf / Print',
      desc: 'Print-optimized institutional tear-sheet with DCF range, multiples, key ratios, and risk summary.',
      meta: `Boardroom-ready A4 layout · ${company.ticker}`,
      Icon: FileText,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-studio-title"
        onClick={(e) => e.stopPropagation()}
        className="modal-enter w-full max-w-[700px] rounded-[12px] border shadow-2xl overflow-hidden"
        style={{
          background: 'var(--bg-elevated)',
          borderColor: 'var(--border-strong)',
          color: 'var(--text-primary)',
        }}
      >
        <div
          className="px-5 py-4 border-b flex items-start justify-between gap-3"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <div>
            <div
              className="num text-[10.5px] font-semibold uppercase tracking-[0.1em]"
              style={{ color: 'var(--mode-accent-text)' }}
            >
              Institutional Export Studio · {company.ticker}
            </div>
            <h3
              id="export-studio-title"
              className="font-editorial text-[22px] font-medium leading-tight mt-0.5 m-0"
            >
              Export Financial Package
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export studio"
            className="btn h-[28px] w-[28px] p-0"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {cards.map((card) => {
              const Icon = card.Icon;
              const isSel = selected === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  aria-pressed={isSel}
                  onClick={() => setSelected(card.id)}
                  className="text-left p-4 rounded-[8px] border cursor-pointer transition-all flex flex-col gap-2"
                  style={
                    isSel
                      ? {
                          background: 'var(--mode-accent-soft)',
                          borderColor: 'var(--mode-accent)',
                          color: 'var(--text-primary)',
                        }
                      : {
                          background: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }
                  }
                >
                  <div className="flex items-center justify-between gap-2">
                    <Icon
                      className="w-4 h-4 shrink-0"
                      style={{ color: isSel ? 'var(--mode-accent-text)' : 'var(--text-muted)' }}
                      aria-hidden="true"
                    />
                    <span
                      className="num text-[10px] px-1.5 py-0.5 rounded-[4px] border"
                      style={{
                        background: 'var(--bg-elevated)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {card.badge}
                    </span>
                  </div>
                  <div
                    className="text-[13px] font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {card.title}
                  </div>
                  <p className="text-[11.5px] leading-relaxed m-0" style={{ color: 'var(--text-secondary)' }}>
                    {card.desc}
                  </p>
                  <div
                    className="num text-[10px] mt-auto pt-2 border-t"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                  >
                    {card.meta}
                  </div>
                </button>
              );
            })}
          </div>

          {selected === 'powerbi' && (
            <div
              className="rounded-[8px] border overflow-hidden"
              style={{ background: 'var(--bg-base)', borderColor: 'var(--border-subtle)' }}
            >
              <div
                className="px-3 py-2 border-b flex items-center justify-between gap-2"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
              >
                <span className="num text-[10.5px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  DAX Measures Preview
                </span>
                <button
                  type="button"
                  onClick={handleCopyDax}
                  className="btn text-[10.5px] py-0.5 px-2"
                >
                  {copiedDax ? (
                    <>
                      <Check className="w-3 h-3 text-[#10b981]" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" aria-hidden="true" />
                      Copy DAX
                    </>
                  )}
                </button>
              </div>
              <pre
                className="num text-[11px] leading-relaxed p-3 m-0 overflow-x-auto"
                style={{ color: 'var(--text-primary)' }}
              >
                {SAMPLE_DAX}
              </pre>
            </div>
          )}

          <div
            className="pt-3 border-t flex flex-wrap items-center justify-between gap-2"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {company.name} · Scenario:{' '}
              <strong className="uppercase" style={{ color: 'var(--text-secondary)' }}>
                {company.assumptions.sc}
              </strong>
            </span>

            <div className="flex flex-wrap items-center gap-2">
              {selected === 'excel' && (
                <>
                  <button
                    type="button"
                    className="btn text-xs py-1.5 px-3"
                    onClick={() => {
                      onExport('csv');
                      onClose();
                    }}
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Download CSV
                  </button>
                  <button
                    type="button"
                    className="btn pri text-xs py-1.5 px-3.5"
                    onClick={() => {
                      onExport('xl');
                      onClose();
                    }}
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Download Excel (.xlsx)
                  </button>
                </>
              )}

              {selected === 'powerbi' && (
                <>
                  <button
                    type="button"
                    className="btn text-xs py-1.5 px-3"
                    onClick={() => {
                      onExport('dax');
                      onClose();
                    }}
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Download DAX (.txt)
                  </button>
                  <button
                    type="button"
                    className="btn pri text-xs py-1.5 px-3.5"
                    onClick={() => {
                      onExport('pbi');
                      onClose();
                    }}
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Download Star Schema
                  </button>
                </>
              )}

              {selected === 'pdf' && (
                <>
                  <button
                    type="button"
                    className="btn text-xs py-1.5 px-3"
                    onClick={() => {
                      onClose();
                      onPreviewPdf();
                    }}
                  >
                    Preview Tear-Sheet
                  </button>
                  <button
                    type="button"
                    className="btn pri text-xs py-1.5 px-3.5"
                    onClick={() => {
                      onExport('pdf');
                      onClose();
                    }}
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Download PDF (.pdf)
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
