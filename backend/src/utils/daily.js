const { localDay, shift } = require('./liquidity');
const { schedule } = require('./quality');
const { budgetReport } = require('./budgets');
const { getAccountBalances } = require('./accountBalances');

async function daily(db, userId) {
  const day = localDay(),
    today = day.toISOString().slice(0, 10);
  const [plan, budget, expenses, fx] = await Promise.all([
    db.financialPlan.findUnique({ where: { userId } }),
    budgetReport(db, userId, { month: today.slice(0, 7) }),
    db.transaction.findMany({
      where: { userId, type: 'EXPENSE', transferId: null, meta: { path: ['plan', 'n'], gte: 1 } },
      select: { id: true, amount: true, currency: true, meta: true, category: { select: { name: true } } },
    }),
    db.financeEntry.findFirst({
      where: { userId, kind: 'fx', key: { lte: today } },
      orderBy: [{ key: 'desc' }, { createdAt: 'desc' }],
    }),
  ]);
  if (budget.items.length) {
    const categories = await db.category.findMany({
      where: { userId, id: { in: budget.items.map((b) => b.categoryId) } },
      select: { id: true, name: true },
    });
    const names = new Map(categories.map((c) => [c.id, c.name]));
    for (const item of budget.items) item.name = names.get(item.categoryId);
  }
  const dues = expenses
    .flatMap((t) =>
      schedule(t)
        .rows.filter((r) => !r.paid)
        .map((r) => ({ ...r, id: t.id, name: t.category.name, currency: t.currency })),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
  const goals = plan?.goals || [];
  const ids = goals.map((g) => g.accountId).filter(Boolean);
  const owned = ids.length
    ? await db.account.findMany({
        where: { id: { in: ids }, userId, accountType: 'REGULAR' },
        select: { id: true },
      })
    : [];
  const balances = owned.length
    ? await getAccountBalances(
        db,
        owned.map((a) => a.id),
        false,
        { at: shift(day, 1) },
      )
    : new Map();
  const progress = goals.map((g) => {
    if (!g.accountId) return g;
    const row = balances.get(g.accountId);
    return {
      ...g,
      saved: row
        ? String(Math.max(0, g.currency === 'USD' ? row.currentBalanceUSD : row.currentBalance))
        : null,
    };
  });
  return { today, dues, goals: progress, budget, fx: fx?.data || null };
}
module.exports = { daily };
