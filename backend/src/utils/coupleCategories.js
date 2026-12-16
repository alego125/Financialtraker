const { parseListParam } = require('./reportFilters');

const normalize = name => name.trim().normalize('NFC').toLowerCase();
// These names are looked up verbatim by transfers and investment sales.
const automatic = new Map([
  ['Transferencia entre cuentas', 'EXPENSE'],
  ['Inversiones', 'INCOME'],
  ['Pérdida en inversiones', 'EXPENSE'],
]);
const priority = row => Number(automatic.get(row.name) === row.type);
const key = row => row.type + ':' + normalize(row.name);

// A chain of accepted invitations is not a couple. Never copy a third user's
// categories through an intermediate partner.
async function members(db, userId) {
  const links = id => db.partnership.findMany({
    where: { status: 'ACCEPTED', OR: [{ senderId: id }, { receiverId: id }] },
    select: { senderId: true, receiverId: true }, take: 2,
  });
  const mine = await links(userId);
  if (mine.length !== 1) return [userId];
  const { senderId, receiverId } = mine[0];
  const other = senderId === userId ? receiverId : senderId;
  return other !== userId && (await links(other)).length === 1 ? [userId, other].sort() : [userId];
}

// Oldest spelling/color wins. Preserve every existing ID, even if one member
// already has two case variants or a name is used for opposite types.
function reconcile(rows, users) {
  const reserved = new Set(rows.map(c => normalize(c.name)));
  const used = new Set();
  const groups = new Map();
  for (const row of [...rows].sort((a, b) => priority(b) - priority(a))) {
    if (!groups.has(key(row))) groups.set(key(row), []);
    const matches = groups.get(key(row));
    let group = matches.find(g => !g.rows.some(c => c.userId === row.userId));
    if (!group) {
      let name = row.name.trim();
      if (used.has(normalize(name))) {
        const label = row.type === 'INCOME' ? 'ingreso' : 'gasto';
        let i = 1;
        do {
          name = row.name.trim() + ' (' + label + (i === 1 ? '' : ' ' + i) + ')';
          i++;
        } while (reserved.has(normalize(name)) || used.has(normalize(name)));
      }
      used.add(normalize(name));
      group = { name, type: row.type, color: row.color, rows: [] };
      matches.push(group);
    }
    group.rows.push(row);
  }
  const updates = [], inserts = [];
  for (const { rows: copies, ...definition } of [...groups.values()].flat()) {
    for (const userId of users) {
      const existing = copies.find(c => c.userId === userId);
      if (!existing) inserts.push({ ...definition, userId });
      else if (existing.name !== definition.name || existing.color !== definition.color)
        updates.push({ id: existing.id, data: definition });
    }
  }
  // Free conflicting names before standardizing spelling under the unique index.
  updates.sort((a, b) => Number(reserved.has(normalize(a.data.name))) - Number(reserved.has(normalize(b.data.name))));
  return { updates, inserts };
}

async function catalog(db, userId) {
  const users = await members(db, userId);
  const where = { userId: { in: users } };
  if (users.length === 2) {
    const rows = await db.category.findMany({ where, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
    const { updates, inserts } = reconcile(rows, users);
    for (const { id, data } of updates) await db.category.update({ where: { id }, data });
    if (inserts.length) await db.category.createMany({ data: inserts, skipDuplicates: true });
  }
  const categories = await db.category.findMany({
    where, include: { _count: { select: { transactions: true } } },
    orderBy: [{ type: 'asc' }, { name: 'asc' }],
  });
  return { users, categories };
}

// Only expand IDs within the two users already authorized by the caller.
async function coupleFilters(db, userId, partnerId, query) {
  const ids = parseListParam(query.categoryIds || query.categoryId);
  if (!ids.length) return query;
  const rows = await db.category.findMany({
    where: { userId: { in: [userId, partnerId] } },
    select: { id: true, name: true, type: true },
  });
  const selected = new Set(rows.filter(c => ids.includes(c.id)).map(c => c.type + ':' + c.name));
  const matches = rows.filter(c => selected.has(c.type + ':' + c.name));
  return { ...query, categoryIds: [...new Set([...ids, ...matches.map(c => c.id)])] };
}

module.exports = { catalog, reconcile, normalize, coupleFilters };
