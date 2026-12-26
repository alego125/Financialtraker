const { decimal: D, money } = require('./decimal');
const { sum, ratio, computeKpis } = require('./financeReport');
const { replay } = require('./investmentMath');
const { localDay, shift } = require('./liquidity');
const { day, schedule } = require('./quality');
const { factor } = require('./projection');
const { accountBalanceSeries } = require('./accountHistory');
const { getAccountBalances } = require('./accountBalances');
const { buildTransactionWhere } = require('./reportFilters');

function adjust(rows, entries) {
  const rates = new Map(
    entries.filter((e) => e.kind === 'ipc' && !e.data.projected).map((e) => [e.key, e.data.value]),
  );
  let index = D(1),
    previous,
    previousSalary;
  return rows.map((row) => {
    const rate = rates.get(row.month);
    if (rate == null || !index) {
      index = null;
      return { ...row, missing: true };
    }
    index = index.mul(factor(rate));
    const salary = D(row.salary).div(index),
      income = D(row.income).div(index);
    const out = {
      ...row,
      inflation: money(index.minus(1).mul(100)),
      realIncome: money(income),
      realExpense: money(D(row.netExpense).div(index)),
      realSavings: money(D(row.balance).div(index)),
      purchasing: previous?.gt(0) ? ratio(income.minus(previous), previous) : null,
      wage:
        previousSalary?.gt(0) && salary.gt(0) ? ratio(salary.minus(previousSalary), previousSalary) : null,
    };
    previous = income;
    previousSalary = salary;
    return out;
  });
}
function wealth(accounts, manual, ops, cutoff, currency) {
  let cash = D(0),
    debt = D(0),
    assets = D(0),
    gain = D(0),
    realized = D(0),
    portfolio = D(0),
    locked = D(0);
  for (const a of accounts) {
    const amount = D(currency === 'USD' ? a.balanceUSD : a.balance);
    if (amount.lt(0)) debt = debt.minus(amount);
    else {
      assets = assets.plus(amount);
      if (a.accountType === 'REGULAR') cash = cash.plus(amount);
    }
  }
  const latest = new Map();
  for (const e of manual) {
    if (e.data.currency !== currency || e.data.date > cutoff || latest.get(e.key)?.date > e.data.date)
      continue;
    latest.set(e.key, e.data);
  }
  for (const v of latest.values()) {
    if (v.side === 'Pasivo') debt = debt.plus(v.value);
    else assets = assets.plus(v.value);
  }
  const groups = new Map();
  for (const o of ops) {
    if (o.asset.currency !== currency || day(o.date) > cutoff) continue;
    const key = o.assetId + ':' + o.accountId;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(o);
  }
  for (const group of groups.values()) {
    const state = replay(group);
    realized = realized.plus(sum(group.map((o) => o.realizedGain || 0)));
    portfolio = portfolio.plus(state.quantityDecimal.mul(group[0].asset.referencePrice));
    if (accounts.some((a) => a.id === group[0].accountId && a.accountType === 'REGULAR'))
      locked = locked.plus(state.investedDecimal);
    const unrealized = state.quantityDecimal.mul(group[0].asset.referencePrice).minus(state.investedDecimal);
    // Linked accounts already contain the cost basis. No historical quotes are inferred.
    if (!group[0].accountId) assets = assets.plus(state.investedDecimal);
    if (cutoff === day(localDay())) gain = gain.plus(unrealized);
  }
  assets = assets.plus(gain);
  const free = cash.minus(locked);
  return {
    cash: money(free.gt(0) ? free : 0),
    realized: money(realized),
    portfolio: money(portfolio),
    unfunded: free.lt(0),
    assets: money(assets),
    debt: money(debt),
    net: money(assets.minus(debt)),
    gain: money(gain),
  };
}
async function health(db, userId, q) {
  const today = localDay(),
    now = day(today);
  const where = buildTransactionWhere(userId, q, { defaultMonth: true });
  const [accounts, entries, ops, plans, rows, payments, sharedCards] = await Promise.all([
    db.account.findMany({ where: { userId } }),
    db.financeEntry.findMany({
      where: { userId, kind: { in: ['fx', 'ipc', 'asset', 'scenario'] } },
      orderBy: { createdAt: 'asc' },
    }),
    db.investmentOperation.findMany({
      where: { userId },
      include: { asset: true },
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    }),
    db.transaction.findMany({
      where: { userId, type: 'EXPENSE', transferId: null, meta: { path: ['plan', 'n'], gt: 0 } },
    }),
    db.transaction.findMany({ where, include: { account: true, sharedAccount: true, category: true } }),
    db.transfer.findMany({
      where: {
        initiatorId: userId,
        date: where.date,
        OR: [{ toAccount: { accountType: 'CREDIT' } }, { toSharedAccount: { accountType: 'CREDIT' } }],
      },
    }),
    db.sharedAccount.findMany({
      where: { accountType: 'CREDIT', OR: [{ userAId: userId }, { userBId: userId }] },
      select: { id: true },
    }),
  ]);
  const engine = computeKpis(rows, where.date),
    monthly = adjust(engine.charts.monthly, entries);
  const months = monthly.filter((m) => !m.future).map((m) => m.month);
  const history = months.length ? await accountBalanceSeries(db, accounts, months) : [];
  const current = await getAccountBalances(
    db,
    accounts.map((a) => a.id),
    false,
    { at: shift(today, 1) },
  );
  const shared = await getAccountBalances(
    db,
    sharedCards.map((a) => a.id),
    true,
    { at: shift(today, 1) },
  );
  const balances = accounts.map((a) => ({
    ...a,
    balance: current.get(a.id).currentBalance,
    balanceUSD: current.get(a.id).currentBalanceUSD,
  }));
  const manual = entries.filter((e) => e.kind === 'asset'),
    position = {};
  const fx = entries
    .filter((e) => e.kind === 'fx' && e.data.date === now && e.data.source === (q.fxSource || 'Manual'))
    .at(-1)?.data.value;
  for (const currency of ['ARS', 'USD']) {
    const s = currency === 'USD' ? 'USD' : '',
      k = engine.kpis;
    const w = wealth(balances, manual, ops, now, currency);
    const sharedDebt = sum(
      [...shared.values()].map((b) => D(b['currentBalance' + s]).neg()).filter((n) => n.gt(0)),
    );
    w.sharedDebt = money(sharedDebt);
    w.withSharedDebt = money(D(w.net).minus(sharedDebt));
    w.otherAssets = money(D(w.assets).minus(w.cash));
    w.cashShare = ratio(w.cash, w.assets) || 0;
    w.future = money(
      sum(
        plans
          .filter((t) => t.currency === currency)
          .flatMap((t) =>
            schedule(t)
              .rows.filter((r) => !r.paid && r.date >= now)
              .map((r) => r.amount),
          ),
      ),
    );
    const essential = monthly.filter((m) => m.complete);
    const avg = essential.length ? sum(essential.map((m) => m['essential' + s])).div(essential.length) : D(0);
    w.coverage = avg.gt(0) ? money(D(w.cash).div(avg)) : null;
    w.debtRatio = ratio(w.debt, k['totalIncome' + s]);
    const cardExpenses = sum(
      rows
        .filter(
          (t) =>
            t.currency === currency &&
            (t.account || t.sharedAccount)?.accountType === 'CREDIT',
        )
        .map((t) => t.type==='EXPENSE'?t.amount:D(t.amount).neg()),
    );
    const cardPayments = sum(payments.filter((t) => t.currency === currency).map((t) => t.amount));
    w.paid = money(cardPayments);
    w.effective = money(
      D(k['cashFlow' + s])
        .plus(cardExpenses)
        .minus(cardPayments),
    );
    let previous;
    w.history = months.map((month) => {
      const close = day(new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0)));
      const v =
        month === now.slice(0, 7)
          ? { assets: w.assets, debt: w.debt, net: w.net, cash: w.cash }
          : wealth(
              history.filter((a) => a.month === month),
              manual,
              ops,
              close,
              currency,
            );
      const delta = previous == null ? null : money(D(v.net).minus(previous));
      previous = v.net;
      return { month, ...v, delta };
    });
    position[currency] = w;
  }
  return {
    entries,
    position,
    monthly,
    now,
    fx,
    valued: fx
      ? {
          ARS: money(D(position.ARS.net).plus(D(position.USD.net).mul(fx))),
          USD: money(D(position.USD.net).plus(D(position.ARS.net).div(fx))),
        }
      : null,
  };
}
module.exports = { health, wealth, adjust };
