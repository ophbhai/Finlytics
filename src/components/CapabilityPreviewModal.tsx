import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Check,
  Database,
  FileSpreadsheet,
  Globe2,
  ShieldCheck,
  TrendingUp,
  X,
} from 'lucide-react';
import type { AppMode } from '../navigation.ts';
import {
  CROSS_BORDER_PEERS,
  formatConvertedRevenue,
} from './landingPreviewMath.ts';

export type CapabilityId =
  | 'ingestion'
  | 'three-statement'
  | 'powerbi'
  | 'dcf'
  | 'comps'
  | 'copilot';

export interface CapabilityDef {
  id: CapabilityId;
  code: string;
  mode: AppMode;
  modeLabel: string;
  title: string;
  desc: string;
  previewHint: string;
  ctaLabel: string;
  icon: typeof Database;
}

export const COMPANY_CAPABILITIES: CapabilityDef[] = [
  {
    id: 'ingestion',
    code: '01',
    mode: 'company',
    modeLabel: 'Mode 1 · Company Studio',
    title: 'Multi-year filing & PDF/Excel ingestion',
    desc: 'Upload annual reports or multi-sheet workbooks to extract 3Y–10Y+ Ind AS and US GAAP figures with page-level provenance.',
    previewHint: 'Preview extraction & tie checks',
    ctaLabel: 'Open Filing Upload',
    icon: Database,
  },
  {
    id: 'three-statement',
    code: '02',
    mode: 'company',
    modeLabel: 'Mode 1 · Company Studio',
    title: 'Three-statement financial model',
    desc: 'Linked Income Statement, Balance Sheet, and Cash Flow schedules with live cell editing, formula integrity, and balance-sheet tie checks.',
    previewHint: 'Preview linked P&L / BS / CF',
    ctaLabel: 'Open Statements Editor',
    icon: FileSpreadsheet,
  },
  {
    id: 'powerbi',
    code: '03',
    mode: 'company',
    modeLabel: 'Mode 1 · Company Studio',
    title: 'Power BI star schema & Excel exports',
    desc: 'Export formula-driven Excel workbooks, normalized star-schema datasets with ready DAX measures, and print-ready executive PDFs.',
    previewHint: 'Preview schema & DAX measures',
    ctaLabel: 'Open Power BI Hub',
    icon: BarChart3,
  },
];

export const ANALYST_CAPABILITIES: CapabilityDef[] = [
  {
    id: 'dcf',
    code: '04',
    mode: 'analysis',
    modeLabel: 'Mode 2 · Analyst Forecast',
    title: 'DCF & CAPM auto-WACC',
    desc: 'Perpetuity growth and exit multiple valuation bridges powered by live beta sync, risk-free rates, and interactive sensitivity tables.',
    previewHint: 'Preview live valuation bridge',
    ctaLabel: 'Open Valuation & DCF',
    icon: TrendingUp,
  },
  {
    id: 'comps',
    code: '05',
    mode: 'analysis',
    modeLabel: 'Mode 2 · Analyst Forecast',
    title: 'Cross-border peer comps & FX',
    desc: 'Benchmark Indian and US sector peers side by side with dynamic USD/INR normalization across revenue, multiples, and return ratios.',
    previewHint: 'Preview normalized peer comps',
    ctaLabel: 'Open Peer Compare',
    icon: Globe2,
  },
  {
    id: 'copilot',
    code: '06',
    mode: 'analysis',
    modeLabel: 'Mode 2 · Analyst Forecast',
    title: 'Gemini analyst & risk flags',
    desc: 'Rule-based Beneish, Altman, and audit checks paired with an assistant separating cited statement facts from interpretation.',
    previewHint: 'Preview FACT vs INTERPRETATION',
    ctaLabel: 'Open Analyst Forecast',
    icon: ShieldCheck,
  },
];

interface CapabilityPreviewModalProps {
  capability: CapabilityDef | null;
  onClose: () => void;
  onLaunch: (mode: AppMode) => void;
}

function IngestionPreview() {
  const [source, setSource] = useState<'pdf' | 'xlsx'>('pdf');
  const rows =
    source === 'pdf'
      ? [
          { item: 'Revenue from operations', fy24: '₹6,410.0 cr', ref: 'Annual Report p.112', status: 'Verified' },
          { item: 'Employee benefits', fy24: '₹1,105.0 cr', ref: 'Note 28, p.148', status: 'Verified' },
          { item: 'Total borrowings', fy24: '₹940.0 cr', ref: 'Balance Sheet p.114', status: 'Verified' },
          { item: 'Cash from operations', fy24: '₹700.0 cr', ref: 'Cash Flow p.118', status: 'Verified' },
        ]
      : [
          { item: 'Revenue from operations', fy24: '₹6,410.0 cr', ref: 'Sheet: Consolidated!F6', status: 'Mapped' },
          { item: 'Raw materials & COGS', fy24: '₹2,920.0 cr', ref: 'Sheet: Consolidated!F8', status: 'Mapped' },
          { item: 'Property, plant & equip.', fy24: '₹2,410.0 cr', ref: 'Sheet: Balance_Sheet!F5', status: 'Mapped' },
          { item: 'Capital expenditure', fy24: '₹340.0 cr', ref: 'Sheet: Cash_Flow!F14', status: 'Mapped' },
        ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-[5px] border border-white/[0.1] bg-[#0b0b0d] p-0.5">
          <button
            type="button"
            onClick={() => setSource('pdf')}
            className={`px-3 py-1.5 text-xs font-medium rounded-[4px] cursor-pointer transition-colors ${
              source === 'pdf' ? 'bg-[#1F2736] text-[#F4F5F7]' : 'text-[#94A3B8] hover:text-[#F4F5F7]'
            }`}
          >
            Annual Report PDF
          </button>
          <button
            type="button"
            onClick={() => setSource('xlsx')}
            className={`px-3 py-1.5 text-xs font-medium rounded-[4px] cursor-pointer transition-colors ${
              source === 'xlsx' ? 'bg-[#1F2736] text-[#F4F5F7]' : 'text-[#94A3B8] hover:text-[#F4F5F7]'
            }`}
          >
            Excel Workbook (.xlsx)
          </button>
        </div>
        <span className="text-xs text-[#5EA88A] flex items-center gap-1.5">
          <Check size={13} aria-hidden="true" />
          Balance Sheet Tie: OK (Δ 0.0)
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
        {['1. Read file', '2. Extract tables', '3. Map Ind AS', '4. Link citations'].map((stage) => (
          <div
            key={stage}
            className="rounded-[5px] border border-white/[0.08] bg-[#0b0b0d] px-2.5 py-2 text-[#CBD5E1] flex items-center justify-between"
          >
            <span>{stage}</span>
            <Check size={12} aria-hidden="true" className="text-[#5EA88A]" />
          </div>
        ))}
      </div>

      <div className="overflow-x-auto rounded-md border border-white/[0.08] bg-[#0C0F15]">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="border-b border-white/[0.08] text-[#8B99AE]">
              <th className="text-left font-medium py-2 px-3">Standard Line Item</th>
              <th className="text-right font-medium py-2 px-3 num">FY24 Value</th>
              <th className="text-left font-medium py-2 px-3">Source Provenance</th>
              <th className="text-right font-medium py-2 px-3">Check</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.item} className="border-b border-white/[0.06] last:border-b-0 text-[#CBD5E1]">
                <td className="py-2.5 px-3 font-medium text-[#F4F5F7]">{r.item}</td>
                <td className="py-2.5 px-3 text-right num text-[#F4F5F7]">{r.fy24}</td>
                <td className="py-2.5 px-3 num text-[#7FA6C9]">{r.ref}</td>
                <td className="py-2.5 px-3 text-right text-[#5EA88A]">{r.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ThreeStatementPreview() {
  const [revGrowth, setRevGrowth] = useState(12);
  const [cogsPct, setCogsPct] = useState(46);

  const baseRev = 6410;
  const rev = Math.round(baseRev * (1 + revGrowth / 100));
  const cogs = Math.round(rev * (cogsPct / 100));
  const opex = 2210;
  const ebitda = rev - cogs - opex;
  const da = 290;
  const ebit = ebitda - da;
  const interest = 75;
  const tax = Math.round(Math.max(0, ebit - interest) * 0.25);
  const pat = ebit - interest - tax;
  const cfo = pat + da - 60;
  const capex = 340;
  const endCash = 540 + cfo - capex;
  const totalAssets = 5620 + (endCash - 540);
  const totalLiabEq = 5620 + (pat - (capex - da + 60) + (cfo - pat - da + 60));
  const diff = totalAssets - totalLiabEq;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="block">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-[#94A3B8]">Revenue Growth (FY25E)</span>
            <span className="num text-[#F4F5F7] font-medium">+{revGrowth}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={25}
            step={1}
            value={revGrowth}
            onChange={(e) => setRevGrowth(Number(e.target.value))}
            aria-label="Preview revenue growth"
            className="w-full accent-[#7FA6C9] cursor-pointer h-1.5 bg-[#1D2432] rounded-lg"
          />
        </label>
        <label className="block">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-[#94A3B8]">Materials / COGS %</span>
            <span className="num text-[#F4F5F7] font-medium">{cogsPct}%</span>
          </div>
          <input
            type="range"
            min={35}
            max={58}
            step={1}
            value={cogsPct}
            onChange={(e) => setCogsPct(Number(e.target.value))}
            aria-label="Preview COGS percent"
            className="w-full accent-[#7FA6C9] cursor-pointer h-1.5 bg-[#1D2432] rounded-lg"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-md border border-white/[0.08] bg-[#0C0F15] p-3.5 space-y-2">
          <div className="text-[11px] uppercase tracking-[0.06em] text-[#7FA6C9] font-medium">
            Income Statement
          </div>
          <div className="flex justify-between text-xs">
            <span className="text-[#94A3B8]">Revenue</span>
            <span className="num text-[#F4F5F7] font-medium">₹{rev.toLocaleString('en-IN')}</span>
          </div>
          <div className="flex justify-between text-xs">
            <span className="text-[#94A3B8]">EBITDA</span>
            <span className="num text-[#F4F5F7] font-medium">₹{ebitda.toLocaleString('en-IN')}</span>
          </div>
          <div className="flex justify-between text-xs pt-1.5 border-t border-white/[0.08]">
            <span className="text-[#E2E8F0] font-medium">Net Profit</span>
            <span className="num text-[#5EA88A] font-semibold">₹{pat.toLocaleString('en-IN')}</span>
          </div>
        </div>

        <div className="rounded-md border border-white/[0.08] bg-[#0C0F15] p-3.5 space-y-2">
          <div className="text-[11px] uppercase tracking-[0.06em] text-[#7FA6C9] font-medium">
            Cash Flow
          </div>
          <div className="flex justify-between text-xs">
            <span className="text-[#94A3B8]">CFO</span>
            <span className="num text-[#F4F5F7] font-medium">₹{cfo.toLocaleString('en-IN')}</span>
          </div>
          <div className="flex justify-between text-xs">
            <span className="text-[#94A3B8]">Capex</span>
            <span className="num text-[#CBD5E1]">(₹{capex})</span>
          </div>
          <div className="flex justify-between text-xs pt-1.5 border-t border-white/[0.08]">
            <span className="text-[#E2E8F0] font-medium">Closing Cash</span>
            <span className="num text-[#F4F5F7] font-semibold">₹{endCash.toLocaleString('en-IN')}</span>
          </div>
        </div>

        <div className="rounded-md border border-white/[0.08] bg-[#0C0F15] p-3.5 space-y-2">
          <div className="text-[11px] uppercase tracking-[0.06em] text-[#7FA6C9] font-medium">
            Balance Sheet
          </div>
          <div className="flex justify-between text-xs">
            <span className="text-[#94A3B8]">Total Assets</span>
            <span className="num text-[#F4F5F7] font-medium">₹{totalAssets.toLocaleString('en-IN')}</span>
          </div>
          <div className="flex justify-between text-xs">
            <span className="text-[#94A3B8]">Liab. + Equity</span>
            <span className="num text-[#F4F5F7] font-medium">₹{totalLiabEq.toLocaleString('en-IN')}</span>
          </div>
          <div className="flex justify-between text-xs pt-1.5 border-t border-white/[0.08]">
            <span className="text-[#E2E8F0] font-medium">Tie Check</span>
            <span className="num text-[#5EA88A] font-semibold">
              {Math.abs(diff) < 0.01 ? 'Balanced (0)' : `Δ ${diff}`}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function PowerBiPreview() {
  const [daxKey, setDaxKey] = useState<'margin' | 'growth' | 'fcff'>('margin');
  const daxSnippets = {
    margin: {
      label: 'EBITDA Margin %',
      code: `EBITDA Margin = DIVIDE(\n  CALCULATE(SUM(Fact_Financials[Value]), Fact_Financials[Item] = "EBITDA"),\n  CALCULATE(SUM(Fact_Financials[Value]), Fact_Financials[Item] = "Revenue"),\n  0\n)`,
    },
    growth: {
      label: 'Revenue YoY %',
      code: `Rev YoY = VAR Curr = [Revenue]\nVAR Prev = CALCULATE([Revenue], DATEADD(Dim_Year[Date], -1, YEAR))\nRETURN DIVIDE(Curr - Prev, Prev)`,
    },
    fcff: {
      label: 'Forecast FCFF',
      code: `FCFF Forecast = SUMX(\n  FILTER(Fact_Forecast, Fact_Forecast[Scenario] = "Base"),\n  Fact_Forecast[FCFF]\n)`,
    },
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2.5 text-xs">
        <div className="rounded-md border border-white/[0.08] bg-[#0C0F15] p-3">
          <div className="num font-semibold text-[#7FA6C9]">Dim_Year</div>
          <div className="text-[11px] text-[#8B99AE] mt-1">Year · Date · FiscalPeriod</div>
        </div>
        <div className="rounded-md border border-[#5EA88A]/45 bg-[#111114] p-3">
          <div className="num font-semibold text-[#F4F5F7]">Fact_Financials</div>
          <div className="text-[11px] text-[#94A3B8] mt-1">1-to-many · Item · Value · Source</div>
        </div>
        <div className="rounded-md border border-white/[0.08] bg-[#0C0F15] p-3">
          <div className="num font-semibold text-[#7FA6C9]">Fact_Forecast</div>
          <div className="text-[11px] text-[#8B99AE] mt-1">Scenario · FCFF · Margin</div>
        </div>
      </div>

      <div>
        <div className="flex flex-wrap items-center gap-1.5 mb-2">
          {(Object.keys(daxSnippets) as Array<'margin' | 'growth' | 'fcff'>).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setDaxKey(key)}
              className={`px-2.5 py-1 rounded-[4px] text-xs font-medium cursor-pointer transition-colors border ${
                daxKey === key
                  ? 'bg-[#1F2736] border-white/[0.2] text-[#F4F5F7]'
                  : 'bg-[#0b0b0d] border-white/[0.08] text-[#94A3B8] hover:text-[#F4F5F7]'
              }`}
            >
              {daxSnippets[key].label}
            </button>
          ))}
        </div>
        <pre className="num text-[11.5px] leading-relaxed rounded-md border border-white/[0.08] bg-[#090C11] p-3.5 text-[#CBD5E1] overflow-x-auto m-0">
          {daxSnippets[daxKey].code}
        </pre>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#8B99AE]">
        <span>Excel workbook tabs included:</span>
        {['Summary', 'Income_Statement', 'Balance_Sheet', 'Cash_Flow', 'DCF_Model', 'Sensitivity'].map((tab) => (
          <span key={tab} className="num text-[#CBD5E1]">
            {tab}
          </span>
        ))}
      </div>
    </div>
  );
}

function DcfBridgePreview() {
  const [beta, setBeta] = useState(1.1);
  const [rf, setRf] = useState(6.8);
  const [erp, setErp] = useState(5.2);

  const wacc = Math.max(8.0, Math.min(16.0, rf + beta * erp - 0.8));
  const tg = 5.0;
  const pvExplicit = Math.round(2850 / Math.pow(wacc / 10.5, 0.45));
  const pvTerminal = Math.round((890 * (1 + tg / 100)) / Math.max(0.02, (wacc - tg) / 100) / Math.pow(1 + wacc / 100, 5));
  const ev = pvExplicit + pvTerminal;
  const netDebt = 320;
  const equityVal = Math.max(0, ev - netDebt);
  const shares = 50;
  const impliedPx = equityVal / shares;
  const maxBar = Math.max(ev, equityVal, 1);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <label className="block">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-[#94A3B8]">Equity Beta</span>
            <span className="num text-[#F4F5F7] font-medium">{beta.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.6}
            max={1.8}
            step={0.05}
            value={beta}
            onChange={(e) => setBeta(Number(e.target.value))}
            aria-label="Preview equity beta"
            className="w-full accent-[#5EA88A] cursor-pointer h-1.5 bg-[#1D2432] rounded-lg"
          />
        </label>
        <label className="block">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-[#94A3B8]">Risk-Free Rate</span>
            <span className="num text-[#F4F5F7] font-medium">{rf.toFixed(1)}%</span>
          </div>
          <input
            type="range"
            min={3.5}
            max={8.0}
            step={0.1}
            value={rf}
            onChange={(e) => setRf(Number(e.target.value))}
            aria-label="Preview risk-free rate"
            className="w-full accent-[#5EA88A] cursor-pointer h-1.5 bg-[#1D2432] rounded-lg"
          />
        </label>
        <label className="block">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-[#94A3B8]">Equity Risk Prem.</span>
            <span className="num text-[#F4F5F7] font-medium">{erp.toFixed(1)}%</span>
          </div>
          <input
            type="range"
            min={4.0}
            max={7.5}
            step={0.1}
            value={erp}
            onChange={(e) => setErp(Number(e.target.value))}
            aria-label="Preview equity risk premium"
            className="w-full accent-[#5EA88A] cursor-pointer h-1.5 bg-[#1D2432] rounded-lg"
          />
        </label>
      </div>

      {/* Valuation Bridge Bars */}
      <div className="rounded-md border border-white/[0.08] bg-[#0C0F15] p-4 space-y-3">
        {[
          { label: 'PV Explicit FCFF (Y1–Y5)', val: pvExplicit, color: 'bg-[#7FA6C9]' },
          { label: 'PV Terminal Value', val: pvTerminal, color: 'bg-[#5B87B0]' },
          { label: 'Less: Net Debt', val: -netDebt, color: 'bg-[#D47A7A]' },
          { label: 'Implied Equity Value', val: equityVal, color: 'bg-[#5EA88A]' },
        ].map((step) => {
          const widthPct = Math.min(100, Math.max(4, (Math.abs(step.val) / maxBar) * 100));
          return (
            <div key={step.label} className="grid grid-cols-[150px_1fr_92px] items-center gap-3 text-xs">
              <span className="text-[#CBD5E1] truncate">{step.label}</span>
              <div className="h-3 rounded bg-[#111114] overflow-hidden">
                <div className={`h-full rounded ${step.color}`} style={{ width: `${widthPct}%` }} />
              </div>
              <span className="num text-right font-medium text-[#F4F5F7]">
                {step.val < 0 ? '-' : ''}₹{Math.abs(step.val).toLocaleString('en-IN')} cr
              </span>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-3 gap-3 pt-1">
        <div>
          <div className="text-[11px] text-[#8B99AE]">Auto-WACC</div>
          <div className="num text-base font-semibold text-[#F4F5F7]">{wacc.toFixed(2)}%</div>
        </div>
        <div>
          <div className="text-[11px] text-[#8B99AE]">Enterprise Value</div>
          <div className="num text-base font-semibold text-[#F4F5F7]">₹{ev.toLocaleString('en-IN')} cr</div>
        </div>
        <div className="text-right">
          <div className="text-[11px] text-[#8B99AE]">Implied Price / Share</div>
          <div className="num text-base font-semibold text-[#5EA88A]">₹{impliedPx.toFixed(2)}</div>
        </div>
      </div>
    </div>
  );
}

function CompsPreview() {
  const [ccy, setCcy] = useState<'INR' | 'USD'>('USD');
  const [fx, setFx] = useState(86);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-[5px] border border-white/[0.1] bg-[#0b0b0d] p-0.5">
          <button
            type="button"
            onClick={() => setCcy('INR')}
            className={`px-3 py-1 text-xs font-medium rounded-[4px] cursor-pointer ${
              ccy === 'INR' ? 'bg-[#1F2736] text-[#F4F5F7]' : 'text-[#94A3B8] hover:text-[#F4F5F7]'
            }`}
          >
            INR (₹ cr)
          </button>
          <button
            type="button"
            onClick={() => setCcy('USD')}
            className={`px-3 py-1 text-xs font-medium rounded-[4px] cursor-pointer ${
              ccy === 'USD' ? 'bg-[#1F2736] text-[#F4F5F7]' : 'text-[#94A3B8] hover:text-[#F4F5F7]'
            }`}
          >
            USD ($ B/M)
          </button>
        </div>
        <label className="flex items-center gap-2 text-xs text-[#94A3B8]">
          <span>USD/INR</span>
          <input
            type="range"
            min={78}
            max={96}
            step={0.5}
            value={fx}
            onChange={(e) => setFx(Number(e.target.value))}
            aria-label="Peer FX rate"
            className="w-24 accent-[#5EA88A] cursor-pointer"
          />
          <span className="num text-[#F4F5F7] font-medium">₹{fx.toFixed(1)}</span>
        </label>
      </div>

      <div className="overflow-x-auto rounded-md border border-white/[0.08] bg-[#0C0F15]">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="border-b border-white/[0.08] text-[#8B99AE]">
              <th className="text-left font-medium py-2 px-3">Peer</th>
              <th className="text-right font-medium py-2 px-3">Normalized Rev</th>
              <th className="text-right font-medium py-2 px-3 num">EV/EBITDA</th>
              <th className="text-right font-medium py-2 px-3 num">P/E</th>
              <th className="text-right font-medium py-2 px-3 num">ROE</th>
            </tr>
          </thead>
          <tbody>
            {CROSS_BORDER_PEERS.map((p) => (
              <tr key={p.ticker} className="border-b border-white/[0.06] last:border-b-0 text-[#CBD5E1]">
                <td className="py-2.5 px-3">
                  <div className="num font-semibold text-[#F4F5F7]">{p.ticker}</div>
                  <div className="text-[11px] text-[#7D8BA1]">{p.company}</div>
                </td>
                <td className="py-2.5 px-3 text-right num text-[#F4F5F7]">
                  {formatConvertedRevenue(p.revenueInrCr, ccy, fx)}
                </td>
                <td className="py-2.5 px-3 text-right num">{p.evEbitda.toFixed(1)}x</td>
                <td className="py-2.5 px-3 text-right num">{p.peRatio.toFixed(1)}x</td>
                <td className="py-2.5 px-3 text-right num text-[#5EA88A]">{p.roePct.toFixed(1)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CopilotPreview() {
  const [promptKey, setPromptKey] = useState<'margins' | 'debt' | 'risk'>('margins');
  const answers = {
    margins: {
      q: 'Why did EBITDA margin expand in FY24?',
      fact: 'FACT (p.112, p.148): EBITDA margin rose from 18.7% (FY23) to 19.5% (FY24) as raw material share declined 1.1 pts while employee cost scaled 0.3 pts slower than revenue.',
      interp: 'INTERPRETATION: Operating leverage and moderated input costs drove +80 bps expansion without relying on one-off other income.',
    },
    debt: {
      q: 'Explain the leverage trajectory.',
      fact: 'FACT (p.114): Total borrowings fell from ₹1,320 cr (FY22) to ₹940 cr (FY24); Net Debt / EBITDA moved from 0.84x to 0.26x with interest coverage at 12.97x.',
      interp: 'INTERPRETATION: Deleveraging from internal cash generation materially lowers refinancing sensitivity across rising-rate scenarios.',
    },
    risk: {
      q: 'Are there any forensic earnings flags?',
      fact: 'FACT (p.118): Beneish M-Score stands at -2.41 (below -1.78 threshold) and Altman Z-Score at 4.18 (Safe Zone). CFO/PAT conversion averaged 103.5% over FY22–FY24.',
      interp: 'INTERPRETATION: No acute accrual manipulation signals detected; continue monitoring trade receivables days vs revenue growth.',
    },
  };
  const current = answers[promptKey];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {[
          { k: 'margins' as const, label: 'Margin expansion' },
          { k: 'debt' as const, label: 'Debt trajectory' },
          { k: 'risk' as const, label: 'Forensic check' },
        ].map((btn) => (
          <button
            key={btn.k}
            type="button"
            onClick={() => setPromptKey(btn.k)}
            className={`px-3 py-1.5 rounded-[5px] text-xs font-medium cursor-pointer border transition-colors ${
              promptKey === btn.k
                ? 'bg-[#1F2736] border-white/[0.2] text-[#F4F5F7]'
                : 'bg-[#0b0b0d] border-white/[0.08] text-[#94A3B8] hover:text-[#F4F5F7]'
            }`}
          >
            {btn.label}
          </button>
        ))}
      </div>

      <div className="rounded-md border border-white/[0.08] bg-[#0C0F15] p-4 space-y-3 text-xs leading-relaxed">
        <div className="text-[#94A3B8] font-medium">Prompt: {current.q}</div>
        <div className="text-[#F4F5F7] bg-[#111114] rounded p-3 border border-white/[0.06]">
          {current.fact}
        </div>
        <div className="text-[#CBD5E1] bg-[#111114] rounded p-3 border border-[#5EA88A]/25">
          {current.interp}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2.5 text-xs">
        <div className="rounded-md border border-white/[0.08] bg-[#0b0b0d] p-2.5">
          <div className="text-[10.5px] text-[#8B99AE]">Beneish M-Score</div>
          <div className="num font-semibold text-[#5EA88A] mt-0.5">-2.41 · Low risk</div>
        </div>
        <div className="rounded-md border border-white/[0.08] bg-[#0b0b0d] p-2.5">
          <div className="text-[10.5px] text-[#8B99AE]">Altman Z-Score</div>
          <div className="num font-semibold text-[#5EA88A] mt-0.5">4.18 · Safe</div>
        </div>
        <div className="rounded-md border border-white/[0.08] bg-[#0b0b0d] p-2.5">
          <div className="text-[10.5px] text-[#8B99AE]">CFO / PAT (3Y)</div>
          <div className="num font-semibold text-[#F4F5F7] mt-0.5">103.5%</div>
        </div>
      </div>
    </div>
  );
}

export function CapabilityPreviewModal({
  capability,
  onClose,
  onLaunch,
}: CapabilityPreviewModalProps) {
  useEffect(() => {
    if (!capability) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [capability, onClose]);

  if (!capability) return null;
  const Icon = capability.icon;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="capability-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="modal-enter w-full max-w-[680px] rounded-lg border border-white/[0.14] bg-[#0b0b0d] text-[#F4F5F7] shadow-2xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-[#7FA6C9] font-medium mb-1">
              <Icon size={14} aria-hidden="true" />
              <span>{capability.modeLabel}</span>
            </div>
            <h3
              id="capability-modal-title"
              className="font-editorial text-2xl font-medium text-[#F4F5F7] leading-tight"
            >
              {capability.title}
            </h3>
            <p className="text-xs text-[#94A3B8] mt-1 m-0">{capability.desc}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close capability preview"
            className="p-1.5 rounded-[5px] text-[#94A3B8] hover:text-[#F4F5F7] hover:bg-white/[0.08] border border-transparent bg-transparent cursor-pointer shrink-0 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-6 max-h-[65vh] overflow-y-auto">
          {capability.id === 'ingestion' && <IngestionPreview />}
          {capability.id === 'three-statement' && <ThreeStatementPreview />}
          {capability.id === 'powerbi' && <PowerBiPreview />}
          {capability.id === 'dcf' && <DcfBridgePreview />}
          {capability.id === 'comps' && <CompsPreview />}
          {capability.id === 'copilot' && <CopilotPreview />}
        </div>

        <div className="px-6 py-3.5 border-t border-white/[0.08] bg-[#0b0b0d] flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] text-[#7D8BA1]">
            Interactive example mockup · Illustrative benchmark dataset
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-[5px] border border-white/[0.12] bg-transparent text-xs font-medium text-[#CBD5E1] hover:text-white hover:bg-white/[0.05] cursor-pointer transition-colors"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onLaunch(capability.mode);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[5px] bg-[#F4F5F7] text-[#050506] text-xs font-semibold hover:bg-white border-0 cursor-pointer transition-colors"
            >
              {capability.ctaLabel}
              <ArrowRight size={13} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
