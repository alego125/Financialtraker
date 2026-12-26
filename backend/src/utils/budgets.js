const { decimal, money } = require('./decimal');
const { economicParts, sum } = require('./financeReport');
const { buildTransactionWhere } = require('./reportFilters');

function budgetSummary(budgets, rows, rates, reference) {
  const buckets = new Map(
    budgets.map((b) => [b.categoryId, { ...b, spent: decimal(0), pending: decimal(0) }]),
  );
  for (const t of rows) {
    const b = buckets.get(t.categoryId);
    if (!b || t.transferId) continue;
    const expense = sum(
      economicParts(t)
        .filter((p) => p.kind === 'expense')
        .map((p) => p.amount),
    );
    if (t.currency === 'ARS') b.spent = b.spent.plus(expense);
    else {
      const rate = reference || t.meta?.rate || rates.get(t.date.toISOString().slice(0, 10));
      if (rate) b.spent = b.spent.plus(expense.mul(rate));
      else b.pending = b.pending.plus(expense);
    }
  }
  const items = [...buckets.values()].map((b) => ({
    ...b,
    spent: money(b.spent),
    pending: money(b.pending),
  }));
  const used = sum(items.map((b) => b.spent)),
    budgeted = sum(items.map((b) => b.limit));
  return {
    items,
    used: money(used),
    budgeted: money(budgeted),
    difference: money(budgeted.minus(used).abs()),
    overLimit: items.filter((b) => decimal(b.spent).gt(b.limit)).length,
    missingRate: items.some((b) => b.pending > 0),
  };
}
async function budgetReport(db, userId, q) {
  const where = buildTransactionWhere(userId, { month: q.month, type: 'EXPENSE' }, { defaultMonth: true });
  const plan = await db.financialPlan.findUnique({ where: { userId } });
  const budgets = plan?.budgets.filter((b) => b.month === where.date.gte.toISOString().slice(0, 7)) || [];
  const entries = await db.financeEntry.findMany({
    where: { userId, kind: 'fx' },
    orderBy: { createdAt: 'asc' },
  });
  const rates = new Map(
    entries.filter((e) => e.data.source === (q.fxSource || 'Manual')).map((e) => [e.key, e.data.value]),
  );
  const rows = await db.transaction.findMany({ where });
  return budgetSummary(budgets, rows, rates, q.fxSource === 'reference' ? plan?.exchangeRate : null);
}
module.exports = { budgetSummary, budgetReport };
