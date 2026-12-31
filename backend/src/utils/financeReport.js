const { decimal, money } = require('./decimal');
const sum = (a, b) => money(decimal(a ?? 0).plus(b ?? 0));
const monthIndex = date => date.getUTCFullYear() * 12 + date.getUTCMonth();

function computeKpis(transactions, range = {}) {
  const bounds = { ARS: {}, USD: {} };
  const monthly = new Map(), categories = { ARS: new Map(), USD: new Map() };
  const totals = { ARS: { income: decimal(0), expense: decimal(0), reimbursement: decimal(0) }, USD: { income: decimal(0), expense: decimal(0), reimbursement: decimal(0) } };
  for (const tx of transactions) {
    if (tx.transferId) continue;
    const currency = tx.currency || 'ARS';
    if (!totals[currency]) continue;
    const date = new Date(tx.date), index = monthIndex(date);
    const bound = bounds[currency];
    bound.first = Math.min(bound.first ?? index, index);
    bound.last = Math.max(bound.last ?? index, index);
    const amount = decimal(tx.amount), month = date.toISOString().slice(0, 7);
    if (!monthly.has(month)) monthly.set(month, { month, income: 0, incomeUSD: 0, expense: 0, expenseUSD: 0, reimbursement: 0, reimbursementUSD: 0 });
    const kind = tx.type === 'EXPENSE' ? 'expense' : tx.isReimbursement ? 'reimbursement' : 'income';
    const suffix = currency === 'USD' ? 'USD' : '';
    totals[currency][kind] = totals[currency][kind].plus(amount);
    const row = monthly.get(month);
    row[kind + suffix] = sum(row[kind + suffix], amount);
    if (kind === 'expense') {
      const name = tx.category?.name || 'Sin categoría';
      if (!categories[currency].has(name)) categories[currency].set(name, { name, value: 0, items: [] });
      const category = categories[currency].get(name);
      category.value = sum(category.value, amount);
      if (tx.comment) category.items.push({ comment: tx.comment, amount: money(amount) });
    }
  }
  const kpis = {}, charts = {};
  for (const currency of ['ARS', 'USD']) {
    const suffix = currency === 'USD' ? 'USD' : '', total = totals[currency];
    // Closed periods include empty months. Infer open ends per currency.
    const first = range.gte ? monthIndex(range.gte) : bounds[currency].first;
    const last = range.lte ? monthIndex(range.lte) : bounds[currency].last;
    const count = first == null || last == null ? 1 : Math.max(last - first + 1, 1);
    const rows = [...categories[currency].values()].map(c => ({ ...c, amount: c.value,
      items: c.items.sort((a, b) => b.amount - a.amount).slice(0, 5),
      percentage: total.expense.gt(0) ? money(decimal(c.value).div(total.expense).mul(100)) : 0,
    })).sort((a, b) => b.value - a.value);
    Object.assign(kpis, {
      ['totalIncome' + suffix]: money(total.income), ['totalExpense' + suffix]: money(total.expense),
      ['totalReimbursement' + suffix]: money(total.reimbursement),
      ['balance' + suffix]: money(total.income.plus(total.reimbursement).minus(total.expense)),
      ['avgMonthlyIncome' + suffix]: money(total.income.div(count)), ['avgMonthlyExpense' + suffix]: money(total.expense.div(count)),
      ['savingsRate' + suffix]: total.income.gt(0) ? total.income.minus(total.expense).div(total.income).mul(100).toDecimalPlaces(1).toNumber() : 0,
      ['topExpenseCategory' + suffix]: rows.length ? { name: rows[0].name, amount: rows[0].value } : null,
    });
    charts['categoryExpense' + suffix] = rows;
    charts['pie' + suffix] = rows;
  }
  charts.monthly = [...monthly.values()].sort((a, b) => a.month.localeCompare(b.month)).map(m => ({ ...m,
    balance: sum(sum(m.income, m.reimbursement), -m.expense), balanceUSD: sum(sum(m.incomeUSD, m.reimbursementUSD), -m.expenseUSD),
  }));
  return { kpis, charts };
}
function combineMonthly(left, right) {
  const my = new Map(left.map(m => [m.month, m])), partner = new Map(right.map(m => [m.month, m]));
  return [...new Set([...my.keys(), ...partner.keys()])].sort().map(month => ({ month,
    myIncome: my.get(month)?.income || 0, myExpense: my.get(month)?.expense || 0,
    partnerIncome: partner.get(month)?.income || 0, partnerExpense: partner.get(month)?.expense || 0,
    myIncomeUSD: my.get(month)?.incomeUSD || 0, myExpenseUSD: my.get(month)?.expenseUSD || 0,
    partnerIncomeUSD: partner.get(month)?.incomeUSD || 0, partnerExpenseUSD: partner.get(month)?.expenseUSD || 0,
  }));
}
module.exports = { computeKpis, combineMonthly };
