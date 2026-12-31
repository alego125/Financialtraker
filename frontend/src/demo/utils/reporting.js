// Calendar labels follow the same business day as the account summary.
// Stored movement dates are already UTC calendar dates and use formatDate.
export function reportingDay(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
}

export function reportPeriod(preset, today = reportingDay()) {
  const first = today.slice(0, 7) + '-01';
  const start = new Date(first + 'T00:00:00Z');
  if (preset === 1) {
    start.setUTCDate(0);
    const end = start.toISOString().slice(0, 10);
    return [end.slice(0, 7) + '-01', end];
  }
  if (preset === 2) start.setUTCMonth(start.getUTCMonth() - 2);
  if (preset === 3) start.setUTCMonth(0);
  return [start.toISOString().slice(0, 10), today];
}

export function withoutBudget(budgets, month, categoryId) {
  return budgets.filter(item => item.month !== month || item.categoryId !== categoryId);
}

// Convert USD cents using four decimal places of ARS/USD, rounding once
// per category. BigInt keeps the product exact for larger budgets.
export function budgetSpent(ars, usd, rate) {
  if (usd > 0 && !rate) return null;
  const cents = BigInt(Math.round(usd * 100));
  const quote = BigInt(Math.round(Number(rate || 0) * 10000));
  return (Math.round(ars * 100) + Number((cents * quote + 5000n) / 10000n)) / 100;
}
