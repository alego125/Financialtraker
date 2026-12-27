const {metadata,warnings}=require('../utils/quality');
const { validationResult } = require('express-validator');
const prisma = require('../utils/prisma');
const { financialMutation } = require('../utils/financialMutation');
const { validateBalanceChanges, transactionChange } = require('../utils/balanceChanges');
const { validateAccounts, isDerived } = require('../utils/transactionRules');

const { buildTransactionWhere } = require('../utils/reportFilters');
const { parsePagination } = require('../utils/query');
const buildWhere = (userId, query) => buildTransactionWhere(userId, query, {excludeTransfers: query.includeTransfers !== 'true'});

// Parse date string keeping local date (avoids -1 day timezone bug)
const parseLocalDate = (dateStr) => {
  if (!dateStr) return new Date();
  // "2025-03-04" → stored as 2025-03-04T12:00:00Z (noon UTC = same day in AR -3)
  require('../utils/reportFilters').dateBound(dateStr);
  return new Date(dateStr.slice(0,10) + 'T12:00:00.000Z');
};

const list = async (req, res, next) => {
  try {
    const {page, limit, skip, take} = parsePagination(req.query);
    const {sortBy = 'date', sortOrder = 'desc', ...filters} = req.query;
    const where = buildWhere(req.userId, filters);
    const validSortFields = ['date', 'amount', 'type', 'createdAt'];
    const orderField = validSortFields.includes(sortBy) ? sortBy : 'date';

    const [transactions, total] = await Promise.all([
      prisma.transaction.findMany({
        where,
        include: { category: true, account: true, sharedAccount: true },
        orderBy: [{ [orderField]: sortOrder === 'asc' ? 'asc' : 'desc' }, {id: 'desc'}],
        skip,
        take,
      }),
      prisma.transaction.count({ where }),
    ]);

    res.json({
      data: transactions,
      pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) },
    });
  } catch (err) { next(err); }
};

const create = async (req, res, next, prisma) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { type, amount, comment, date, categoryId, accountId, sharedAccountId, paymentType, currency = 'ARS', isReimbursement = false } = req.body;

    const category = await prisma.category.findFirst({ where: { id: categoryId, userId: req.userId } });
    if (!category || category.type!==type) return res.status(400).json({ error: 'Categoría inválida' });

    const accountError = await validateAccounts(prisma, req.userId, { type, amount, currency, accountId, sharedAccountId, paymentType, isReimbursement, originalId:req.body.originalId, confirm:req.body.confirm, plan:req.body.meta?.plan });
    if (accountError) return res.status(400).json(accountError);

    if(!accountId&&!sharedAccountId)return res.status(400).json({error:'Cuenta requerida'});
    const extra=await metadata(prisma,req.userId,req.body);
    const transaction = await prisma.transaction.create({
      data: {
        type,
        amount: parseFloat(amount),
        comment: comment || null,
        date: parseLocalDate(date),
        currency,
        userId: req.userId,
        categoryId,
        accountId: accountId || null,
        sharedAccountId: sharedAccountId || null,
        paymentType: type === 'EXPENSE' && paymentType ? paymentType : null,
        ...extra,
      },
      include: { category: true, account: true, sharedAccount: true },
    });
    if(req.body.confirm!==true && transaction.id){
      const rows=await prisma.transaction.findMany({where:{userId:req.userId,date:{gte:require('../utils/reportFilters').dateBound(date),lte:require('../utils/reportFilters').dateBound(date,true)},id:{not:transaction.id}},include:{category:true,account:true,sharedAccount:true}});
      const alert=warnings([...rows,transaction]).find(a=>a.id===transaction.id&&!a.reason.includes('pendiente'));
      if(alert)return res.status(409).json({code:'REVIEW',error:alert.reason});
    }
    res.status(201).json(transaction);
  } catch (err) { next(err); }
};

const update = async (req, res, next, prisma) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { id } = req.params;
    const existing = await prisma.transaction.findFirst({ where: { id, userId: req.userId },include:{refunds:true} });
    if (!existing) return res.status(404).json({ error: 'Transacción no encontrada' });

    if (await isDerived(prisma, existing)) return res.status(409).json({ error: 'Este movimiento se gestiona desde su transferencia u operación de inversión' });

    const { type, amount, comment, date, categoryId, accountId, sharedAccountId, paymentType, currency, isReimbursement } = req.body;

    if (categoryId!==undefined || type && type!==existing.type) {
      const category = await prisma.category.findFirst({ where: { id: categoryId||existing.categoryId, userId: req.userId } });
      if (categoryId===null||categoryId===''||!category || category.type!==(type||existing.type)) return res.status(400).json({ error: 'Categoría inválida' });
    }

    const effectiveType = type || existing.type;
    const effectiveState = {
      type: effectiveType,isReimbursement:isReimbursement??existing.isReimbursement, originalId:req.body.originalId===undefined?existing.originalId:req.body.originalId,paymentType:effectiveType==="EXPENSE"?(paymentType??existing.paymentType):null, confirm:req.body.confirm, plan:req.body.meta===undefined?existing.meta?.plan:req.body.meta?.plan,
      amount: amount !== undefined ? amount : existing.amount,
      currency: currency !== undefined ? currency : existing.currency,
      accountId: accountId !== undefined ? accountId : existing.accountId,
      sharedAccountId: sharedAccountId !== undefined ? sharedAccountId : existing.sharedAccountId,
    };
    const accountError = await validateAccounts(prisma, req.userId, effectiveState, existing);
    if (accountError) return res.status(400).json(accountError);
    const balanceError = await validateBalanceChanges(prisma, [transactionChange(existing, -1), transactionChange(effectiveState)]);
    if (balanceError) return res.status(400).json(balanceError);
    const extra=await metadata(prisma,req.userId,req.body,existing);
    const updated = await prisma.transaction.update({
      where: { id },
      data: {
        ...(type && { type }),
        ...(amount && { amount: parseFloat(amount) }),
        ...(comment !== undefined && { comment: comment || null }),
        ...(date && { date: parseLocalDate(date) }),
        ...(categoryId && { categoryId }),
        ...(accountId !== undefined && { accountId: accountId || null }),
        ...(sharedAccountId !== undefined && { sharedAccountId: sharedAccountId || null }),
        ...(currency && { currency }),
        paymentType: effectiveType === 'EXPENSE' ? (paymentType !== undefined ? paymentType || null : existing.paymentType) : null,
        ...extra,
      },
      include: { category: true, account: true, sharedAccount: true },
    });
    if(existing.date)await prisma.financeEntry.create({data:{userId:req.userId,kind:'edit',key:id,data:JSON.parse(JSON.stringify({before:existing,after:updated}))}});
    res.json(updated);
  } catch (err) { next(err); }
};

const remove = async (req, res, next, prisma) => {
  try {
    const { id } = req.params;
    const existing = await prisma.transaction.findFirst({ where: { id, userId: req.userId },include:{refunds:true} });
    if (!existing) return res.status(404).json({ error: 'Transacción no encontrada' });
    if (await isDerived(prisma, existing)) return res.status(409).json({ error: 'Este movimiento se gestiona desde su transferencia u operación de inversión' });
    const balanceError = await validateBalanceChanges(prisma, [transactionChange(existing, -1)]);
    if (balanceError) return res.status(400).json(balanceError);
    if(existing.refunds?.length)return res.status(409).json({error:"Hay reintegros vinculados"});
    await prisma.transaction.delete({ where: { id } });
    res.json({ message: 'Transacción eliminada' });
  } catch (err) { next(err); }
};

const getOne = async (req, res, next) => {
  try {
    const tx = await prisma.transaction.findFirst({
      where: { id: req.params.id, userId: req.userId },
      include: { category: true, account: true, sharedAccount: true },
    });
    if (!tx) return res.status(404).json({ error: 'Transacción no encontrada' });
    res.json(tx);
  } catch (err) { next(err); }
};

module.exports = { list, create: financialMutation(prisma, create), update: financialMutation(prisma, update), remove: financialMutation(prisma, remove), getOne, buildWhere };
