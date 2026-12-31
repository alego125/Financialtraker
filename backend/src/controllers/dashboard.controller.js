const prisma = require('../utils/prisma');
const { getCurrentBalances } = require('../utils/accountBalances');
const { decimal } = require('../utils/decimal');

const { buildTransactionWhere, resolvePriorRange } = require('../utils/reportFilters');
const buildWhere = (userId, query) => buildTransactionWhere(userId, query, {defaultMonth: true});

const { computeKpis, combineMonthly } = require('../utils/financeReport');

const getDashboard = async (req, res, next) => {
  try {
    const where = buildWhere(req.userId, req.query);
    const exporting = req.query.export === 'true';
    const field = ['date', 'amount', 'type', 'createdAt'].includes(req.query.sortBy) ? req.query.sortBy : 'date';
    const name = { select: { name: true } };
    const transactions = await prisma.transaction.findMany({
      where,
      select: { date: true, type: true, amount: true, currency: true, comment: true,
        isReimbursement: true, category: name,
        ...(exporting && { paymentType: true, account: name, sharedAccount: name }) },
      orderBy: exporting ? [{ [field]: req.query.sortOrder === 'asc' ? 'asc' : 'desc' }, { id: 'desc' }] : { date: 'asc' },
    });
    const result = computeKpis(transactions, where.date);

    if (exporting) return res.json({ ...result, transactions });

    const from = where.date.gte, to = where.date.lte;
    if (!from || !to) {
      Object.assign(result.kpis, { incomeVariation: null, expenseVariation: null, incomeVariationUSD: null, expenseVariationUSD: null });
      return res.json(result);
    }
    const previousRange = resolvePriorRange({from, to}, req.query);
    const prior = {gte: previousRange.from, lte: previousRange.to};
    const prevTx = await prisma.transaction.findMany({
      where: { ...where, date: prior },
      select: { type: true, amount: true, currency: true, isReimbursement: true, date: true },
    });
    const previous = computeKpis(prevTx, prior).kpis;
    for (const suffix of ['', 'USD']) {
      for (const [variation, total] of [['incomeVariation', 'totalIncome'], ['expenseVariation', 'totalExpense']]) {
        const prev = decimal(previous[total + suffix]);
        result.kpis[variation + suffix] = prev.gt(0)
          ? decimal(result.kpis[total + suffix]).minus(prev).div(prev).mul(100).toDecimalPlaces(1).toNumber() : null;
      }
    }
    res.json(result);
  } catch (err) { next(err); }
};

// Authorize and read both ledgers in one snapshot. Export and screen share
// the same ordering, transfer exclusions, date filters and currency totals.
async function sharedReport(db, userId, partnerId, query) {
  const pair = [{ senderId: userId, receiverId: partnerId }, { senderId: partnerId, receiverId: userId }];
  const link = await db.partnership.findFirst({ where: { status: 'ACCEPTED', OR: pair } });
  if (!link) return null;
  const where = buildTransactionWhere(userId, query, { defaultMonth: query.range !== 'all' });
  const select = { id: true, name: true, email: true };
  const include = { category: true, account: { select: { id: true, name: true, color: true } },
    sharedAccount: { select: { id: true, name: true, color: true } } };
  const [myTx, partnerTx, me, partner, shared] = await Promise.all([
    db.transaction.findMany({ where, include }),
    db.transaction.findMany({ where: { ...where, userId: partnerId }, include }),
    db.user.findUnique({ where: { id: userId }, select }),
    db.user.findUnique({ where: { id: partnerId }, select }),
    db.sharedAccount.findMany({ where: { OR: [
      { userAId: userId, userBId: partnerId }, { userAId: partnerId, userBId: userId },
    ] } }),
  ]);
  const balances = await getCurrentBalances(db, shared.map(account => account.id), true);
  const my = computeKpis(myTx, where.date);
  const partnerData = computeKpis(partnerTx, where.date);
  const transactions = [
    ...myTx.map(tx => ({ ...tx, owner: me, _owner: 'me' })),
    ...partnerTx.map(tx => ({ ...tx, owner: partner, _owner: 'partner' })),
  ].sort((a, b) => b.date - a.date || b.id.localeCompare(a.id));
  const combined = computeKpis(transactions, where.date);
  return {
    me, partner, my, partnerData,
    combined: combined.kpis, combinedMonthly: combineMonthly(my.charts.monthly, partnerData.charts.monthly),
    sharedAccounts: shared.map(a => ({ ...a, ...balances.get(a.id), partner })),
    recentTransactions: transactions.slice(0, 50),
    ...(query.export === 'true' && { ...combined, transactions }),
  };
}

const getSharedDashboard = async (req, res, next) => {
  try {
    const result = await prisma.$transaction(db => sharedReport(db, req.userId, req.params.partnerId, req.query),
      { isolationLevel: 'RepeatableRead', timeout: 15000 });
    if (!result) return res.status(403).json({ error: 'No tenés un vínculo activo con este usuario' });
    res.json(result);
  } catch (err) { next(err); }
};

module.exports = { getDashboard, getSharedDashboard };
