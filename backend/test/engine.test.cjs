const test = require('node:test'),
  assert = require('node:assert/strict');
const { computeKpis, combineKpis } = require('../src/utils/financeReport');
const tx = (amount, type = 'INCOME', extra = {}) => ({ amount, type, date: '2020-10-10', ...extra });
const range = { gte: new Date('2020-01-01'), lte: new Date('2020-12-31T23:59:59.999Z') };
test('net savings, capital, refunds and transfers stay distinct', () => {
  const { kpis: k, charts } = computeKpis(
    [
      tx(100),
      tx(80, 'EXPENSE'),
      tx(20, 'INCOME', { isReimbursement: true, date: '2020-12-01' }),
      tx(90, 'INCOME', { meta: { classification: 'Capital' } }),
      tx(1, 'INCOME', { transferId: 't' }),
      tx(5, 'EXPENSE', { currency: 'USD' }),
    ],
    range,
  );
  assert.equal(k.balance, 40);
  assert.equal(k.netExpense, 60);
  assert.equal(k.cashFlow, 130);
  assert.equal(k.savingsRate, 40);
  assert.equal(k.savingsRateUSD, null);
  assert.equal(k.balanceUSD, -5);
  assert.equal(k.count, 4);
  assert.equal(charts.monthly[11].cumulative, 40);
  assert.equal(charts.monthly[9].cumulative, 20);
  assert.equal(k.stats.expense.active, 40);
  assert.equal(k.stats.expense.calendar, 6.67);
  assert.equal(combineKpis(k, k).savingsRate, 40);
});
test('weighted annual rate, tiny bases, rolling and incomplete calendar', () => {
  const { kpis: k, charts } = computeKpis(
    [tx(1), tx(999, 'EXPENSE'), tx(99, 'INCOME', { date: '2020-02-01' })],
    range,
    new Date('2020-11-10'),
  );
  assert.equal(k.savingsRate, -899);
  assert.equal(charts.monthly[9].savingsRate, -99800);
  assert.equal(charts.monthly[9].smallBase, true);
  assert.equal(charts.monthly[11].future, true);
  assert.equal(k.stats.expense.moving3, 333);
  assert.equal(k.stats.expense.moving12, null);
  assert.equal(computeKpis([]).kpis.savingsRate, null);
});

const { schedule, validateMeta, warnings } = require('../src/utils/quality');
const { simulate } = require('../src/utils/projection');
const { adjust, wealth } = require('../src/utils/health');
const { reconcile, consolidate } = require('../src/utils/snapshot');
const { replay } = require('../src/utils/investmentMath');
const { exchangeAmount } = require('../src/utils/exchangeRules');
test('a new three-month window starts at zero even if earlier rows exist', () => {
  const detail = [
    tx(120, 'INCOME', { date: '2020-07-02' }),
    tx(99.95),
    tx(1.25, 'INCOME', { date: '2020-12-01' }),
  ];
  const report = computeKpis(detail, { ...range, gte: new Date('2020-10-01') });
  assert.deepEqual(
    report.charts.monthly.map((m) => m.cumulative),
    [99.95, 99.95, 101.2],
  );
  assert.equal(report.kpis.balance, 101.2);
});
test('ten months with activity, twelve calendar months, leap February', () => {
  const rows = Array.from({ length: 10 }, (_, i) =>
    tx('12.35', 'EXPENSE', { date: new Date(Date.UTC(2020, i, 1)) }),
  );
  const k = computeKpis(rows, range).kpis;
  assert.equal(k.stats.expense.active, 12.35);
  assert.equal(k.stats.expense.calendar, 10.29);
  assert.equal(k.stats.expense.median, 12.35);
  assert.equal(k.stats.expense.moving6, 8.23);
});
test('split income has one cash movement, capital is not a gain', () => {
  const meta = validateMeta(
    {
      parts: [
        { amount: 20, classification: 'Capital' },
        { amount: 10, classification: 'Salario', frequency: 'Recurrente' },
        { amount: 5, classification: 'Bono', frequency: 'Extraordinaria' },
      ],
    },
    'INCOME',
    35,
  );
  const k = computeKpis([tx(35, 'INCOME', { meta })]).kpis;
  assert.equal(k.count, 1);
  assert.equal(k.cashFlow, 35);
  assert.equal(k.totalIncome, 15);
  assert.equal(k.extraordinary, 5);
  assert.equal(k.recurring, 10);
  assert.throws(() => validateMeta(meta, 'INCOME', 34));
});
test('installment principal, rounding and month ends remain exact', () => {
  const meta = validateMeta({ plan: { due: '2024-01-31', n: 3, interest: '1.00', paid: 1 } }, 'EXPENSE', 100);
  const result = schedule({ amount: '100', meta });
  assert.deepEqual(
    result.rows.map((r) => r.date),
    ['2024-01-31', '2024-02-29', '2024-03-31'],
  );
  assert.deepEqual(
    result.rows.map((r) => r.amount),
    [33.34, 33.33, 33.33],
  );
  assert.equal(result.pending, 66);
});
test('quality identifies suspicious pairs, missing rent, type and category conflicts', () => {
  const make = (id, extra = {}) =>
    tx(12, 'EXPENSE', {
      id,
      categoryId: 'food',
      accountId: 'wallet',
      account: { accountType: 'REGULAR' },
      category: { name: 'Comida', type: 'EXPENSE' },
      comment: 'Helado Grido',
      currency: 'ARS',
      ...extra,
    });
  const input = [
    make('a'),
    make('b', { comment: 'Grido local' }),
    make('c', { amount: 5, comment: 'YouTube Premium' }),
    make('d', { amount: 5, currency: 'USD', comment: 'YouTube Premium' }),
    ...[6, 7, 8].map((i) =>
      make('rent' + i, {
        date: new Date(Date.UTC(2020, i - 1, 5)),
        categoryId: 'rent',
        category: { name: 'Alquiler', type: 'EXPENSE' },
        comment: i === 8 ? 'Supermercado' : 'Alquiler',
        paymentType: 'DEBITO',
        account: { accountType: 'CREDIT' },
      }),
    ),
  ];
  const before = JSON.stringify(input),
    reasons = warnings(input, new Date('2020-10-15')).map((a) => a.reason);
  for (const text of [
    'Posible duplicado',
    'distinta moneda',
    'categoría',
    'incompatibles',
    'ausente en 2020-09',
  ])
    assert.ok(
      reasons.some((r) => r.includes(text)),
      text,
    );
  assert.equal(JSON.stringify(input), before);
});
test('historical FX uses operation before daily rate and explicitly lists gaps', () => {
  const rows = [
    tx(25, 'INCOME', { currency: 'ARS', id: 'one', meta: { rate: 5 } }),
    tx(4, 'EXPENSE', { currency: 'USD', id: 'two' }),
    tx(30, 'INCOME', { currency: 'ARS', id: 'three', date: '2020-10-11' }),
  ];
  const report = consolidate(rows, new Map([['2020-10-10', 10]]), 'USD', range);
  assert.equal(report.kpis.balanceUSD, 1);
  assert.equal(report.missing[0].id, 'three');
  assert.equal(rows[0].amount, 25);
  assert.equal(exchangeAmount('1', '1.005'), 1.01);
  assert.equal(exchangeAmount('-1', '1.005'), -1.01);
});
test('redemption separates principal and gains. Wealth adds only unbooked appreciation', () => {
  const buy = {
    type: 'BUY',
    quantity: 2,
    unitPrice: 500,
    asset: { referencePrice: 550, currency: 'ARS' },
    date: '2020-06-01',
    accountId: 'a',
  };
  const sell = { type: 'SELL', quantity: 2, unitPrice: 550 };
  const step = replay([buy, sell]).steps[1];
  assert.equal(step.recoveredCapital, 1000);
  assert.equal(step.realizedGain, 100);
  assert.equal(step.proceeds, 1100);
  const w = wealth(
    [{ id: 'a', accountType: 'REGULAR', balance: 1200 }],
    [],
    [buy],
    require('../src/utils/quality').day(require('../src/utils/liquidity').localDay()),
    'ARS',
  );
  assert.equal(w.net, 1300);
  assert.equal(w.cash, 200);
});
test('compound inflation stops at gaps and ignores projections', () => {
  const rows = ['2020-01', '2020-02', '2020-03'].map((month) => ({
    month,
    income: 121,
    salary: 121,
    netExpense: 0,
    balance: 121,
  }));
  const data = adjust(
    rows,
    rows.map((m, i) => ({ kind: 'ipc', key: m.month, data: { value: 10, projected: i === 2 } })),
  );
  assert.equal(data[1].inflation, 21);
  assert.equal(data[1].realSavings, 100);
  assert.ok(data[2].missing);
});
test('dated projections apply compound FX, salary and bonuses before cutoff only', () => {
  const params = {
    base: '2024-12',
    due: '2025-03-01',
    target: 200,
    initial: 10,
    currency: 'USD',
    salary: 1000,
    expense: 500,
    fx: 10,
    fx12: 20,
    raise: 1,
    inflation: 1,
    events: [
      { date: '2025-02-28', kind: 'Bono', value: 50, currency: 'ARS' },
      { date: '2025-03-02', kind: 'Venta', value: 100, currency: 'USD' },
    ],
  };
  const r = simulate(params);
  assert.equal(r.growth, 5.94630944);
  assert.equal(r.scenarios[3].sale, 0);
  const after = simulate({ ...params, due: '2025-03-31' }).scenarios[3];
  assert.equal(after.sale, 100);
  assert.ok(after.capital > r.scenarios[3].capital + 100);
  assert.throws(() => simulate({ ...params, fx: 0 }));
});
test('reconciliation rejects duplicate IDs, wrong monthly totals and rate mismatches', () => {
  const rows = Array.from({ length: 601 }, (_, id) => tx('.01', 'INCOME', { id, currency: 'ARS' }));
  const report = { ...computeKpis(rows), transactions: rows };
  reconcile(report);
  assert.equal(report.kpis.totalIncome, 6.01);
  assert.throws(() => reconcile({ ...report, transactions: [...rows, rows[0]] }));
  report.kpis.savingsRate = 0;
  assert.throws(() => reconcile(report));
  report.kpis.savingsRate = 100;
  report.charts.monthly[0].balance = 6;
  assert.throws(() => reconcile(report));
});
test('category budgets use historical rates, leave gaps pending and allow explicit fixed rate', () => {
  const { budgetSummary } = require('../src/utils/budgets');
  const budgets = [{ categoryId: 'x', limit: '60' }];
  const rows = [1, 2, 3].map((i) =>
    tx(2, 'EXPENSE', {
      categoryId: 'x',
      currency: 'USD',
      date: new Date('2024-01-0' + i),
      meta: i === 2 ? { rate: 5 } : {},
    }),
  );
  const rates = new Map([['2024-01-01', 10]]);
  const result = budgetSummary(budgets, rows, rates);
  assert.equal(result.used, 30);
  assert.equal(result.items[0].pending, 2);
  assert.equal(result.missingRate, true);
  assert.equal(budgetSummary(budgets, rows, rates, 15).used, 90);
});
test('FX residual cents reconcile detail and monthly balances', () => {
  const rows = [1, 2, 3].map((id) =>
    tx(1, 'INCOME', { id, currency: 'ARS', meta: { rate: 3 }, date: new Date(Date.UTC(2020, id, 1)) }),
  );
  const result = consolidate(rows, new Map(), 'USD', range);
  assert.equal(result.kpis.balanceUSD, 1);
  assert.deepEqual(
    rows.map((t) => t.equivalent),
    [0.33, 0.34, 0.33],
  );
  assert.equal(result.charts.monthly[3].cumulativeUSD, 1);
});
