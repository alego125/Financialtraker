const { hasActivity, validateAccountEdit } = require('../utils/accountRules');
const { getCurrentBalances } = require('../utils/accountBalances');
const { validationResult } = require('express-validator');
const prisma = require('../utils/prisma');
const { financialMutation } = require('../utils/financialMutation');
const { validateExchange } = require('../utils/exchangeRules');
const toNum = d => parseFloat(d?.toString() || '0');

const verifyPartnership = async (userId, partnerId, prisma) =>
  prisma.partnership.findFirst({
    where: { status:'ACCEPTED', OR:[{senderId:userId,receiverId:partnerId},{senderId:partnerId,receiverId:userId}] },
  });

const list = async (req, res, next) => {
  try {
    const accounts = await prisma.sharedAccount.findMany({
      where: { OR:[{userAId:req.userId},{userBId:req.userId}] },
      include: {
        userA: { select:{id:true,name:true,email:true} },
        userB: { select:{id:true,name:true,email:true} },
        _count: { select:{transactions:true} },
      },
      orderBy: { createdAt:'asc' },
    });

    const balances = await getCurrentBalances(prisma, accounts.map(a => a.id), true);
    const result = accounts.map(a => {
      return {
        id:a.id, name:a.name, color:a.color,
        accountType: a.accountType || 'REGULAR',
        initialBalance: toNum(a.initialBalance),
        initialBalanceUSD: toNum(a.initialBalanceUSD||0),
        currentBalance: balances.get(a.id).currentBalance,
        currentBalanceUSD: balances.get(a.id).currentBalanceUSD,
        transactionCount: a._count.transactions,
        userA:a.userA, userB:a.userB,
        partner: a.userAId===req.userId ? a.userB : a.userA,
        createdAt: a.createdAt,
      };
    });

    res.json(result);
  } catch (err) { next(err); }
};

const create = async (req, res, next, prisma) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors:errors.array() });

    const { name, initialBalance=0, initialBalanceUSD=0, color, partnerId, accountType='REGULAR' } = req.body;
    if (!partnerId) return res.status(400).json({ error:'partnerId requerido' });

    const partnership = await verifyPartnership(req.userId, partnerId, prisma);
    if (!partnership) return res.status(403).json({ error:'No tenés un vínculo activo con ese usuario' });

    const account = await prisma.sharedAccount.create({
      data: {
        name, color:color||'#7c3aed',
        accountType,
        initialBalance: parseFloat(initialBalance),
        initialBalanceUSD: parseFloat(initialBalanceUSD||0),
        userAId:req.userId, userBId:partnerId,
      },
      include: { userA:{select:{id:true,name:true}}, userB:{select:{id:true,name:true}} },
    });
    res.status(201).json(account);
  } catch (err) { next(err); }
};

const update = async (req, res, next, prisma) => {
  try {
    const { id } = req.params;
    const account = await prisma.sharedAccount.findFirst({
      where:{ id, OR:[{userAId:req.userId},{userBId:req.userId}] },
    });
    if (!account) return res.status(404).json({ error:'Cuenta compartida no encontrada' });
    const conflict = await validateAccountEdit(prisma, account, req.body, true);
    if (conflict) return res.status(400).json(conflict);
    const updated = await prisma.sharedAccount.update({
      where:{id},
      data:{
        ...(req.body.name!==undefined && {name:req.body.name}),
        ...(req.body.initialBalance!==undefined && {initialBalance:parseFloat(req.body.initialBalance)}),
        ...(req.body.initialBalanceUSD!==undefined && {initialBalanceUSD:parseFloat(req.body.initialBalanceUSD)}),
        ...(req.body.color!==undefined && {color:req.body.color}),
        ...(req.body.accountType!==undefined && {accountType:req.body.accountType}),
      },
    });
    res.json(updated);
  } catch (err) { next(err); }
};

const remove = async (req, res, next, prisma) => {
  try {
    const { id } = req.params;
    const account = await prisma.sharedAccount.findFirst({
      where:{ id, OR:[{userAId:req.userId},{userBId:req.userId}] },
    });
    if (!account) return res.status(404).json({ error:'Cuenta compartida no encontrada' });
    if (await hasActivity(prisma, id, true)) return res.status(400).json({ error: 'No podés eliminar una cuenta con movimientos registrados.' });
    await prisma.sharedAccount.delete({ where:{id} });
    res.json({ message:'Cuenta compartida eliminada' });
  } catch (err) { next(err); }
};

// POST /api/shared-accounts/:id/exchange
const exchange = async (req, res, next, prisma) => {
  try {
    const { id } = req.params;
    const account = await prisma.sharedAccount.findFirst({
      where:{ id, OR:[{userAId:req.userId},{userBId:req.userId}] },
    });
    if (!account) return res.status(404).json({ error:'Cuenta compartida no encontrada' });

    const { usdAmount, rate, date, comment } = req.body;
    if (account.accountType === 'CREDIT') return res.status(400).json({ error: 'No se puede cambiar moneda desde una tarjeta.' });
    const validation = await validateExchange(prisma, req.body, null, id);
    if (validation) return res.status(400).json(validation);
    if (!usdAmount||!rate) return res.status(400).json({ error:'usdAmount y rate son requeridos' });

    const parsedUSD  = parseFloat(usdAmount);
    const parsedRate = parseFloat(rate);
    const arsAmount  = require('../utils/exchangeRules').exchangeAmount(usdAmount,rate);

    const ex = await prisma.sharedAccountExchange.create({
      data: {
        sharedAccountId: id,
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

module.exports = { list, create: financialMutation(prisma, create), update: financialMutation(prisma, update),
  remove: financialMutation(prisma, remove), exchange: financialMutation(prisma, exchange) };

