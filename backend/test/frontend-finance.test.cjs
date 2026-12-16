const test = require('node:test');
const assert = require('node:assert/strict');
test('investment quantities retain six display decimals', async () => {
  const { formatQuantity } = await import('../../frontend/src/utils/format.js');
  assert.equal(formatQuantity(0.004), '0,004'); assert.equal(formatQuantity(0.000001), '0,000001');
});
test('portfolio currency selection excludes the other monetary unit', async () => {
  const { portfolioInCurrency } = await import('../../frontend/src/utils/portfolio.js');
  const rows = [{ currency: 'ARS', currentValue: 1000 }, { currency: 'USD', currentValue: 100 }];
  assert.equal(portfolioInCurrency(rows, 'ARS').reduce((s, p) => s + p.currentValue, 0), 1000);
  assert.equal(portfolioInCurrency(rows, 'USD').reduce((s, p) => s + p.currentValue, 0), 100);
});
test('report loads the current board and propagates failed investment requests', async () => {
  const { loadReportData } = await import('../../frontend/src/utils/portfolio.js');
  const api = { get: async url => {
    if (url === '/analysis') return { data: { mine: {} } };
    assert.equal(url, '/investments/board');
    return { data: [{ assetName: 'Fraction', currency: 'USD', invested: 4, currentValue: 5, unrealizedGain: 1, unrealizedGainPct: 25 }] };
  } };
  const report = await loadReportData(api, '2026-10-01', '2026-10-18');
  assert.equal(report.investments[0].name, 'Fraction'); assert.equal(report.investments[0].gain, 1);
  await assert.rejects(loadReportData({ get: async url => { if (url === '/analysis') return { data: {} }; throw new Error('investments unavailable'); } }, '', ''), /investments unavailable/);
});
test('report dates preserve the selected calendar date and prices can show four decimals', async () => {
  const { formatReportDate } = await import('../../frontend/src/utils/portfolio.js');
  const { formatCurrency } = await import('../../frontend/src/utils/format.js');
  assert.equal(formatReportDate('2026-10-01'), '01/10/26');
  assert.match(formatCurrency(0.0001, 'USD', 4), /0,0001/);
});

test('account totals include USD balances from brokerage and shared accounts to the cent', async () => {
  const { sumAccountBalances } = await import('../../frontend/src/utils/accountTotals.js');
  const bank = { accountType: 'REGULAR', currentBalance: 200, currentBalanceUSD: '400.10' };
  const broker = { accountType: 'INVESTMENT', currentBalance: 0, currentBalanceUSD: '125.25' };
  const shared = { currentBalance: 50, currentBalanceUSD: '24.75' };
  const card = { accountType: 'CREDIT', currentBalanceUSD: -0.11 };
  assert.deepEqual(sumAccountBalances([bank, broker, shared, card]), { ars: 250, usd: 549.99 });
  assert.deepEqual(sumAccountBalances([broker]), { ars: 0, usd: 125.25 });
});

test('calculator keeps single-user selections scoped and never widens missing categories', async () => {
  const { calculatorCategories, calculatorTransactions } = await import('../../frontend/src/utils/calculatorCategories.js');
  const mine = [{ id: 'a', name: 'Comida', type: 'EXPENSE' }];
  const partner = [{ ...mine[0], id: 'b' }, { id: 'c', name: 'Comida', type: 'INCOME' }];
  const options = calculatorCategories('both', mine, partner);
  assert.equal(options.length, 2);
  assert.equal(calculatorCategories('mine', mine, partner).length, 1);
  assert.equal(calculatorCategories('partner', mine, partner)[0].id, 'b');
  const urls = [];
  const api = { get: async url => {
    urls.push(url);
    return { data: { pagination: { pages: 1, total: 2 }, data: [{ id: '1' }, { id: '2', transferId: 'x' }] } };
  } };
  assert.deepEqual(await calculatorTransactions(api, {}, undefined, options, ['c']), []);
  assert.equal(urls.length, 0);
  const rows = await calculatorTransactions(api, {}, undefined, options, ['a'], 'partner');
  assert.match(urls[0], /categoryIds=b/);
  assert.deepEqual(rows, [{ id: '1', _fromPartner: true }]);
});
