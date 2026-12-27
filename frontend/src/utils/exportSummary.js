export function currencyKpiRows(kpis = {}) {
  const indicators = [
    ['Ingresos', 'totalIncome'],
    ['Ingresos recurrentes', 'recurring'],
    ['Ingresos extraordinarios', 'extraordinary'],
    ['Gastos brutos', 'totalExpense'],
    ['Reembolsos', 'totalReimbursement'],
    ['Gastos netos', 'netExpense'],
    ['Balance', 'balance'],
    ['Ahorro neto', 'netSavings'],
    ['Flujo neto', 'cashFlow'],
    ['Operaciones', 'count'],
    ['Promedio calendario ingresos', 'avgMonthlyIncome'],
    ['Promedio calendario gastos', 'avgMonthlyExpense'],
    ['Tasa de ahorro (%)', 'savingsRate'],
  ];
  return ['ARS', 'USD'].flatMap((currency) =>
    indicators.map(([label, field]) => ({
      label,
      currency,
      value: kpis[field + (currency === 'USD' ? 'USD' : '')] ?? 'No calculable',
    })),
  );
}
