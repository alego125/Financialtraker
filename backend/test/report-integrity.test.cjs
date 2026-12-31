const test = require('node:test');
const assert = require('node:assert/strict');
const { loadController, response, next } = require('./helpers.cjs');
const { dateBound, resolveDateRange, buildTransactionWhere } = require('../src/utils/reportFilters');

test('report dates use the Buenos Aires business day at a UTC month boundary', async () => {
  const { reportingDay, reportPeriod } = await import('../../frontend/src/utils/reporting.js');
  const now = new Date('2024-03-01T02:59:59Z');
  assert.equal(reportingDay(now), '2024-02-29');
  assert.equal(resolveDateRange({}, { now }).to.toISOString(), '2024-02-29T23:59:59.999Z');
  assert.deepEqual(reportPeriod(1, '2024-03-02'), ['2024-02-01', '2024-02-29']);
  assert.deepEqual(reportPeriod(2, '2024-01-02'), ['2023-11-01', '2024-01-02']);
  for (const value of ['2026-02-29T01:00:00Z', '2024-02-31', ['2024-10-01'], '2026-10-01T24:00:00Z']) {
    assert.throws(() => dateBound(value), { status: 400 });
  }
});

test('budget deletion uses the persisted month and category, and conversions round per category', async () => {
  const { withoutBudget, budgetSpent } = await import('../../frontend/src/utils/reporting.js');
  const rows = [{month:'2026-04',categoryId:'a'}, {month:'2026-04',categoryId:'b'}, {month:'2026-05',categoryId:'a'}];
  assert.deepEqual(withoutBudget(rows, '2026-04', 'a'), rows.slice(1));
  assert.equal(budgetSpent(0.1, 0.2, '1'), 0.3);
  assert.equal(budgetSpent(0, 1, '1.0050'), 1.01);
  assert.equal(budgetSpent(25, 1, null), null);
  assert.equal(budgetSpent(25, 0, null), 25);
});

test('comments are searched literally in Prisma and report filters', () => {
  const where = buildTransactionWhere('u', { comment: '10%_off' });
  assert.equal(where.comment.contains, '10\\%\\_off');
});

test('partner analysis rejects non-scalar partner IDs before any database query', async () => {
  const { getAnalysis } = loadController('analysis', {});
  for (const partnerId of [[], {}, null, '  ']) {
    const res = response();
    await getAnalysis({userId: 'u', query: {source:'both', partnerId}}, res, next);
    assert.equal(res.statusCode, 400);
  }
});

test('combined analysis recomputes percentages, cash flow, and savings for each currency', async () => {
  const empty = async () => [];
  const db = {
    partnership: {findFirst: async () => ({})},
    sharedAccount: {findMany: empty}, account: {findMany: empty}, category: {findMany: empty},
    currencyExchange: {findMany: empty}, transfer: {findMany: empty}, $queryRaw: empty,
    transaction: {
      findMany: empty,
      groupBy: async ({by, where}) => {
        const amount = where.userId === 'a' ? 10 : 30;
        const expense = {type:'EXPENSE', categoryId:where.userId, currency:'USD', _sum:{amount}};
        if (by.includes('categoryId')) return [expense];
        return [expense, {type:'INCOME', currency:'USD', _sum:{amount:30}},
          {type:'INCOME', currency:'USD', isReimbursement:true, _sum:{amount:2}}];
      },
    },
  };
  const { getAnalysis } = loadController('analysis', db);
  const res = response();
  await getAnalysis({userId:'a', query:{source:'both', partnerId:'b', dateFrom:'2022-12-27', dateTo:'2023-01-02'}}, res, next);
  const { combined } = res.body;
  assert.equal(combined.categoryBreakdown.length, 0);
  assert.equal(combined.categoryBreakdownUSD[0].percentage, 75);
  assert.equal(combined.categoryBreakdownUSD[1].percentage, 25);
  assert.equal(combined.kpis.net, 0);
  assert.equal(combined.kpis.netUSD, 20);
  assert.equal(combined.kpis.cashFlowUSD, 24);
  assert.deepEqual(Array.from(combined.monthlySeries, row => row.month), ['2022-12','2023-01']);
});
