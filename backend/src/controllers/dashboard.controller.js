const { coupleFilters } = require('../utils/coupleCategories');
const prisma = require('../utils/prisma');
const { decimal } = require('../utils/decimal');

const { buildTransactionWhere, resolvePriorRange } = require('../utils/reportFilters');
const buildWhere = (userId, query) => buildTransactionWhere(userId, query, {defaultMonth: true});

const { computeKpis, combineKpis, combineMonthly } = require('../utils/financeReport');

const getDashboard = async (req, res, next) => {
  try {
    const where = buildWhere(req.userId, req.query);
    const transactions = await prisma.transaction.findMany({
      where, include: { category: true, account: true, sharedAccount: true }, orderBy: { date: 'asc' },
    });
    const result = computeKpis(transactions,where.date);

    const from = where.date.gte, to = where.date.lte;
    if (!from || !to) {
      Object.assign(result.kpis, { incomeVariation: null, expenseVariation: null, incomeVariationUSD: null, expenseVariationUSD: null });
      return res.json(result);
    }
    const previousRange = resolvePriorRange({from, to}, req.query);
    const prior = {gte: previousRange.from, lte: previousRange.to};
    const prevTx = await prisma.transaction.findMany({
      where: { ...where, date: prior },
    });
    const previous = computeKpis(prevTx).kpis;
    result.previous=previous;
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

const getSharedDashboard = async (req, res, next) => {
  try {
    const { partnerId } = req.params;
    const partnership = await prisma.partnership.findFirst({
      where: { status: 'ACCEPTED', OR: [
        { senderId: req.userId, receiverId: partnerId },
        { senderId: partnerId,  receiverId: req.userId },
      ]},
    });
    if (!partnership) return res.status(403).json({ error: 'No tenés un vínculo activo con este usuario' });

    const query = await coupleFilters(prisma, req.userId, partnerId, req.query);
    const buildQ = uid => buildWhere(uid, query);

    const [myTx, partnerTx, me, partner, sharedAccounts] = await Promise.all([
      prisma.transaction.findMany({ where: buildQ(req.userId), include: { category: true, account: true, sharedAccount: true }, orderBy: { date: 'asc' } }),
      prisma.transaction.findMany({ where: buildQ(partnerId),  include: { category: true, account: true, sharedAccount: true }, orderBy: { date: 'asc' } }),
      prisma.user.findUnique({ where: { id: req.userId }, select: { id: true, name: true, email: true } }),
      prisma.user.findUnique({ where: { id: partnerId },  select: { id: true, name: true, email: true } }),
      prisma.sharedAccount.findMany({
        where: { OR: [{ userAId: req.userId, userBId: partnerId }, { userAId: partnerId, userBId: req.userId }] },
        include: { transactions: { where:{...buildQ({in:[req.userId,partnerId]})}, include: { category: true } } },
      }),
    ]);

    const myResult      = computeKpis(myTx,buildQ(req.userId).date);
    const partnerResult = computeKpis(partnerTx,buildQ(partnerId).date);
    const combined = computeKpis([...myTx,...partnerTx],buildQ(req.userId).date).kpis;
    const combinedMonthly = combineMonthly(myResult.charts.monthly, partnerResult.charts.monthly);

    const allTransactions = [
      ...myTx.map(tx => ({ ...tx, owner: me })),
      ...partnerTx.map(tx => ({ ...tx, owner: partner })),
    ].sort((a, b) => new Date(b.date) - new Date(a.date));

    res.json({
      me, partner,
      my: myResult, partnerData: partnerResult,
      combined, combinedMonthly,
      sharedAccounts,
      recentTransactions: allTransactions.slice(0, 50),
    });
  } catch (err) { next(err); }
};

module.exports = { getDashboard, getSharedDashboard };
