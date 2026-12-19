import test from 'node:test';
import assert from 'node:assert/strict';
import { getValue } from '../finance/engine.ts';
import {
  applyTimelineToDates,
  buildPayloadFromYahooTimeseries,
  buildTimeseriesFromSecFacts,
  buildWebCompanyProfile,
  extractUrlCitations,
  isSafeHttpUrl,
  normalizeYearLabels,
  parseJsonFromModelText,
  parseScreenerHtmlToTimeseries,
  type WebCompanyPayload,
} from './marketSearch.ts';

test('URL safety check rejects javascript:, data:, and private-network URLs while allowing HTTPS filings', () => {
  assert.equal(isSafeHttpUrl('https://www.sec.gov/ixviewer/ix.html'), true);
  assert.equal(isSafeHttpUrl('https://www.bseindia.com/stock-share-price'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>'), false);
  assert.equal(isSafeHttpUrl('http://127.0.0.1:3000/secret'), false);
  assert.equal(isSafeHttpUrl('http://169.254.169.254/latest/meta-data'), false);
});

test('parseJsonFromModelText parses fenced markdown JSON and raw JSON blocks', () => {
  const fenced = 'Here is the data:\n```json\n{"candidates":[{"ticker":"AAPL","market":"US"}]}\n```';
  const parsed = parseJsonFromModelText<{ candidates: Array<{ ticker: string }> }>(fenced);
  assert.equal(parsed?.candidates[0]?.ticker, 'AAPL');
});

test('extractUrlCitations deduplicates and filters unsafe citations from interaction steps', () => {
  const mockInteraction = {
    steps: [
      {
        type: 'model_output',
        content: [
          {
            type: 'text',
            annotations: [
              { type: 'url_citation', url: 'https://www.sec.gov/10k', title: 'SEC 10-K' },
              { type: 'url_citation', url: 'https://www.sec.gov/10k', title: 'Duplicate' },
              { type: 'url_citation', url: 'javascript:evil()', title: 'Blocked' },
            ],
          },
        ],
      },
    ],
  };
  const citations = extractUrlCitations(mockInteraction);
  assert.equal(citations.length, 1);
  assert.equal(citations[0]?.url, 'https://www.sec.gov/10k');
});

test('buildWebCompanyProfile maps US GAAP USD million company cleanly without mixing demo data', () => {
  const payload: WebCompanyPayload = {
    name: 'Apple Inc.',
    ticker: 'aapl',
    exchange: 'NASDAQ',
    market: 'US',
    sector: 'Technology',
    accountingStandard: 'US GAAP',
    fiscalYearEnd: 'September',
    currentPrice: 225,
    sharesOutstanding: 15200,
    years: ['2021', '2022', '2023', '2024', '2025'],
    values: {
      rev: [365817, 394328, 383285, 391035, 405000],
      mat: [212981, 223546, 214137, 210352, 215000],
      emp: [0, 0, 0, 0, 0],
      oox: [33888, 40200, 43300, 46000, 48000],
      da: [11284, 11104, 11519, 11445, 11800],
      int: [2645, 2931, 3933, 3800, 3500],
      tax: [14527, 19300, 16741, 29749, 24000],
      ppe: [39440, 42117, 43715, 45680, 47000],
      inv: [6580, 4946, 6331, 7286, 7500],
      rec: [26278, 28184, 29508, 33410, 35000],
      cash: [34940, 23646, 29965, 29943, 32000],
      oth: [243764, 253862, 243064, 248661, 250000],
      pay: [54763, 64115, 62611, 68960, 70000],
      debt: [124719, 120069, 111088, 106629, 102000],
      othl: [108430, 117899, 116738, 132441, 135000],
      equity: [63090, 50672, 62146, 56950, 64500],
      cfo: [104038, 122151, 110543, 118254, 122000],
      capex: [-11085, -10708, -10959, -9447, -10000],
    },
  };

  const company = buildWebCompanyProfile(payload, [{ title: 'SEC 10-K', url: 'https://www.sec.gov/10k' }]);
  assert.equal(company.ticker, 'AAPL');
  assert.equal(company.currency, 'USD');
  assert.equal(company.unitLabel, 'million');
  assert.equal(company.accountingStandard, 'US GAAP');
  assert.deepEqual(company.years, ['FY21', 'FY22', 'FY23', 'FY24', 'FY25']);
  assert.equal(company.inputs.capex[4], 10000); // positive capex normalized
  assert.equal(getValue(company.inputs, 'chk', 4), 0);
  assert.equal(company.filings[0]?.validationStatus, 'verified');
});

test('buildWebCompanyProfile rejects empty revenue payloads rather than fabricating numbers', () => {
  assert.throws(() =>
    buildWebCompanyProfile(
      {
        name: 'Unknown Corp',
        ticker: 'UNK',
        market: 'US',
        values: { rev: [0, 0, 0, 0, 0] },
      },
      [],
    ),
  );
});

test('buildPayloadFromYahooTimeseries scales Indian NSE INR figures cleanly into crore', () => {
  const payload = buildPayloadFromYahooTimeseries(
    'TCS.NS',
    'IN',
    {
      annualOperatingRevenue: [
        { asOfDate: '2024-03-31', currencyCode: 'INR', reportedValue: { raw: 240893e7 } },
        { asOfDate: '2025-03-31', currencyCode: 'INR', reportedValue: { raw: 255324e7 } },
      ],
      annualCostOfRevenue: [
        { asOfDate: '2024-03-31', reportedValue: { raw: 132871e7 } },
        { asOfDate: '2025-03-31', reportedValue: { raw: 145683e7 } },
      ],
      annualOperatingExpense: [
        { asOfDate: '2024-03-31', reportedValue: { raw: 48597e7 } },
        { asOfDate: '2025-03-31', reportedValue: { raw: 47348e7 } },
      ],
      annualReconciledDepreciation: [
        { asOfDate: '2024-03-31', reportedValue: { raw: 4985e7 } },
        { asOfDate: '2025-03-31', reportedValue: { raw: 5242e7 } },
      ],
      annualTotalAssets: [
        { asOfDate: '2024-03-31', reportedValue: { raw: 146449e7 } },
        { asOfDate: '2025-03-31', reportedValue: { raw: 159629e7 } },
      ],
      annualTotalLiabilitiesNetMinorityInterest: [
        { asOfDate: '2024-03-31', reportedValue: { raw: 55129e7 } },
        { asOfDate: '2025-03-31', reportedValue: { raw: 63858e7 } },
      ],
      annualStockholdersEquity: [
        { asOfDate: '2024-03-31', reportedValue: { raw: 91320e7 } },
        { asOfDate: '2025-03-31', reportedValue: { raw: 95771e7 } },
      ],
      annualOrdinarySharesNumber: [
        { asOfDate: '2025-03-31', reportedValue: { raw: 3618087518 } },
      ],
    },
    { price: 2540, currency: 'INR', exchangeName: 'NSE', longName: 'Tata Consultancy Services Limited' },
  );

  const profile = buildWebCompanyProfile(payload, []);
  assert.equal(profile.ticker, 'TCS');
  assert.equal(profile.currency, 'INR');
  assert.equal(profile.unitLabel, 'crore');
  assert.deepEqual(profile.years, ['FY24', 'FY25']);
  assert.equal(profile.inputs.rev[1], 255324);
  assert.equal(Math.round(profile.assumptions.sh), 362);
  assert.equal(getValue(profile.inputs, 'chk', 1), 0);
});

test('buildPayloadFromYahooTimeseries aligns INFY.NS USD statements with INR share price using live USD/INR rate', () => {
  const payload = buildPayloadFromYahooTimeseries(
    'INFY.NS',
    'IN',
    {
      annualOperatingRevenue: [
        { asOfDate: '2024-03-31', currencyCode: 'USD', reportedValue: { raw: 18562e6 } },
        { asOfDate: '2025-03-31', currencyCode: 'USD', reportedValue: { raw: 20158e6 } },
      ],
      annualCostOfRevenue: [
        { asOfDate: '2024-03-31', reportedValue: { raw: 12976e6 } },
        { asOfDate: '2025-03-31', reportedValue: { raw: 14122e6 } },
      ],
      annualOperatingExpense: [
        { asOfDate: '2024-03-31', reportedValue: { raw: 1750e6 } },
        { asOfDate: '2025-03-31', reportedValue: { raw: 1920e6 } },
      ],
      annualTaxProvision: [
        { asOfDate: '2024-03-31', reportedValue: { raw: 1100e6 } },
        { asOfDate: '2025-03-31', reportedValue: { raw: 1120e6 } },
      ],
      annualTotalAssets: [
        { asOfDate: '2024-03-31', reportedValue: { raw: 16500e6 } },
        { asOfDate: '2025-03-31', reportedValue: { raw: 17500e6 } },
      ],
      annualTotalLiabilitiesNetMinorityInterest: [
        { asOfDate: '2024-03-31', reportedValue: { raw: 5500e6 } },
        { asOfDate: '2025-03-31', reportedValue: { raw: 6000e6 } },
      ],
      annualStockholdersEquity: [
        { asOfDate: '2024-03-31', reportedValue: { raw: 11000e6 } },
        { asOfDate: '2025-03-31', reportedValue: { raw: 11500e6 } },
      ],
      annualOrdinarySharesNumber: [{ asOfDate: '2025-03-31', reportedValue: { raw: 4046940000 } }],
    },
    { price: 1100, currency: 'INR', exchangeName: 'NSE', longName: 'Infosys Limited' },
    'Infosys Limited',
    'NSE',
    90.0,
  );

  const profile = buildWebCompanyProfile(payload, []);
  assert.equal(profile.currency, 'INR');
  assert.equal(profile.unitLabel, 'crore');
  // 20,158 USD M * (90 / 10) = 181,422 INR crore
  assert.equal(Math.round(profile.inputs.rev[1]), 181422);
  // 4,046.94M shares -> 404.69 crore shares
  assert.equal(Math.round(profile.assumptions.sh), 405);
  // Market cap ~ 445,163 cr vs PAT ~ 26,964 cr -> P/E ~ 16.5x
  const pat = getValue(profile.inputs, 'pat', 1);
  const pe = (profile.assumptions.px * profile.assumptions.sh) / pat;
  assert.ok(pe > 10 && pe < 25, `expected realistic P/E in 10-25x, got ${pe}`);
});

test('normalizeYearLabels and applyTimelineToDates support 10Y and custom year ranges beyond 5 years', () => {
  const tenYears = Array.from({ length: 10 }, (_, i) => `${2017 + i}-03-31`);
  const labels = normalizeYearLabels(tenYears);
  assert.equal(labels.length, 10);
  assert.equal(labels[0], 'FY17');
  assert.equal(labels[9], 'FY26');

  const eight = applyTimelineToDates(tenYears, { preset: 'custom', startYear: 2018, endYear: 2025 });
  assert.equal(eight.length, 8);
  assert.equal(eight[0], '2018-03-31');
  assert.equal(eight[7], '2025-03-31');

  const seven = applyTimelineToDates(tenYears, { preset: '7Y' });
  assert.equal(seven.length, 7);
});

test('parseScreenerHtmlToTimeseries extracts multi-year Indian financials and balances balance sheet cleanly', () => {
  const html = `
    <section id="profit-loss" class="card card-large">
      <table>
        <thead><tr><th></th><th>Mar 2018</th><th>Mar 2019</th><th>Mar 2020</th><th>TTM</th></tr></thead>
        <tbody>
          <tr><td>Sales +</td><td>10,000</td><td>11,500</td><td>13,000</td><td>13,200</td></tr>
          <tr><td>Expenses +</td><td>7,500</td><td>8,500</td><td>9,500</td><td>9,600</td></tr>
          <tr><td>Operating Profit</td><td>2,500</td><td>3,000</td><td>3,500</td><td>3,600</td></tr>
          <tr><td>Interest</td><td>100</td><td>90</td><td>80</td><td>80</td></tr>
          <tr><td>Depreciation</td><td>400</td><td>450</td><td>500</td><td>510</td></tr>
          <tr><td>Profit before tax</td><td>2,000</td><td>2,460</td><td>2,920</td><td>3,010</td></tr>
          <tr><td>Tax %</td><td>25%</td><td>25%</td><td>24%</td><td>24%</td></tr>
          <tr><td>Net Profit +</td><td>1,500</td><td>1,845</td><td>2,219</td><td>2,288</td></tr>
        </tbody>
      </table>
    </section>
    <section id="balance-sheet" class="card card-large">
      <table>
        <thead><tr><th></th><th>Mar 2018</th><th>Mar 2019</th><th>Mar 2020</th><th>Sep 2020</th></tr></thead>
        <tbody>
          <tr><td>Equity Capital</td><td>200</td><td>200</td><td>200</td><td>200</td></tr>
          <tr><td>Reserves</td><td>4,800</td><td>5,800</td><td>7,000</td><td>7,200</td></tr>
          <tr><td>Borrowings +</td><td>1,000</td><td>900</td><td>800</td><td>800</td></tr>
          <tr><td>Other Liabilities +</td><td>2,000</td><td>2,100</td><td>2,000</td><td>2,100</td></tr>
          <tr><td>Total Liabilities</td><td>8,000</td><td>9,000</td><td>10,000</td><td>10,300</td></tr>
          <tr><td>Fixed Assets +</td><td>3,000</td><td>3,300</td><td>3,600</td><td>3,700</td></tr>
          <tr><td>CWIP</td><td>200</td><td>200</td><td>400</td><td>300</td></tr>
          <tr><td>Investments</td><td>1,800</td><td>2,000</td><td>2,200</td><td>2,300</td></tr>
          <tr><td>Other Assets +</td><td>3,000</td><td>3,500</td><td>3,800</td><td>4,000</td></tr>
          <tr><td>Total Assets</td><td>8,000</td><td>9,000</td><td>10,000</td><td>10,300</td></tr>
        </tbody>
      </table>
    </section>
    <section id="cash-flow" class="card card-large">
      <table>
        <thead><tr><th></th><th>Mar 2018</th><th>Mar 2019</th><th>Mar 2020</th></tr></thead>
        <tbody>
          <tr><td>Cash from Operating Activity +</td><td>1,900</td><td>2,200</td><td>2,600</td></tr>
          <tr><td>Free Cash Flow</td><td>1,500</td><td>1,700</td><td>2,000</td></tr>
        </tbody>
      </table>
    </section>
  `;
  const series = parseScreenerHtmlToTimeseries(html);
  assert.ok(series);
  assert.equal(series.annualOperatingRevenue?.length, 3);
  const payload = buildPayloadFromYahooTimeseries('TEST.NS', 'IN', series, { price: 500, currency: 'INR' }, 'Test India Ltd', 'NSE', 86, { preset: '10Y' }, 'Technology');
  const profile = buildWebCompanyProfile(payload, []);
  assert.deepEqual(profile.years, ['FY18', 'FY19', 'FY20']);
  assert.equal(profile.inputs.rev[2], 13000);
  assert.equal(profile.inputs.capex[2], 600);
  assert.equal(getValue(profile.inputs, 'chk', 2), 0);
});

test('buildTimeseriesFromSecFacts extracts multi-year 10-K series across ASC 605/606 tags and instant BS dates', () => {
  const mockFacts = {
    facts: {
      'us-gaap': {
        SalesRevenueNet: {
          units: {
            USD: [
              { start: '2016-10-01', end: '2017-09-30', val: 229234e6, form: '10-K', filed: '2017-11-03' },
            ],
          },
        },
        RevenueFromContractWithCustomerExcludingAssessedTax: {
          units: {
            USD: [
              { start: '2017-10-01', end: '2018-09-29', val: 265595e6, form: '10-K', filed: '2018-11-05' },
              { start: '2018-10-01', end: '2019-09-28', val: 260174e6, form: '10-K', filed: '2019-10-31' },
            ],
          },
        },
        Assets: {
          units: {
            USD: [
              { end: '2017-09-30', val: 375319e6, form: '10-K', filed: '2017-11-03' },
              { end: '2018-09-29', val: 365725e6, form: '10-K', filed: '2018-11-05' },
              { end: '2019-09-28', val: 338516e6, form: '10-K', filed: '2019-10-31' },
            ],
          },
        },
        StockholdersEquity: {
          units: {
            USD: [
              { end: '2017-09-30', val: 134047e6, form: '10-K', filed: '2017-11-03' },
              { end: '2018-09-29', val: 107147e6, form: '10-K', filed: '2018-11-05' },
              { end: '2019-09-28', val: 90488e6, form: '10-K', filed: '2019-10-31' },
            ],
          },
        },
      },
    },
  };
  const series = buildTimeseriesFromSecFacts(mockFacts);
  assert.ok(series);
  assert.equal(series.annualOperatingRevenue?.length, 3);
  assert.equal(series.annualTotalAssets?.[0]?.reportedValue?.raw, 375319e6);
  assert.equal(series.annualStockholdersEquity?.[2]?.reportedValue?.raw, 90488e6);
});


