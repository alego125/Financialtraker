const { test } = require('node:test');
const assert = require('node:assert/strict');
const { localDay, liquiditySeries, positionBreakdown } = require('../src/utils/liquidity');

test('projection starts at today’s closing balance and keeps future amounts out of history', () => {
  const today = localDay(new Date('2026-11-27T01:30:00Z'));
  const row = (id, day, currency, amount) => ({ id, currency, amount, date: new Date(day), description: id });
  const result = liquiditySeries(today, { ARS: '1000.25', USD: '10' }, [
    row('today', '2026-11-26T12:00:00Z', 'ARS', '-0.25'),
    row('salary', '2026-11-27T12:00:00Z', 'ARS', '100'),
    row('rent', '2026-12-10T23:59:59Z', 'ARS', '-200'),
    row('outside', '2026-12-11T00:00:00Z', 'ARS', '-500'),
    row('dollars', '2026-12-01T12:00:00Z', 'USD', '3.40'),
  ]);
  assert.equal(result.today, '2026-11-26');
  assert.deepEqual(result.series.ARS[14], { day: '2026-11-26', actual: 1000, projected: 1000 });
  assert.deepEqual(result.series.ARS.at(-1), { day: '2026-12-10', actual: null, projected: 900 });
  assert.deepEqual(result.upcoming.ARS.map(item => item.id), ['salary', 'rent']);
  assert.equal(result.series.USD.at(-1).projected, 13.4);
});

test('credit debt sums only negative card balances, independently by currency', () => {
  const accounts = [
    { id: 'card-a', accountType: 'CREDIT' },
    { id: 'card-b', accountType: 'CREDIT' },
    { id: 'card-positive', accountType: 'CREDIT' },
    { id: 'account-negative', accountType: 'REGULAR' },
    { id: 'account-positive', accountType: 'REGULAR' },
  ];
  const balances = new Map([
    ['card-a', { currentBalance: -125.1, currentBalanceUSD: -14.25 }],
    ['card-b', { currentBalance: -74.9, currentBalanceUSD: 5 }],
    ['card-positive', { currentBalance: 500, currentBalanceUSD: 0 }],
    ['account-negative', { currentBalance: -40, currentBalanceUSD: -2 }],
    ['account-positive', { currentBalance: 1000, currentBalanceUSD: 20 }],
  ]);

  assert.deepEqual(positionBreakdown(accounts, balances), {
    ARS: { cash: 1000, debt: 240, creditDebt: 200, otherDebt: 40 },
    USD: { cash: 20, debt: 16.25, creditDebt: 14.25, otherDebt: 2 },
  });
  assert.deepEqual(positionBreakdown([], new Map()).ARS, {
    cash: 0, debt: 0, creditDebt: 0, otherDebt: 0,
  });
});

test('liquidity includes member accounts and partner movements while the net balance also includes brokerage cash', async (t) => {
  process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test';
  const prisma = require('../src/utils/prisma');
  const accountBalances = require('../src/utils/accountBalances');
  const day = localDay();
  const date = new Date(day.getTime() + 12 * 60 * 60 * 1000);
  const tomorrow = new Date(date.getTime() + 86_400_000);
  const personal = [
    { id: 'bank', accountType: 'REGULAR' },
    { id: 'broker', accountType: 'INVESTMENT' },
  ];
  const shared = [
    { id: 'joint', accountType: 'REGULAR' },
    { id: 'card', accountType: 'CREDIT' },
  ];
  const balances = { bank: 100, broker: 30, joint: 70, card: -12 };
  t.mock.method(accountBalances, 'getAccountBalances', async (db, ids, isShared, { at } = {}) => {
    const allowed = isShared ? shared : personal;
    assert(ids.every(id => allowed.some(account => account.id === id)));
    return new Map(ids.map(id => [id, {
      currentBalance: 0,
      currentBalanceUSD: id === 'joint' && at && at < date ? 20 : balances[id],
    }]));
  });
  const database = {
    account: { findMany: async ({ where }) => {
      assert.deepEqual(where, { userId: 'me' });
      return personal;
    } },
    sharedAccount: { findMany: async ({ where }) => {
      assert.deepEqual(where, { OR: [{ userAId: 'me' }, { userBId: 'me' }] });
      return shared;
    } },
    transaction: { findMany: async ({ where }) => {
      if (!where.sharedAccountId) return [];
      assert.deepEqual(where.sharedAccountId.in, ['joint']);
      assert.equal(where.userId, undefined);
      return [
        { id: 'partner-income', date, type: 'INCOME', currency: 'USD', amount: 40, comment: 'Ingreso compartido' },
        { id: 'scheduled', date: tomorrow, type: 'EXPENSE', currency: 'USD', amount: 5, comment: 'Gasto futuro' },
      ];
    } },
    currencyExchange: { findMany: async () => [] },
    sharedAccountExchange: { findMany: async ({ where }) => {
      assert.deepEqual(where.sharedAccountId.in, ['joint']);
      return [{ id: 'joint-exchange', date, arsAmount: 0, usdAmount: 10 }];
    } },
  };
  t.mock.method(prisma, '$transaction', async run => run(database));
  const { getLiquidity } = require('../src/controllers/liquidity.controller');
  let result;
  await getLiquidity({ userId: 'me' }, { json: data => { result = data; } }, error => { throw error; });
  assert.equal(result.accountCount, 2);
  assert.deepEqual(result.accountTotals, { ars: 0, usd: 188 });
  assert.equal(result.breakdown.USD.cash, 170);
  assert.equal(result.breakdown.USD.registeredCardDebt, 12);
  assert.equal(result.series.USD[14].actual, 170);
  assert.equal(result.series.USD[15].projected, 165);
});
