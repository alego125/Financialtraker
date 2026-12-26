const { decimal: D, money } = require('./decimal');
const { createHash } = require('node:crypto');
// Version the visible detail, including edits that leave every total unchanged.
function version(detail) {
  const digest = createHash('sha256');
  for (const t of [...detail].sort((a, b) => String(a.id).localeCompare(String(b.id)))) {
    digest.update(
      JSON.stringify([
        t.id,
        t.userId,
        t.date,
        t.amount,
        t.type,
        t.currency,
        t.comment,
        t.paymentType,
        t.categoryId,
        t.category?.name,
        t.accountId,
        t.sharedAccountId,
        t.account?.name,
        t.sharedAccount?.name,
        t.isReimbursement,
        t.meta,
        t.originalId,
      ]),
    );
  }
  return digest.digest('hex');
}
const { localDay } = require('./liquidity');
const monthOf = (date) => new Date(date).toISOString().slice(0, 7);
const sum = (values) => values.reduce((a, b) => a.plus(b), D(0));
const average = (values) => (values.length ? money(sum(values).div(values.length)) : null);
const ratio = (a, b) => (D(b).gt(0) ? money(D(a).div(b).mul(100)) : null);
const fields = [
  'income',
  'expense',
  'reimbursement',
  'volume',
  'cashFlow',
  'recurring',
  'extraordinary',
  'essential',
  'discretionary',
  'extraExpense',
  'salary',
  'capital',
  'committed',
];
const empty = () => ({ count: 0, ...Object.fromEntries(fields.map((k) => [k, D(0)])) });
function monthsFor(range = {}, transactions = [], today = localDay()) {
  const keys = transactions.map((t) => monthOf(t.date)).sort();
  const start = range.gte ? monthOf(range.gte) : keys[0] || monthOf(range.lte || today);
  const end = range.lte ? monthOf(range.lte) : keys.at(-1) || start;
  const months = [];
  for (
    let date = new Date(start + '-01T00:00Z');
    monthOf(date) <= end;
    date.setUTCMonth(date.getUTCMonth() + 1)
  ) {
    if (months.length >= 1200) throw Object.assign(new Error('El rango supera 100 años'), { status: 400 });
    const next = new Date(date);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const future = date > today;
    const complete = next <= today && !(range.gte > date) && !(range.lte < new Date(+next - 1));
    months.push({ month: monthOf(date), complete, future });
    if (monthOf(date) === end) break;
  }
  return months;
}
function economicParts(t) {
  if (t.isReimbursement && t.type === 'INCOME') return [{ kind: 'reimbursement', amount: t.amount }];
  const parts = t.meta?.parts?.length ? t.meta.parts : [{ ...t.meta, amount: t.amount }];
  return parts.map((p) => ({
    ...p,
    kind: ['Capital', 'Venta de activos', 'Patrimonial'].includes(p.classification)
      ? 'capital'
      : t.type === 'EXPENSE'
        ? 'expense'
        : 'income',
  }));
}
function add(row, t) {
  const amount = D(t.amount);
  row.count++;
  row.volume = row.volume.plus(amount);
  row.cashFlow = row.cashFlow.plus(t.type === 'EXPENSE' ? amount.neg() : amount);
  for (const p of economicParts(t)) {
    const inc = (key) => {
      row[key] = row[key].plus(p.amount);
    };
    inc(p.kind);
    if (p.kind === 'income') {
      if (p.frequency === 'Recurrente' || (!p.frequency && p.classification === 'Ingreso recurrente'))
        inc('recurring');
      if (p.frequency === 'Extraordinaria' || (!p.frequency && p.classification === 'Ingreso extraordinario'))
        inc('extraordinary');
      if (p.classification === 'Salario') inc('salary');
    }
    if (p.kind === 'expense') {
      if (p.frequency === 'Extraordinaria') inc('extraExpense');
      if (p.classification === 'Esencial') inc('essential');
      if (p.classification === 'Discrecional') inc('discretionary');
      if (p.classification === 'Comprometido') inc('committed');
    }
  }
}
function finish(row) {
  const netExpense = row.expense.minus(row.reimbursement);
  const balance = row.income.minus(netExpense);
  return {
    ...Object.fromEntries(fields.map((k) => [k, money(row[k])])),
    count: row.count,
    netExpense: money(netExpense),
    balance: money(balance),
    netSavings: money(balance),
    capacity: money(row.recurring.minus(netExpense)),
    expenseRatio: ratio(netExpense, row.income),
    savingsRate: ratio(balance, row.income),
    smallBase: row.income.gt(0) && row.income.mul(100).lt(row.expense),
  };
}
function statistics(rows, key, s) {
  const values = (list) => list.map((m) => m[key + s]);
  const calendar = rows.filter((m) => !m.future),
    closed = calendar.filter((m) => m.complete);
  const sorted = values(calendar).sort((a, b) => a - b);
  const moving = (n) => (closed.length >= n ? average(values(closed.slice(-n))) : null);
  return {
    calendar: average(sorted),
    active: average(values(calendar.filter((m) => m['count' + s]))),
    complete: average(values(closed)),
    moving3: moving(3),
    moving6: moving(6),
    moving12: moving(12),
    median: average(sorted.slice(Math.floor((sorted.length - 1) / 2), Math.floor(sorted.length / 2) + 1)),
  };
}
const names = { income: 'totalIncome', expense: 'totalExpense', reimbursement: 'totalReimbursement' };
function assign(target, data, s, summary = false) {
  for (const [k, v] of Object.entries(data)) target[((summary && names[k]) || k) + s] = v;
}
function computeKpis(transactions, range, today = localDay()) {
  const detail = transactions.filter((t) => !t.transferId);
  const monthly = monthsFor(range, detail, today),
    kpis = { version: version(detail) },
    charts = { monthly };
  for (const s of ['', 'USD']) {
    const total = empty(),
      buckets = new Map(monthly.map((m) => [m.month, empty()])),
      cats = new Map();
    for (const t of detail) {
      if ((t.currency || 'ARS') !== (s || 'ARS')) continue;
      const bucket = buckets.get(monthOf(t.date));
      if (!bucket) continue;
      add(total, t);
      add(bucket, t);
      const spent = sum(
        economicParts(t)
          .filter((p) => p.kind === 'expense')
          .map((p) => p.amount),
      );
      if (!spent.gt(0)) continue;
      const name = t.category?.name || 'Sin categoría';
      if (!cats.has(name))
        cats.set(name, { name, categoryId: t.categoryId, color: t.category?.color, value: D(0), items: [] });
      const c = cats.get(name);
      c.value = c.value.plus(spent);
      if (t.comment) c.items.push({ comment: t.comment, amount: money(spent) });
    }
    let running = D(0);
    for (const m of monthly) {
      const b = buckets.get(m.month);
      running = running.plus(b.income).plus(b.reimbursement).minus(b.expense);
      assign(m, { ...finish(b), cumulative: money(running) }, s);
    }
    const rows = [...cats.values()]
      .map((c) => ({
        ...c,
        value: money(c.value),
        amount: money(c.value),
        percentage: ratio(c.value, total.expense),
        items: c.items.sort((a, b) => b.amount - a.amount).slice(0, 5),
      }))
      .sort((a, b) => b.value - a.value);
    charts['pie' + s] = charts['categoryExpense' + s] = rows;
    const stats = Object.fromEntries(
      ['income', 'expense', 'netExpense', 'balance', 'recurring'].map((k) => [k, statistics(monthly, k, s)]),
    );
    assign(
      kpis,
      {
        ...finish(total),
        stats,
        avgMonthlyIncome: stats.income.calendar,
        avgMonthlyExpense: stats.expense.calendar,
        averageRate: average(
          monthly.filter((m) => m.complete && m['savingsRate' + s] != null).map((m) => m['savingsRate' + s]),
        ),
        topExpenseCategory: rows.length ? { name: rows[0].name, amount: rows[0].value } : null,
      },
      s,
      true,
    );
  }
  return { kpis, charts };
}
function combineKpis(a, b) {
  const out = {};
  for (const s of ['', 'USD']) {
    const row = empty();
    for (const k of [...fields, 'count']) {
      const key = (names[k] || k) + s;
      row[k] = sum([a[key] || 0, b[key] || 0]);
    }
    row.count = row.count.toNumber();
    assign(out, finish(row), s, true);
  }
  return out;
}
function combineMonthly(left, right) {
  const my = new Map(left.map((m) => [m.month, m])),
    partner = new Map(right.map((m) => [m.month, m]));
  return [...new Set([...my.keys(), ...partner.keys()])]
    .sort()
    .map((month) => ({
      month,
      myIncome: my.get(month)?.income || 0,
      myExpense: my.get(month)?.expense || 0,
      partnerIncome: partner.get(month)?.income || 0,
      partnerExpense: partner.get(month)?.expense || 0,
      myIncomeUSD: my.get(month)?.incomeUSD || 0,
      myExpenseUSD: my.get(month)?.expenseUSD || 0,
      partnerIncomeUSD: partner.get(month)?.incomeUSD || 0,
      partnerExpenseUSD: partner.get(month)?.expenseUSD || 0,
    }));
}
module.exports = { computeKpis, combineKpis, combineMonthly, monthsFor, economicParts, ratio, sum };
