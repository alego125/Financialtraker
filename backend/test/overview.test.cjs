const test = require('node:test');
const assert = require('node:assert/strict');
const overview = import('../../frontend/src/utils/overview.js');

test('monthly comparison keeps filters and includes leap day', async () => {
  const { historyQuery } = await overview;
  const filters = { sharedAccountId:'x', categoryId:'y', currency:'USD', type:'EXPENSE', comment:'test', amountMin: '0.01' };
  assert.deepEqual(historyQuery({ ...filters, month:'2024-02', amountMax:'', year:undefined }), { ...filters, dateFrom:'2023-09-01', dateTo:'2024-02-29' });
  assert.equal(historyQuery({year:'2026'}), null);
});

test('a three-month chart starts at zero before the visible period, with empty months and cents', async () => {
  const { chartRows } = await overview;
  const monthly = [{month:'2025-10', balanceUSD: 90}, {month:'2025-12', balanceUSD:0.1, balance: 12},
    {month:'2026-02', balanceUSD:0.2, balance: -20}];
  const rows = chartRows(monthly, {month:'2026-02'}, 3, 'USD');
  assert.deepEqual(rows.map(row => row.net), [.1, .1, .3]);
  assert.equal(chartRows(monthly, {month:'2026-02'}, 6, 'ARS').at(-1).net, -8);
});

test('explicit and open date ranges use only server results from the selected days', async () => {
  const { chartRows } = await overview;
  const monthly = [{month:'2026-04',balance: 12.99}];
  assert.equal(chartRows(monthly, {year:'2026'}, 3, 'ARS').length, 12);
  assert.equal(chartRows(monthly, {dateFrom:'2026-04-12',dateTo:'2026-05-12'}, 6, 'ARS').length, 2);
  assert.equal(chartRows(monthly, {dateTo:'2026-04-25'}, 6, 'ARS')[0].net, 12.99);
  assert.deepEqual(chartRows([], {dateFrom:'2026-04-15'}, 6, 'ARS'), []);
});

test('registered card debt replaces personal credit once, including when zero', async () => {
  const { cardLiabilities } = await overview;
  assert.equal(cardLiabilities({registeredCardDebt: 50, creditDebt: 20, otherDebt: 8}), 50);
  assert.equal(cardLiabilities({registeredCardDebt: 0, creditDebt: 20}), 0);
  assert.equal(cardLiabilities({creditDebt: 20}), 20);
});

test('local simulation isolates currencies and counts reimbursements in cash only', async () => {
  const { simulate, samples, sampleMonths, categories } = await import('../../frontend/src/utils/demo.js');
  const months = sampleMonths(new Date(2027,0,1));
  const month = months.at(-1);
  const today = month + '-31';
  const data = samples(months, today);
  const before = simulate(data, months, month, 'USD', today);
  const next = [...data, { type:'INCOME', currency:'USD', date:month + '-04', amount:50, isReimbursement:true, category:categories[1] }];
  const after = simulate(next, months, month, 'USD', today);
  assert.equal(after.balances.cash, before.balances.cash + 50);
  assert.equal(after.kpis.totalIncomeUSD, before.kpis.totalIncomeUSD);
  assert.deepEqual(simulate(data, months, month, 'ARS', today), simulate(next, months, month, 'ARS', today));
});

test('demo excludes future movements, charges cards separately and prevents overdrafts', async () => {
  const { simulate, samples, sampleMonths, categories, validateDemo } = await import('../../frontend/src/utils/demo.js');
  const months = sampleMonths(new Date(2026, 11, 1));
  const today = '2026-12-01';
  const data = samples(months, today);
  const position = rows => simulate(rows, months, '2026-12', 'ARS', today);
  const payment = { amount: 1000, type: 'EXPENSE', category: categories[2], accountId: 'card', currency: 'ARS', date: today };
  assert.equal(position(data).balances.cash, 3310000);
  assert.deepEqual(position([...data, { ...payment, date: '2026-12-02' }]), position(data));
  const purchase = position([...data, payment]);
  assert.equal(purchase.balances.creditDebt, 126000);
  assert.equal(purchase.kpis.totalExpense, 1000);
  assert.equal(purchase.balances.cash, 3310000);
  assert.throws(() => validateDemo([...data, { ...payment, accountId: 'bank', amount: 3310000.01 }], today), /insuficiente/);
});
