const { computeKpis, ratio, sum, economicParts } = require('./financeReport');
const { money, decimal } = require('./decimal');
const { buildTransactionWhere } = require('./reportFilters');
const invalid = () => {
  throw Object.assign(new Error('No se pudo conciliar el informe'), { status: 409 });
};
function reconcile({ charts, kpis: k, transactions: rows }) {
  if (new Set(rows.map((t) => t.id)).size !== rows.length) invalid();
  for (const s of ['', 'USD']) {
    const list = rows.filter((t) => t.currency === (s || 'ARS'));
    const parts = list.flatMap(economicParts);
    if (list.length !== k['count' + s] || money(sum(list.map((t) => t.amount))) !== k['volume' + s])
      invalid();
    for (const key of ['Income', 'Expense', 'Reimbursement']) {
      if (
        money(sum(parts.filter((p) => p.kind === key.toLowerCase()).map((p) => p.amount))) !==
        k['total' + key + s]
      )
        invalid();
    }
    const balance = decimal(k['totalIncome' + s])
      .plus(k['totalReimbursement' + s])
      .minus(k['totalExpense' + s]);
    if (
      money(balance) !== k['balance' + s] ||
      money(sum(charts.monthly.map((m) => m['balance' + s]))) !== k['balance' + s] ||
      ratio(balance, k['totalIncome' + s]) !== k['savingsRate' + s]
    )
      invalid();
  }
}
// Allocate rounding residuals chronologically within each economic type.
// The last displayed cent always agrees with the full-precision aggregate.
function consolidate(rows, rates, target, range) {
  const missing = [],
    converted = [],
    cumulative = new Map();
  const ordered = [...rows].sort(
    (a, b) => new Date(a.date) - new Date(b.date) || String(a.id).localeCompare(String(b.id)),
  );
  for (const t of ordered) {
    const day = new Date(t.receivedAt || t.date).toISOString().slice(0, 10);
    const rate = t.meta?.rate || rates.get(day);
    if (t.currency === target) {
      converted.push(t);
      t.equivalent = money(t.amount);
      continue;
    }
    if (!rate) {
      missing.push({ id: t.id, day });
      continue;
    }
    const convert = (n) => (target === 'USD' ? decimal(n).div(rate) : decimal(n).mul(rate));
    const parts = economicParts(t).map((p) => {
      const before = cumulative.get(p.kind) || decimal(0),
        after = before.plus(convert(p.amount));
      cumulative.set(p.kind, after);
      return { ...p, amount: after.toDecimalPlaces(2).minus(before.toDecimalPlaces(2)) };
    });
    const amount = sum(parts.map((p) => p.amount));
    t.rateUsed = rate;
    t.equivalent = money(amount);
    t.rounding = money(amount.minus(convert(t.amount).toDecimalPlaces(2)));
    t.convertedParts = parts;
    converted.push({ ...t, currency: target, amount, meta: { ...t.meta, parts } });
  }
  const report = computeKpis(converted, range);
  reconcile({ ...report, transactions: converted });
  return { target, missing, ...report };
}
function contributes(t, key) {
  const parts = economicParts(t);
  switch (key) {
    case 'totalReimbursement':
      return parts.some((p) => p.kind === 'reimbursement');
    case 'netExpense':
      return parts.some((p) => ['expense', 'reimbursement'].includes(p.kind));
    case 'totalExpense':
      return parts.some((p) => p.kind === 'expense');
    case 'totalIncome':
      return parts.some((p) => p.kind === 'income');
    case 'essential':
      return parts.some((p) => p.classification === 'Esencial');
    case 'discretionary':
      return parts.some((p) => p.classification === 'Discrecional');
    case 'extraExpense':
      return parts.some((p) => p.kind === 'expense' && p.frequency === 'Extraordinaria');
    case 'recurring':
    case 'capacity':
      return parts.some((p) =>
        p.kind === 'income'
          ? p.frequency === 'Recurrente' || (!p.frequency && p.classification === 'Ingreso recurrente')
          : key === 'capacity' && p.kind !== 'capital',
      );
    default:
      return parts.some((p) => p.kind !== 'capital');
  }
}
async function snapshot(db, userId, q) {
  const owners = [userId];
  if (q.partnerId) {
    const partnerId = q.partnerId;
    const ok = await db.partnership.findFirst({
      where: {
        status: 'ACCEPTED',
        OR: [
          { senderId: userId, receiverId: partnerId },
          { senderId: partnerId, receiverId: userId },
        ],
      },
    });
    if (!ok) throw Object.assign(new Error('Vínculo no autorizado'), { status: 403 });
    q = await require('./coupleCategories').coupleFilters(db, userId, partnerId, q);
    owners.push(partnerId);
    if (q.scope === 'partner') owners.shift();
  }
  const where = buildTransactionWhere({ in: owners }, q, { defaultMonth: q.scope !== 'calculator' });
  const { date, ...other } = where;
  const byExpense = q.basis === 'economic' && date;
  const criteria = byExpense
    ? {
        AND: [
          other,
          { OR: [{ originalId: null, date }, { original: { is: { date, userId: { in: owners } } } }] },
        ],
      }
    : where;
  const rows = await db.transaction.findMany({
    where: criteria,
    include: { category: true, account: true, sharedAccount: true, original: { select: { date: true } } },
    orderBy: [{ date: 'desc' }, { id: 'asc' }],
  });
  if (byExpense)
    for (const t of rows)
      if (t.original) {
        t.receivedAt = t.date;
        t.date = t.original.date;
      }
  const result = { ...computeKpis(rows, where.date), transactions: rows };
  reconcile(result);
  if (['USD', 'ARS'].includes(q.target)) {
    const entries = await db.financeEntry.findMany({
      where: { userId, kind: 'fx' },
      orderBy: { createdAt: 'asc' },
    });
    const rates = new Map(
      entries
        .filter((e) => e.data.source === (q.fxSource || 'Manual'))
        .map((e) => [e.data.date, e.data.value]),
    );
    result.consolidated = consolidate(rows, rates, q.target, where.date);
  }
  if (q.metric) for (const t of rows) t.contributes = contributes(t, q.metric);
  if (q.group) {
    const groups = new Map();
    for (const t of rows) {
      t._fromPartner = t.userId !== userId;
      const name = t.category.name;
      if (!groups.has(name))
        groups.set(name, { name, color: t.category.color, transactions: [], ARS: [], USD: [] });
      const g = groups.get(name);
      g.transactions.push(t);
      g[t.currency].push(t.amount);
    }
    result.byCategory = [...groups.values()]
      .map((g) => ({ ...g, count: g.transactions.length, ARS: money(sum(g.ARS)), USD: money(sum(g.USD)) }))
      .sort((a, b) => b.ARS - a.ARS || b.USD - a.USD);
    delete result.transactions;
  }
  return result;
}
module.exports = { snapshot, reconcile, consolidate };
