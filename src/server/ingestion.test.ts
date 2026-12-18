import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { parseSpreadsheetBuffer } from './ingestion.ts';

test('parseSpreadsheetBuffer extracts standard Indian company line items from an Excel workbook', () => {
  const wb = XLSX.utils.book_new();
  const rows = [
    ['Line Item', 'FY20', 'FY21', 'FY22', 'FY23', 'FY24', 'Source'],
    ['Revenue from operations', 1000, 1100, 1250, 1400, 1600, 'p.45'],
    ['Raw materials & consumables', 450, 490, 560, 620, 700, 'p.46'],
    ['Employee benefits', 150, 160, 180, 200, 220, 'p.46'],
    ['Other operating expenses', 180, 200, 220, 240, 260, 'p.46'],
    ['Total borrowings', 300, 280, 260, 240, 220, 'p.52'],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Financials');
  const buf = Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));

  const parsed = parseSpreadsheetBuffer(buf, 'Acme_India_FY24.xlsx');
  assert.ok(parsed, 'Should parse valid spreadsheet');
  assert.equal(parsed.inputs.rev[4], 1600);
  assert.equal(parsed.inputs.mat[4], 700);
  assert.equal(parsed.inputs.debt[4], 220);
  assert.equal(parsed.sourcePages.rev, 'p.45');
  assert.equal(parsed.isIllustrativeDemo, false);
});
