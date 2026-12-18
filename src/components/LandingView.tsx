interface LandingViewProps {
  onEnterWorkspace: (plan: 'trial' | 'pro' | 'team') => void;
  onSignIn: () => void;
  userEmail: string | null;
  authBusy: boolean;
}

const FEATURE_TILES = [
  {
    code: '01',
    title: 'Multi-year market & filing intelligence',
    desc: 'Search NSE/BSE and NYSE/NASDAQ across flexible 3Y–10Y+ timelines or upload PDF/Excel filings with line-item provenance.',
  },
  {
    code: '02',
    title: 'Three-statement financial model',
    desc: 'Interactive Excel-style statements, dynamic ratios, and scenario projections with transparent assumption drivers.',
  },
  {
    code: '03',
    title: 'DCF & CAPM auto-WACC',
    desc: 'Perpetuity and exit multiple bridges, live equity beta sync, sensitivity tables, and valuation football fields.',
  },
  {
    code: '04',
    title: 'Cross-border peer comps & FX',
    desc: 'Automatic sector peer ingestion across India and US markets with live USD/INR currency normalization.',
  },
  {
    code: '05',
    title: 'Power BI star schema & Excel',
    desc: 'Export formula-driven Excel workbooks, Power BI star schemas with DAX measures, and print-ready research PDFs.',
  },
  {
    code: '06',
    title: 'Analyst Copilot & risk flags',
    desc: 'Rule-based financial health diagnostics and an analyst assistant separating statement facts from interpretation.',
  },
];

const PLANS: Array<{ id: 'trial' | 'pro' | 'team'; name: string; audience: string; desc: string; cta: string; primary?: boolean }> = [
  {
    id: 'trial',
    name: 'Trial',
    audience: 'Individual evaluation',
    desc: 'Single workspace · 7 days · full terminal preview & demo benchmarks.',
    cta: 'Open terminal',
  },
  {
    id: 'pro',
    name: 'Pro',
    audience: 'Analysts & associates',
    desc: 'Unlimited India & US equities · custom 10Y+ timelines, auto-peers, PDF & Excel exports.',
    cta: 'Launch Pro workspace',
    primary: true,
  },
  {
    id: 'team',
    name: 'Team',
    audience: 'Deal & research desks',
    desc: 'Shared Cloud SQL workspaces · cell-level annotations, export audit logs & private deal rooms.',
    cta: 'Enter Team workspace',
  },
];

export function LandingView({ onEnterWorkspace, onSignIn, userEmail, authBusy }: LandingViewProps) {
  return (
    <section className="min-h-screen bg-[#050507] text-[#f4f4f6]">
      <div className="max-w-[1120px] mx-auto px-6 py-12">
        <header className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#1d1d24]">
          <div className="flex items-center gap-3">
            <span className="text-[17px] font-semibold tracking-tight text-white">FinSight AI</span>
            <span className="text-xs text-[#8e8e9a] border-l border-[#272730] pl-3">
              Institutional Research & Modelling Terminal · Ind AS & US GAAP
            </span>
          </div>
          <div className="flex items-center gap-2">
            {userEmail ? (
              <button type="button" className="btn pri" onClick={() => onEnterWorkspace('pro')}>
                Open terminal ({userEmail})
              </button>
            ) : (
              <>
                <button type="button" className="btn" onClick={onSignIn} disabled={authBusy}>
                  {authBusy ? 'Signing in…' : 'Sign in with Google'}
                </button>
                <button type="button" className="btn pri" onClick={() => onEnterWorkspace('pro')}>
                  Launch terminal
                </button>
              </>
            )}
          </div>
        </header>

        <div className="pt-10 pb-8 max-w-3xl">
          <div className="text-[11px] uppercase tracking-[0.14em] text-[#8e8e9a] font-semibold mb-3">
            EQUITY RESEARCH · FINANCIAL MODELLING · CROSS-BORDER COMPS
          </div>
          <h1 className="text-[clamp(32px,4.8vw,50px)] leading-[1.08] tracking-[-0.03em] font-semibold text-white text-balance">
            Audited filings in. Banker-grade three-statement models out.
          </h1>
          <p className="text-[15.5px] text-[#a1a1aa] max-w-[64ch] mt-4 leading-relaxed">
            Pull up to 10+ years of Ind AS and US GAAP financials directly from live filings or annual reports, edit statements with live formula integrity, benchmark cross-border sector peers in INR or USD, and export Excel models, Power BI datasets, and research PDFs.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-2">
          {FEATURE_TILES.map((tile) => (
            <div key={tile.title} className="panel p-4 bg-[#09090d]">
              <div className="text-[11px] num text-[#7c7c88] mb-1.5">{tile.code}</div>
              <div className="font-semibold text-white mb-1">{tile.title}</div>
              <p className="text-xs text-[#9d9da8] leading-relaxed m-0">{tile.desc}</p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4">
          {PLANS.map((plan) => (
            <div key={plan.id} className="panel p-4 bg-[#09090d] flex flex-col justify-between gap-4">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-[#7c7c88] font-medium">
                  {plan.audience}
                </div>
                <h2 className="mt-1">{plan.name}</h2>
                <p className="text-xs text-[#9d9da8] mt-1.5 mb-0 leading-relaxed">{plan.desc}</p>
              </div>
              <div>
                <button
                  type="button"
                  className={`btn w-full ${plan.primary ? 'pri' : ''}`}
                  onClick={() => onEnterWorkspace(plan.id)}
                >
                  {plan.cta}
                </button>
              </div>
            </div>
          ))}
        </div>

        <p className="mut mt-5 text-xs">
          Launch immediately with illustrative benchmarks or search live NSE/BSE & NYSE/NASDAQ tickers. Sign in with Google to persist models, edits, and team annotations in Cloud SQL.
        </p>
      </div>
    </section>
  );
}
