const router = require('express').Router();
const { isDeepStrictEqual: same } = require('node:util');
const { authenticate } = require('../middlewares/auth');
const prisma = require('../utils/prisma');

const { usdSavings } = require('../utils/usdSavings');
const { budgetScope, planningView, reject } = require('../utils/budgetScope');

router.use(authenticate);

const idPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const validId = value => typeof value === 'string' && idPattern.test(value);
const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
const datePattern = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const amountPattern = /^\d{1,10}(\.\d{1,2})?$/;
const ratePattern = /^\d{1,8}(\.\d{1,4})?$/;
const money = (value, allowZero = false) =>
  typeof value === 'string' && amountPattern.test(value) && (allowZero || Number(value) > 0);
const validDate = value => {
  if (typeof value !== 'string' || !datePattern.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
};

router.get('/', async (req, res, next) => {
  try {
    const view = await prisma.$transaction(async tx => {
      const scope = await budgetScope(tx, req.userId, req.query.partnershipId);
      return planningView(tx, scope, req.query.month);
    }, { isolationLevel: 'RepeatableRead' });
    res.json(view);
  } catch (error) { next(error); }
});

router.get('/usd-savings', async (req, res, next) => {
  try {
    const result = await prisma.$transaction(async tx => {
      const { memberIds, plan } = await budgetScope(tx, req.userId, req.query.partnershipId);
      return {
        ...await usdSavings(tx, memberIds), partnershipId: plan.partnershipId,
        usdGoals: plan.goals.filter(goal => goal.currency === 'USD'),
      };
    }, { isolationLevel: 'RepeatableRead' });
    res.json(result);
  } catch (error) { next(error); }
});

router.put('/', async (req, res, next) => {
  try {
    const { budgets, goals, exchangeRate, previous } = req.body ?? {};
    if (!Array.isArray(budgets) || !Array.isArray(goals) || budgets.length > 150 || goals.length > (req.query.partnershipId ? 200 : 100)
      || !previous || typeof previous !== 'object') {
      return res.status(422).json({ error: 'Plan financiero inválido' });
    }
    if (exchangeRate !== null && (typeof exchangeRate !== 'string' || !ratePattern.test(exchangeRate) || Number(exchangeRate) === 0)) {
      return res.status(422).json({ error: 'Ingresá un tipo de cambio positivo' });
    }
    const keys = new Set();
    for (const budget of budgets) {
      if (!validId(budget?.categoryId) || typeof budget.month !== 'string'
        || !monthPattern.test(budget.month) || !money(budget.limit)) {
        return res.status(422).json({ error: 'Ingresá una categoría, mes y límite válidos' });
      }
      const key = `${budget.month}/${budget.categoryId}`;
      if (keys.has(key)) {
        return res.status(422).json({ error: 'Ingresá un solo presupuesto válido por categoría y mes' });
      }
      keys.add(key);
    }
    const goalIds = new Set();
    for (const goal of goals) {
      if (!goal || !validId(goal.id) || goalIds.has(goal.id) || typeof goal.name !== 'string'
        || !goal.name.trim() || goal.name.trim().length > 80 || !money(goal.target)
        || (goal.currency !== undefined && !['ARS', 'USD'].includes(goal.currency))
        || (goal.currency !== 'USD' && !money(goal.saved, true)) || !validDate(goal.due)) {
        return res.status(422).json({ error: 'Revisá el nombre, importe y fecha de las metas' });
      }
      goalIds.add(goal.id);
    }

    const updates = {
      budgets: budgets.map(({ categoryId, month, limit }) => ({ categoryId, month, limit })),
      goals: goals.map(({ id, name, target, saved, due, currency }) => ({
        id, name: name.trim(), target, due,
        ...(currency === 'USD' ? { currency } : { saved }),
      })),
      exchangeRate,
    };
    const result = await prisma.$transaction(async tx => {
      // Lock the user's planning mutations and compare only the sections being changed.
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${req.userId} FOR UPDATE`;
      const scope = await budgetScope(tx, req.userId, req.query.partnershipId, true);
      const current = scope.plan;
      if (!current.canEditBudgets && (!same(updates.budgets, previous.budgets)
        || updates.exchangeRate !== previous.exchangeRate)) {
        reject(403, 'Solo quien envió la invitación puede modificar el presupuesto o la cotización.');
      }
      const changed = {};
      for (const key of ['budgets', 'goals', 'exchangeRate']) {
        if (same(updates[key], previous[key])) continue;
        const value = key === 'exchangeRate' ? current[key]?.toString() ?? null : current[key];
        if (!same(value, previous[key])) return null;
        changed[key] = updates[key];
      }
      if (changed.budgets) {
        // A deleted category may be retained as history, but cannot be reused.
        const newIds = [...new Set(changed.budgets
          .filter(item => !current.budgets.some(old => same(old, item)))
          .map(item => item.categoryId))];
        const count = await tx.category.count({ where: { id: { in: newIds }, userId: req.userId, type: 'EXPENSE' } });
        if (count !== newIds.length) return false;
      }
      const { goals: editedGoals, ...budgetChanges } = changed;
      let personalGoals;
      if (current.partnershipId && editedGoals) {
        const usd = editedGoals.filter(goal => goal.currency === 'USD');
        const ars = editedGoals.filter(goal => goal.currency !== 'USD');
        // Personal and joint plans each retain their own 100-goal allowance.
        if (usd.length > 100 || ars.length + scope.standaloneUsd.length > 100) {
          reject(422, 'El máximo es de 100 metas personales y 100 compartidas.');
        }
        if (!same(usd, current.goals.filter(goal => goal.currency === 'USD'))) {
          if (!current.canEditBudgets) reject(403, 'Solo quien envió la invitación puede modificar las metas compartidas.');
          budgetChanges.usdGoals = usd;
        }
        if (!same(ars, current.goals.filter(goal => goal.currency !== 'USD'))) {
          personalGoals = [...ars, ...scope.standaloneUsd];
        }
        changed.goals = [...ars, ...usd];
      }
      if (current.partnershipId && Object.keys(budgetChanges).length) {
        const partnershipId = current.partnershipId;
        await tx.sharedBudgetPlan.upsert({
          where: { partnershipId },
          create: { partnershipId, budgets: current.budgets, exchangeRate: current.exchangeRate, ...budgetChanges },
          update: budgetChanges,
        });
      }
      const personal = current.partnershipId ? (personalGoals ? { goals: personalGoals } : {}) : changed;
      if (Object.keys(personal).length) {
        await tx.financialPlan.upsert({ where: { userId: req.userId },
          create: { userId: req.userId, ...personal }, update: personal });
      }
      return planningView(tx, { ...scope, plan: { ...current, ...changed } }, req.query.month);
    });
    if (result === null) return res.status(409).json({ error: 'El plan cambió en otra sesión. Recargá para volver a intentarlo.' });
    if (result === false) return res.status(422).json({ error: 'Elegí una categoría de gasto propia' });
    res.json(result);
  } catch (error) { next(error); }
});

module.exports = router;
