export function adjacentMonth(month, offset) {
  if (!month) return null;
  const date = new Date(month + '-01T00:00:00Z');
  if (!Number.isFinite(+date)) return null;
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.getUTCFullYear() > 0 && date.getUTCFullYear() <= 9999
    ? date.toISOString().slice(0, 7) : null;
}

export function copyBudgets(budgets, categories, from, replace = false) {
  const to = adjacentMonth(from, 1);
  const active = new Set(categories.map(category => category.id));
  const limits = new Map(budgets.filter(b => b.month === from && active.has(b.categoryId))
    .map(b => [b.categoryId, b.limit]));
  let conflicts = 0;
  const result = budgets.map(item => {
    if (item.month !== to || !limits.has(item.categoryId)) return item;
    const limit = limits.get(item.categoryId);
    limits.delete(item.categoryId);
    if (Number(limit) === Number(item.limit)) return item;
    conflicts++;
    return replace ? { ...item, limit } : item;
  });
  for (const [categoryId, limit] of limits) result.push({ categoryId, limit, month: to });
  return { to, budgets: result, added: limits.size, conflicts };
}

export function budgetAlerts(items) {
  return items.filter(item => item.category && item.spent != null)
    .map(({ name, categoryId, limit, spent }) => {
      const used = Math.round(spent * 100);
      const cap = Math.round(Number(limit) * 100);
      if (used * 5 < cap * 4) return null;
      return { name, categoryId, remaining: (cap - used) / 100, percent: used / cap * 100 };
    })
    .filter(Boolean).sort((a, b) => b.percent - a.percent);
}
