const prisma = require('../utils/prisma');
const { financialMutation } = require('../utils/financialMutation');
const { catalog, normalize } = require('../utils/coupleCategories');

async function budgetCategories(db, users) {
  const plans = await db.financialPlan.findMany({ where: { userId: { in: users } }, select: { budgets: true } });
  return new Set(plans.flatMap(plan => plan.budgets.map(item => item.categoryId)));
}

const list = financialMutation(prisma, async (req, res, next, db) => {
  const { users, categories } = await catalog(db, req.userId);
  const budgetIds = await budgetCategories(db, users);
  const budgetNames = new Set(categories.filter(c => budgetIds.has(c.id)).map(c => c.name));
  const counts = new Map();
  for (const c of categories) counts.set(c.name, (counts.get(c.name) || 0) + c._count.transactions);
  res.json(categories.filter(c => c.userId === req.userId).map(c => ({
    ...c, shared: users.length === 2, hasBudget: budgetNames.has(c.name), _count: { transactions: counts.get(c.name) },
  })));
});

const duplicate = (categories, name) => categories.some(c => normalize(c.name) === normalize(name));
const conflict = res => res.status(409).json({ error: 'Ya existe una categoría con ese nombre.' });

const create = financialMutation(prisma, async (req, res, next, db) => {
  const { name, type, color } = req.body;
  const { users, categories } = await catalog(db, req.userId);
  if (duplicate(categories, name)) return conflict(res);
  const data = { name, type, color: color || '#6366f1' };
  const category = await db.category.create({ data: { ...data, userId: req.userId } });
  for (const userId of users) {
    if (userId !== req.userId) await db.category.create({ data: { ...data, userId } });
  }
  res.status(201).json(category);
});

function change(remove) {
  return financialMutation(prisma, async (req, res, next, db) => {
    const { users, categories } = await catalog(db, req.userId);
    const current = categories.find(c => c.id === req.params.id && c.userId === req.userId);
    if (!current) return res.status(404).json({ error: 'Categoría no encontrada' });
    const copies = categories.filter(c => c.name === current.name && c.type === current.type);
    const ids = copies.map(c => c.id);
    const where = { id: { in: ids } };
    if (remove || (req.body.type && req.body.type !== current.type)) {
      if (copies.some(c => c._count.transactions)) {
        return res.status(409).json({ error: 'La categoría tiene movimientos. No se puede eliminar ni cambiar de tipo.' });
      }
      const budgetIds = await budgetCategories(db, users);
      if (ids.some(id => budgetIds.has(id))) {
        return res.status(409).json({ error: 'La categoría está en uso en un presupuesto.' });
      }
    }
    if (remove) {
      await db.category.deleteMany({ where });
      return res.json({ message: 'Categoría eliminada' });
    }
    const { name, type, color } = req.body;
    if (name && duplicate(categories.filter(c => !ids.includes(c.id)), name)) return conflict(res);
    await db.category.updateMany({ where, data: { name, type, color } });
    res.json(await db.category.findUnique({ where: { id: current.id } }));
  });
}

module.exports = { list, create, update: change(false), remove: change(true) };
