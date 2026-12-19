import assert from 'node:assert/strict';
import test from 'node:test';
import { DEMO_COMPANIES } from './demoData.ts';
import { SCENARIO_PRESETS } from './engine.ts';
import { buildSensitivityMatrix } from '../components/DcfSensitivityHeatmap.tsx';
import { computeFootballFieldRanges } from '../components/ValuationFootballField.tsx';

test('buildSensitivityMatrix computes finite 5x5 EV matrices for Terminal g and Exit EV/EBITDA', () => {
  const company = DEMO_COMPANIES[0];
  for (const mode of ['tg', 'xm'] as const) {
    const { waccValues, colValues, baseEv, matrix } = buildSensitivityMatrix(company, mode);
    assert.equal(waccValues.length, 5);
    assert.equal(colValues.length, 5);
    assert.equal(matrix.length, 5);
    assert.ok(Number.isFinite(baseEv) && baseEv > 0);
    for (const row of matrix) {
      assert.equal(row.length, 5);
      for (const cell of row) {
        assert.ok(Number.isFinite(cell.ev), `EV not finite for mode=${mode}`);
        assert.ok(Number.isFinite(cell.px), `PX not finite for mode=${mode}`);
        assert.ok(Number.isFinite(cell.deltaVsBasePct), `Delta not finite for mode=${mode}`);
      }
    }
    // Base center cell should be ~0% vs base
    assert.ok(Math.abs(matrix[2][2].deltaVsBasePct) < 0.05);
  }
});

test('computeFootballFieldRanges returns 5 ordered finite valuation bars across Bear/Base/Bull', () => {
  const base = DEMO_COMPANIES[0];
  for (const sc of ['bear', 'base', 'bull'] as const) {
    const preset = SCENARIO_PRESETS[sc];
    const company = {
      ...base,
      assumptions: { ...base.assumptions, ...preset, sc },
    };
    const { baseEv, bars } = computeFootballFieldRanges(company);
    assert.ok(Number.isFinite(baseEv) && baseEv > 0);
    assert.equal(bars.length, 5);
    for (const bar of bars) {
      assert.ok(Number.isFinite(bar.low) && Number.isFinite(bar.mid) && Number.isFinite(bar.high));
      assert.ok(bar.low <= bar.mid && bar.mid <= bar.high, `Unordered bar: ${bar.label}`);
    }
  }
});
