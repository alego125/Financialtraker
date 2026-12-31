// A month selection gives historical context. Years and custom periods already
// have a monthly breakdown from the dashboard, including partial months.
export function historyQuery({ month, ...filters }) {
  if (!month) return null;
  const end = new Date(month + '-01T00:00:00Z');
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  const start = new Date(month + '-01T00:00:00Z');
  start.setUTCMonth(start.getUTCMonth() - 5);
  const active = Object.fromEntries(Object.entries(filters).filter(([, value]) => value != null && value !== ''));
  return { ...active, dateFrom: start.toISOString().slice(0, 10), dateTo: end.toISOString().slice(0, 10) };
}

export function chartRows(monthly, filters, range, currency) {
  const rows = new Map(monthly.map(row => [row.month, row]));
  const { month, year, dateFrom, dateTo } = filters;
  const first = month || (year ? year + '-01' : dateFrom?.slice(0, 7) || monthly[0]?.month);
  const last = month || (year ? year + '-12' : dateTo?.slice(0, 7) || monthly.at(-1)?.month);
  if (!first || !last) return [];
  const cursor = new Date(first + '-01T00:00:00Z');
  if (month) cursor.setUTCMonth(cursor.getUTCMonth() - range + 1);
  const keys = [];
  while (cursor.toISOString().slice(0, 7) <= last) {
    keys.push(cursor.toISOString().slice(0, 7));
    if (keys.length > 240) {
      // Keep very long custom ranges bounded, displaying only populated months.
      keys.splice(0, keys.length, ...rows.keys());
      break;
    }
    if (keys.at(-1) === last) break;
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  const suffix = currency === 'USD' ? 'USD' : '';
  let cents = 0;
  return keys.map(key => {
    const row = rows.get(key);
    cents += Math.round((row?.['balance' + suffix] ?? 0) * 100);
    return { month: key, net: cents / 100,
      income: row?.['income' + suffix] ?? 0, expense: row?.['expense' + suffix] ?? 0 };
  });
}

export function cardLiabilities(balances) {
  return balances.registeredCardDebt ?? balances.creditDebt ?? balances.debt;
}
