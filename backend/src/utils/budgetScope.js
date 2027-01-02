const { resolveDateRange } = require('./reportFilters');
const { decimal } = require('./decimal');

const reject = (status, message) => { throw Object.assign(new Error(message), { status }); };
const person = { select: { name: true } };
const amountFields = { budgets: true, exchangeRate: true };

async function budgetScope(db, userId, partnershipId, writing = false) {
  const links = await db.partnership.findMany({
    where: { status: 'ACCEPTED', OR: [{ senderId: userId }, { receiverId: userId }] },
    select: { id: true, senderId: true, receiverId: true, sender: person, receiver: person },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  const link = partnershipId ? links.find(item => item.id === partnershipId) : links[0];
  if (partnershipId && !link) reject(403, 'Este vínculo ya no está activo.');
  if (writing && link) {
    if (!partnershipId) reject(409, 'El plan es compartido. Volvé a cargar Planificación.');
    const locked = await db.$queryRaw`SELECT id FROM "Partnership" WHERE id = ${link.id} AND status = 'ACCEPTED' FOR UPDATE`;
    if (!locked.length) reject(403, 'El vínculo ya no está activo.');
  }
  const personal = await db.financialPlan.findUnique({ where: { userId } });
  const ownerId = link?.senderId ?? userId;
  // Before the first shared edit, use the sender's existing limits. Never merge private goals.
  const shared = link && await db.sharedBudgetPlan.findUnique({ where: { partnershipId: link.id } });
  const source = shared ?? (ownerId === userId ? personal :
    await db.financialPlan.findUnique({ where: { userId: ownerId }, select: amountFields }));
  const ownGoals = personal?.goals ?? [];
  // Standalone USD goals stay private and are restored after unlinking.
  return {
    standaloneUsd: ownGoals.filter(goal => goal.currency === 'USD'),
    ownerId, memberIds: link ? [link.senderId, link.receiverId] : [userId],
    plan: {
      partnershipId: link?.id ?? null,
      partnerships: links.map(item => ({ id: item.id, name: item.senderId === userId ? item.receiver.name : item.sender.name })),
      manager: link?.sender.name ?? null, canEditBudgets: ownerId === userId,
      budgets: source?.budgets ?? [], exchangeRate: source?.exchangeRate?.toString() ?? null,
      goals: link ? [...ownGoals.filter(goal => goal.currency !== 'USD'), ...(shared?.usdGoals ?? [])] : ownGoals,
    },
  };
}

async function planningView(db, scope, month) {
  const { memberIds, ownerId, plan } = scope;
  const { from, to } = resolveDateRange({ month });
  const categories = await db.category.findMany({
    where: { userId: { in: memberIds }, type: 'EXPENSE' },
    select: { id: true, userId: true, name: true }, orderBy: { name: 'asc' },
  });
  const ownerCategories = categories.filter(item => item.userId === ownerId);
  const byName = new Map(ownerCategories.map(item => [item.name, item.id]));
  const normalize = name => name.trim().normalize('NFC').toLocaleLowerCase('es-AR');
  const normalized = new Map();
  for (const category of ownerCategories) {
    const key = normalize(category.name);
    normalized.set(key, normalized.has(key) ? null : category.id);
  }
  const ids = new Map();
  for (const item of categories) {
    const id = byName.get(item.name) ?? normalized.get(normalize(item.name));
    if (id) ids.set(item.id, id);
  }
  const totals = await db.transaction.groupBy({
    by: ['categoryId', 'currency'],
    where: { userId: { in: memberIds }, date: { gte: from, lte: to }, type: 'EXPENSE', transferId: null },
    _sum: { amount: true },
  });
  const expenses = {};
  for (const { categoryId, currency, _sum } of totals) {
    const id = ids.get(categoryId);
    if (!id) continue;
    const row = expenses[id] ??= { ARS: 0, USD: 0 };
    row[currency] = decimal(row[currency]).plus(_sum.amount).toNumber();
  }
  return { ...plan, categories: ownerCategories.map(({ id, name }) => ({ id, name })), expenses };
}

module.exports = { budgetScope, planningView, reject };
