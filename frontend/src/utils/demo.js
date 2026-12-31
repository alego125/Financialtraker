// The demo only uses in-memory samples and local calendar months.
export const categories = ['Sueldo', 'Freelance', 'Hogar', 'Alimentación', 'Transporte', 'Salud', 'Ocio']
  .map((name, index) => ({ id: String(index), name, type: index < 2 ? 'INCOME' : 'EXPENSE',
    color: ['#138867','#27999c','#7351dd','#fa9663','#48b9af','#8a9dea','#dc76ab'][index] }));

export const sampleMonths = now => Array.from({ length: 11 }, (_, index) => {
  const date = new Date(Date.UTC(now.getFullYear(), now.getMonth() - 10 + index, 1));
  return date.toISOString().slice(0, 7);
});

export const localDate = now => {
  const day = String(now.getDate()).padStart(2, '0');
  return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + day;
};

export function samples(months, today = localDate(new Date())) {
  const transactions = [];
  months.forEach((month, i) => {
    const income = [750,810,855,910,950,1100,970,1210,950,1280,1450][i];
    const costs = [720,620,740,720,850,730,1030,850,1040,980,915][i];
    for (const currency of ['ARS','USD']) {
      const values = currency === 'ARS'
        ? [income * 900, income * 100, costs * 400, costs * 240, costs * 160, costs * 80, costs * 120]
        : [0, 280 + i * 12, 0, 0, 42 + i, 0, 65 + i * 3];
      values.forEach((amount, idx) => {
        if (!amount) return;
        const category = categories[idx];
        transactions.push({ id: transactions.length, type: category.type, category, categoryId: category.id,
          account: { name: 'Banco' }, accountId: 'bank', currency, amount, date: month + '-' + String(idx * 4 + 1).padStart(2,'0'),
          comment: ['Salario mensual','Proyecto web','Alquiler','Supermercado','Combustible','Farmacia','Salidas'][idx] });
      });
    }
  });
  return transactions.filter(tx => tx.date <= today);
}

const cents = value => Math.round(value * 100);
export function demoBalances(transactions, currency, today = localDate(new Date())) {
  let bank = cents(currency === 'USD' ? 850 : 500000);
  let debt = cents(currency === 'USD' ? 84 : 125000);
  for (const tx of transactions) {
    if (tx.currency !== currency || tx.date > today) continue;
    if (tx.accountId === 'card') debt += cents(tx.amount);
    else bank += (tx.type === 'INCOME' ? 1 : -1) * cents(tx.amount);
  }
  return { cash: bank / 100, creditDebt: debt / 100 };
}

export function validateDemo(rows, today) {
  for (const code of ['ARS', 'USD']) {
    if (demoBalances(rows, code, today).cash < 0) throw new Error('Saldo insuficiente en Banco (' + code + ').');
  }
}

export function simulate(transactions, months, month, currency, today = localDate(new Date())) {
  const usd = currency === 'USD';
  const suffix = usd ? 'USD' : '';
  const grouped = new Map();
  const data = transactions.filter(tx => tx.currency === currency && tx.date <= today);
  const monthly = months.map(key => {
    let income = 0, expense = 0, refunds = 0;
    for (const tx of data.filter(tx => tx.date.startsWith(key))) {
      const amount = cents(tx.amount);
      if (tx.type === 'EXPENSE') {
        expense += amount;
        if (key === month) grouped.set(tx.category.name, (grouped.get(tx.category.name) || 0) + amount);
      } else if (tx.isReimbursement) refunds += amount;
      else income += amount;
    }
    return { month: key, ['income' + suffix]: income / 100, ['expense' + suffix]: expense / 100,
      ['reimbursement' + suffix]: refunds / 100, ['balance' + suffix]: (income - expense + refunds) / 100 };
  });
  const index = months.indexOf(month);
  const kpis = {};
  for (const kind of ['income','expense']) {
    const prev = monthly[index - 1][kind + suffix];
    const total = monthly[index][kind + suffix];
    kpis[(kind === 'income' ? 'totalIncome' : 'totalExpense') + suffix] = total;
    kpis[kind + 'Variation' + suffix] = prev ? Math.round((total/prev - 1) * 1000) / 10 : null;
  }
  const income = kpis['totalIncome' + suffix];
  kpis['savingsRate' + suffix] = income ? Math.round((1 - kpis['totalExpense' + suffix] / income) * 1000) / 10 : 0;
  const categories = [...grouped].map(([name, amount]) => ({name, value: amount / 100})).sort((a,b) => b.value - a.value);
  kpis['totalReimbursement' + suffix] = monthly[index]['reimbursement' + suffix];
  kpis['balance' + suffix] = monthly[index]['balance' + suffix];
  kpis['avgMonthlyIncome' + suffix] = income;
  kpis['avgMonthlyExpense' + suffix] = kpis['totalExpense' + suffix];
  return {
    kpis, charts: { monthly, ['categoryExpense' + suffix]: categories },
    balances: demoBalances(data, currency, today),
    totals: usd ? { value: 1500, realized: 95, unrealized: 225 } : { value: 1580000, realized: 124000, unrealized: 235000 },
    movements: data.filter(tx => tx.date.startsWith(month)).sort((a,b) => b.date.localeCompare(a.date)),
  };
}
