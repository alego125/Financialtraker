const test = require('node:test');
const assert = require('node:assert/strict');
const { computeKpis } = require('../src/utils/financeReport');
const { portfolioSummary } = require('../src/utils/investmentBoard');
const { getDashboard } = require('./helpers.cjs').loadController('dashboard', {
  transaction: { findMany: async () => [{ type: 'EXPENSE', amount: '900', currency: 'ARS', date: '2026-01-01' }] },
});
const { response, next } = require('./helpers.cjs');

test('monthly averages use calendar months and are stable under currency filters', () => {
  const usd = { type: 'INCOME', amount: 100, currency: 'USD', date: '2026-01-12' };
  const ars = { type: 'EXPENSE', amount: 1200, currency: 'ARS', date: '2026-02-22' };
  const range = { gte: new Date('2026-01-01'), lte: new Date('2026-02-28') };
  for (const rows of [[usd], [ars, usd]]) {
    assert.equal(computeKpis(rows, range).kpis.avgMonthlyIncomeUSD, 50);
    assert.equal(computeKpis(rows).kpis.avgMonthlyIncomeUSD, 100);
  }
  assert.equal(computeKpis([ars], { ...range, lte: new Date('2026-12-31') }).kpis.avgMonthlyExpense, 100);
  assert.equal(computeKpis([ars, usd], { gte: new Date('2025-12-02') }).kpis.avgMonthlyExpense, 400);
});

test('the dashboard export returns the rows used to compute the summary', async () => {
  const res = response();
  await getDashboard({ userId: 'u', query: { year: '2026', export: 'true' } }, res, next);
  assert.equal(res.body.kpis.totalExpense, Number(res.body.transactions[0].amount));
  assert.equal(res.body.kpis.avgMonthlyExpense, 75);
});

test('open cost only offsets cash in its own investment account and currency', () => {
  const accounts = ['a','b'].map(id => ({ id, accountType: 'INVESTMENT' }));
  const balances = new Map(accounts.map(({id}) => [id, { currentBalance: 100, currentBalanceUSD: 10 }]));
  const rows = [['a',30], ['a',10], ['b',150], [null,50]].map(([accountId, invested]) => ({
    accountId, invested, currency: 'ARS', currentValue: invested + 1, realizedGain: 0, unrealizedGain: 1,
  }));
  assert.equal(portfolioSummary(rows, accounts, balances, 'ARS').investmentCash, 60);
  assert.equal(portfolioSummary(rows, accounts, balances, 'ARS').value, 244);
  assert.equal(portfolioSummary(rows, accounts, balances, 'USD').investmentCash, 20);
});

test('regular accounts linked to a holding do not duplicate the invested principal', () => {
  const balances = new Map([['a', { currentBalance: 100, currentBalanceUSD: 0 }]]);
  const accounts = [{ id: 'a', accountType: 'REGULAR' }];
  const rows = [{ accountId: 'a', currency: 'ARS', invested: 60, currentValue: 75, realizedGain: 0, unrealizedGain: 15 }];
  const result = portfolioSummary(rows, accounts, balances, 'ARS');
  assert.equal(result.investmentCash, 0);
  assert.equal(100 - result.committedCash + result.value, 115);
  assert.equal(portfolioSummary(rows, accounts, balances, 'USD').committedCash, 0);
});
