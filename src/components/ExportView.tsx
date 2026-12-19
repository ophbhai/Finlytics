import type { CompanyProfile } from '../finance/types.ts';

interface ExportViewProps {
  company: CompanyProfile;
  lastStatus: string | null;
  onExport: (kind: 'xl' | 'pbi' | 'dax' | 'csv' | 'rep' | 'pdf') => void;
  onPreviewReport?: () => void;
  exportHistory: Array<{ id: number; exportType: string; fileName: string; createdAt: string }>;
}

export function ExportView({ company, lastStatus, onExport, onPreviewReport, exportHistory }: ExportViewProps) {
  return (
    <div>
      <h2>Export</h2>
      <p className="mut mt-1">
        Your statement edits, active scenario assumptions, and market multiples for {company.name} ({company.ticker}) are included in every export.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 mt-3">
        <div className="panel pb flex flex-col justify-between gap-3 md:col-span-2 border-white/25 bg-[#0b0b0d]">
          <div>
            <div className="font-semibold text-white">Equity research PDF report (Print-ready)</div>
            <p className="mut mt-1 mb-0">
              Institutional white-paper initiation note with market multiples (P/E, P/B, EV/EBITDA), {company.years.length}-year historicals, 5-year forecast, DCF & CAPM WACC bridge, peer comps, and verified source links.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {onPreviewReport && (
              <button type="button" className="btn pri" onClick={onPreviewReport}>
                Preview & Print Report
              </button>
            )}
            <button type="button" className="btn" onClick={() => onExport('pdf')}>
              Download .pdf
            </button>
            <button type="button" className="btn" onClick={() => onExport('rep')}>
              Markdown (.md)
            </button>
          </div>
        </div>

        <div className="panel pb flex flex-col justify-between gap-3">
          <div>
            <div className="font-semibold text-[#ecece9]">Excel model</div>
            <p className="mut mt-1 mb-0">
              Statements and ratios with live Excel formulas on every calculated row, plus Forecast, Assumptions, and DCF sheets.
            </p>
          </div>
          <div>
            <button type="button" className="btn pri" onClick={() => onExport('xl')}>
              Download .xlsx
            </button>
          </div>
        </div>

        <div className="panel pb flex flex-col justify-between gap-3">
          <div>
            <div className="font-semibold text-[#ecece9]">Power BI dataset</div>
            <p className="mut mt-1 mb-0">
              Star-schema workbook (Dim_Year, Fact_Financials, Fact_Forecast) plus setup steps and DAX measures.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn pri" onClick={() => onExport('pbi')}>
              Dataset .xlsx
            </button>
            <button type="button" className="btn" onClick={() => onExport('dax')}>
              Setup .md
            </button>
          </div>
        </div>

        <div className="panel pb flex flex-col justify-between gap-3 md:col-span-2">
          <div>
            <div className="font-semibold text-[#ecece9]">CSV summary</div>
            <p className="mut mt-1 mb-0">Flat historical and five-year forecast summary table.</p>
          </div>
          <div>
            <button type="button" className="btn" onClick={() => onExport('csv')}>
              Download .csv
            </button>
          </div>
        </div>
      </div>

      {lastStatus && <p className="text-xs text-[#4fd18b] mt-3">{lastStatus}</p>}

      <p className="mut text-xs mt-3">
        Honest limitation: a compiled binary .pbix file cannot be generated directly in the browser. Use the star-schema Excel dataset + DAX setup guide above (or connect Power BI Desktop via OneDrive/SharePoint or PostgreSQL).
      </p>

      {exportHistory.length > 0 && (
        <div className="panel mt-4">
          <div className="ph">Recent exports</div>
          <div className="overflow-x-auto">
            <table className="fs-table">
              <thead>
                <tr>
                  <th style={{ textAlign: 'left' }}>File</th>
                  <th style={{ textAlign: 'left' }}>Type</th>
                  <th style={{ textAlign: 'left' }}>Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {exportHistory.map((item) => (
                  <tr key={item.id}>
                    <td style={{ textAlign: 'left' }}>{item.fileName}</td>
                    <td style={{ textAlign: 'left' }} className="mut">
                      {item.exportType}
                    </td>
                    <td style={{ textAlign: 'left' }} className="mut num">
                      {new Date(item.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
