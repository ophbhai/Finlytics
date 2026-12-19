import { useEffect, useRef, useState } from 'react';
import { FINANCIAL_GLOSSARY, type GlossaryEntry } from '../finance/analytics.ts';
import type { AppMode, UserSettings } from '../navigation.ts';

export function GlossaryGuideView() {
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<'ALL' | GlossaryEntry['category']>('ALL');

  const q = query.trim().toLowerCase();
  const filtered = FINANCIAL_GLOSSARY.filter((entry) => {
    const catOk = cat === 'ALL' || entry.category === cat;
    const textOk =
      !q ||
      entry.term.toLowerCase().includes(q) ||
      entry.definition.toLowerCase().includes(q);
    return catOk && textOk;
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2>Glossary & Accounting Guide</h2>
          <div className="text-xs text-[#8e8e9a] mt-0.5">
            Definitions, forensic screen thresholds & Ind AS vs US GAAP reconciliation notes
          </div>
        </div>
        <div className="seg" role="group" aria-label="Glossary category">
          {(['ALL', 'US GAAP vs Ind AS', 'Ratios', 'Valuation', 'Accounting'] as const).map(
            (c) => (
              <button
                key={c}
                type="button"
                className={`btn text-xs py-1 px-2 ${cat === c ? 'act' : ''}`}
                onClick={() => setCat(c)}
              >
                {c}
              </button>
            ),
          )}
        </div>
      </div>

      <div className="panel pb">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter terms (e.g. Beneish, Altman, Ind AS, WACC, FCFF)…"
          className="fs-input text-xs w-full"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {filtered.map((item) => (
          <div key={item.term} className="panel pb space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white">{item.term}</span>
              <span className="text-[10px] uppercase tracking-wider text-[#9fb0ce]">
                {item.category}
              </span>
            </div>
            <p className="text-xs text-[#a1a1aa] m-0 leading-relaxed">{item.definition}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SettingsView({
  settings,
  onUpdateSettings,
  onChangeMode,
}: {
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onChangeMode: (mode: AppMode) => void;
}) {
  const [savedNotice, setSavedNotice] = useState(false);
  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  function updateAndAck(patch: Partial<UserSettings>) {
    onUpdateSettings(patch);
    setSavedNotice(true);
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      setSavedNotice(false);
      saveTimerRef.current = null;
    }, 1800);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2>Terminal Settings & Preferences</h2>
          <div className="text-xs text-[#8e8e9a] mt-0.5">
            Currency display preference, FX assumptions, fiscal calendar alignment & mode defaults (persisted locally)
          </div>
        </div>
        {savedNotice && <span className="text-xs up">Preferences saved</span>}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        <div className="panel pb space-y-3">
          <div className="text-xs font-semibold text-white">Currency & Cross-Border FX</div>
          <div>
            <label className="block text-[11px] text-[#8e8e9a] mb-1">
              Preferred Comparison Currency
            </label>
            <div className="seg" role="group" aria-label="Preferred comparison currency">
              {(['REPORTED', 'INR', 'USD'] as const).map((curr) => (
                <button
                  key={curr}
                  type="button"
                  className={`btn text-xs py-1 px-2.5 ${settings.preferredCurrency === curr ? 'act' : ''}`}
                  onClick={() => updateAndAck({ preferredCurrency: curr })}
                >
                  {curr === 'REPORTED'
                    ? 'Reported Filing'
                    : curr === 'INR'
                      ? 'INR (₹ Crore)'
                      : 'USD ($ Million)'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="settings-fx" className="block text-[11px] text-[#8e8e9a] mb-1">
              Baseline USD / INR Exchange Rate
            </label>
            <input
              id="settings-fx"
              type="number"
              step={0.1}
              min={40}
              max={150}
              value={settings.usdInrRate}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (Number.isFinite(v) && v > 0) updateAndAck({ usdInrRate: v });
              }}
              className="fs-input num text-xs w-[120px]"
            />
          </div>
        </div>

        <div className="panel pb space-y-3">
          <div className="text-xs font-semibold text-white">Fiscal Calendar & Operating Mode</div>
          <div>
            <label className="block text-[11px] text-[#8e8e9a] mb-1">
              Fiscal Year Convention
            </label>
            <div className="seg" role="group" aria-label="Fiscal calendar preference">
              <button
                type="button"
                className={`btn text-xs py-1 px-2.5 ${settings.fiscalCalendar === 'apr-mar' ? 'act' : ''}`}
                onClick={() => updateAndAck({ fiscalCalendar: 'apr-mar' })}
              >
                India (Apr–Mar)
              </button>
              <button
                type="button"
                className={`btn text-xs py-1 px-2.5 ${settings.fiscalCalendar === 'jan-dec' ? 'act' : ''}`}
                onClick={() => updateAndAck({ fiscalCalendar: 'jan-dec' })}
              >
                US / Global (Jan–Dec)
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-[#8e8e9a] mb-1">
              Default Startup Mode
            </label>
            <div className="seg" role="group" aria-label="Default startup mode">
              <button
                type="button"
                className={`btn text-xs py-1 px-2.5 ${settings.defaultMode === 'company' ? 'act' : ''}`}
                onClick={() => {
                  updateAndAck({ defaultMode: 'company' });
                  onChangeMode('company');
                }}
              >
                Mode 1 · Workspace
              </button>
              <button
                type="button"
                className={`btn text-xs py-1 px-2.5 ${settings.defaultMode === 'analysis' ? 'act' : ''}`}
                onClick={() => {
                  updateAndAck({ defaultMode: 'analysis' });
                  onChangeMode('analysis');
                }}
              >
                Mode 2 · Analysis
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-[#8e8e9a] mb-1">
              Workspace Density
            </label>
            <div className="seg" role="group" aria-label="Workspace density">
              <button
                type="button"
                className={`btn text-xs py-1 px-2.5 ${settings.density === 'comfortable' ? 'act' : ''}`}
                onClick={() => updateAndAck({ density: 'comfortable' })}
              >
                Comfortable
              </button>
              <button
                type="button"
                className={`btn text-xs py-1 px-2.5 ${settings.density === 'compact' ? 'act' : ''}`}
                onClick={() => updateAndAck({ density: 'compact' })}
              >
                Compact
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
