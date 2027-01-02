import { budgetSpent } from './reporting.js';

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

export function monthlyBudgets(plan, month) {
  const categories = plan?.categories ?? [];
  return (plan?.budgets || []).filter(item => item.month === month).map(item => {
    const category = categories.find(entry => entry.id === item.categoryId);
    const name = category?.name || 'Categoría eliminada';
    const { ARS = 0, USD = 0 } = plan.expenses?.[item.categoryId] ?? {};
    return { ...item, category, name, usd: USD, spent: budgetSpent(ARS, USD, plan.exchangeRate) };
  });
}

export function budgetNotices(plans, month) {
  const notices = plans.flatMap(plan => {
    const { partnershipId, partnerships } = plan;
    const partner = partnerships.find(link => link.id === partnershipId)?.name;
    const items = monthlyBudgets(plan, month).filter(row => row.category);
    const rows = budgetAlerts(items).map(row => ({ ...row, partnershipId, partner }));
    const missing = items.filter(row => row.spent === null);
    if (missing.length) rows.push({ partnershipId, partner, missing: missing.map(row => row.name) });
    return rows;
  });
  return notices.sort((a, b) => (b.percent ?? 0) - (a.percent ?? 0));
}
