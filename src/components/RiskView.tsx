import { evaluateRiskFlags } from '../finance/engine.ts';
import type { CompanyProfile } from '../finance/types.ts';

const SEVERITY_LABEL: Record<string, string> = {
  hi: 'High',
  me: 'Medium',
  up: 'OK',
  '': 'Pending',
};

const SEVERITY_CLASS: Record<string, string> = {
  hi: 'text-[#f87171] border-[#7a2c25]',
  me: 'text-[#f4f4f6] border-[#4b4b58]',
  up: 'text-[#34d399] border-[#1d4a33]',
  '': 'text-[#8e8e9a] border-[#2a2a34]',
};

export function RiskView({ company }: { company: CompanyProfile }) {
  const n = Math.max(0, company.years.length - 1);
  const flags = evaluateRiskFlags(company.inputs, company.sourcePages, n, {
    currency: company.currency,
    unitLabel: company.unitLabel,
    latestYear: company.years[n] ?? 'FY24',
  });

  return (
    <div>
      <h2>Risk intelligence</h2>
      <p className="mut mt-1">
        Rule-based flags for analyst review. Findings highlight quantitative anomalies and pending disclosures and never declare a company fraudulent or unsafe.
      </p>

      <div className="panel overflow-x-auto mt-3">
        <table className="fs-table">
          <thead>
            <tr>
              <th style={{ textAlign: 'left' }}>Severity</th>
              <th style={{ textAlign: 'left' }}>Area</th>
              <th style={{ textAlign: 'left' }}>Finding</th>
              <th style={{ textAlign: 'left' }}>Evidence</th>
              <th style={{ textAlign: 'left' }}>Source</th>
            </tr>
          </thead>
          <tbody>
            {flags.map((flag, idx) => (
              <tr key={`${flag.area}-${idx}`}>
                <td style={{ textAlign: 'left' }}>
                  <span
                    className={`inline-block px-2 py-0.5 text-[11px] rounded-[4px] border ${SEVERITY_CLASS[flag.severity]}`}
                  >
                    {SEVERITY_LABEL[flag.severity]}
                  </span>
                </td>
                <td style={{ textAlign: 'left' }}>{flag.area}</td>
                <td style={{ textAlign: 'left', whiteSpace: 'normal' }}>{flag.finding}</td>
                <td style={{ textAlign: 'left' }} className="num">
                  {flag.evidence || '—'}
                </td>
                <td style={{ textAlign: 'left' }} className="mut text-xs">
                  {flag.source || '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
