const { hasActivity, validateAccountEdit } = require('../utils/accountRules');
const { validationResult } = require('express-validator');
const prisma = require('../utils/prisma');
const { financialMutation } = require('../utils/financialMutation');
const { validateExchange } = require('../utils/exchangeRules');
const { calcBalances } = require('../utils/balances');
const { getCurrentBalances } = require('../utils/accountBalances');

const toNum = d => parseFloat(d?.toString() || '0');

const list = async (req, res, next) => {
  try {
    const accounts = await prisma.account.findMany({
      where: { userId: req.userId },
      include: {
        _count: { select: { transactions: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    const balances = await getCurrentBalances(prisma, accounts.map(a => a.id));
    const result = accounts.map(a => ({
      id: a.id, name: a.name, color: a.color,
      accountType: a.accountType,
      initialBalance: toNum(a.initialBalance),
      initialBalanceUSD: toNum(a.initialBalanceUSD),
      ...balances.get(a.id),
      transactionCount: a._count.transactions,
      createdAt: a.createdAt,
    }));

    res.json(result);
  } catch (err) { next(err); }
};

const create = async (req, res, next, prisma) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { name, initialBalance = 0, initialBalanceUSD = 0, color, accountType = 'REGULAR' } = req.body;
    const account = await prisma.account.create({
      data: {
        name,
        accountType,
        initialBalance: parseFloat(initialBalance),
        initialBalanceUSD: parseFloat(initialBalanceUSD),
        color: color || '#6366f1',
        userId: req.userId,
      },
    });
    res.status(201).json({ ...account, currentBalance: toNum(account.initialBalance), currentBalanceUSD: toNum(account.initialBalanceUSD) });
  } catch (err) { next(err); }
};

const update = async (req, res, next, prisma) => {
  try {
    const { id } = req.params;
    const account = await prisma.account.findFirst({ where: { id, userId: req.userId } });
    if (!account) return res.status(404).json({ error: 'Cuenta no encontrada' });

    const conflict = await validateAccountEdit(prisma, account, req.body, false);
    if (conflict) return res.status(400).json(conflict);
    const updated = await prisma.account.update({
      where: { id },
      data: {
        ...(req.body.name !== undefined && { name: req.body.name }),
        ...(req.body.initialBalance !== undefined && { initialBalance: parseFloat(req.body.initialBalance) }),
        ...(req.body.initialBalanceUSD !== undefined && { initialBalanceUSD: parseFloat(req.body.initialBalanceUSD) }),
        ...(req.body.color !== undefined && { color: req.body.color }),
        ...(req.body.accountType !== undefined && { accountType: req.body.accountType }),
      },
    });
    res.json(updated);
  } catch (err) { next(err); }
};

const remove = async (req, res, next, prisma) => {
  try {
    const { id } = req.params;
    const account = await prisma.account.findFirst({ where: { id, userId: req.userId } });
    if (!account) return res.status(404).json({ error: 'Cuenta no encontrada' });

    if (await hasActivity(prisma, id, false)) return res.status(400).json({ error: 'No podés eliminar una cuenta con movimientos registrados.' });

    await prisma.account.delete({ where: { id } });
    res.json({ message: 'Cuenta eliminada' });
  } catch (err) { next(err); }
};

// POST /api/accounts/:id/exchange — compra/venta de divisas
const exchange = async (req, res, next, prisma) => {
  try {
    const { id } = req.params;
    const account = await prisma.account.findFirst({ where: { id, userId: req.userId } });
    if (!account) return res.status(404).json({ error: 'Cuenta no encontrada' });

    const { usdAmount, rate, date, comment } = req.body;
    if (account.accountType === 'CREDIT') return res.status(400).json({ error: 'No se puede cambiar moneda desde una tarjeta.' });
    const validation = await validateExchange(prisma, req.body, id, null);
    if (validation) return res.status(400).json(validation);
    if (!usdAmount || !rate) return res.status(400).json({ error: 'usdAmount y rate son requeridos' });

    const parsedUSD = parseFloat(usdAmount);
    const parsedRate = parseFloat(rate);
    const arsAmount = require('../utils/exchangeRules').exchangeAmount(usdAmount,rate);

    const ex = await prisma.currencyExchange.create({
      data: {
        accountId: id,
        userId: req.userId,
        date: date ? require('../utils/reportFilters').dateBound(date) : require('../utils/liquidity').localDay(),
        usdAmount: parsedUSD,
        arsAmount,
        rate: parsedRate,
        comment: comment || null,
      },
    });

    res.status(201).json({ ...ex, arsAmount });
  } catch (err) { next(err); }
};

const listExchanges = async (req, res, next) => {
  try {
    const { id } = req.params;
    const account = await prisma.account.findFirst({ where: { id, userId: req.userId } });
    if (!account) return res.status(404).json({ error: 'Cuenta no encontrada' });

    const exchanges = await prisma.currencyExchange.findMany({
      where: { accountId: id },
      orderBy: { date: 'desc' },
    });
    res.json(exchanges);
  } catch (err) { next(err); }
};

module.exports = { list, listExchanges, calcBalances,
  create: financialMutation(prisma, create), update: financialMutation(prisma, update),
  remove: financialMutation(prisma, remove), exchange: financialMutation(prisma, exchange),
};

