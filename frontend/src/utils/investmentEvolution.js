const compareOperations = (left, right) =>
  left.date.localeCompare(right.date) ||
  (left.createdAt || '').localeCompare(right.createdAt || '') ||
  left.id.localeCompare(right.id);

const day = value => value.slice(0, 10);

function chartDates(first, today) {
  const dates = [first];
  const monthEnd = new Date(first + 'T00:00:00Z');
  monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1, 0);
  for (let key = day(monthEnd.toISOString()); key < today; key = day(monthEnd.toISOString())) {
    if (key !== first) dates.push(key);
    monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 2, 0);
  }
  if (today !== first) dates.push(today);
  return dates;
}

// Marks previous dates at the last recorded trade price. The current quote
// is used only on the last date so price edits never rewrite earlier marks.
export function investmentEvolution(operations, assets, currency, today = day(new Date().toISOString())) {
  const trades = operations
    .filter(operation => operation.currency === currency && day(operation.date) <= today)
    .sort(compareOperations);
  if (!trades.length) return { assets: [], accounts: [], assetRows: [], accountRows: [] };

  const quotes = new Map(assets.filter(asset => asset.currency === currency).map(asset => [asset.id, Number(asset.referencePrice)]));
  const assetNames = new Map();
  const accountNames = new Map();
  const lastPrices = new Map();
  // Keep positions by asset and account, including operations without a linked account.
  const positions = new Map();
  const assetRows = [];
  const accountRows = [];
  let index = 0;

  for (const date of chartDates(day(trades[0].date), today)) {
    while (index < trades.length && day(trades[index].date) <= date) {
      const { assetId, assetName, accountId, accountName, type, quantity, unitPrice } = trades[index++];
      assetNames.set(assetId, assetName);
      if (accountId) accountNames.set(accountId, accountName || 'Cuenta sin nombre');
      lastPrices.set(assetId, Number(unitPrice));

      if (!positions.has(assetId)) positions.set(assetId, new Map());
      const holdings = positions.get(assetId);
      const key = accountId ?? null;
      const next = (holdings.get(key) ?? 0) + (type === 'BUY' ? 1 : -1) * Number(quantity);
      holdings.set(key, Number(next.toFixed(6)));
    }

    const assetValues = new Map();
    const accountValues = new Map();
    for (const [assetId, holdings] of positions) {
      const quote = quotes.get(assetId);
      const price = date === today && quote > 0 ? quote : lastPrices.get(assetId);
      let total = 0;
      for (const [accountId, quantity] of holdings) {
        const value = quantity * price;
        total += value;
        if (accountId) accountValues.set(accountId, (accountValues.get(accountId) ?? 0) + value);
      }
      assetValues.set(assetId, total);
    }
    const time = Date.parse(date);
    assetRows.push({ time, values: assetValues });
    accountRows.push({ time, values: accountValues });
  }

  const series = names => Array.from(names, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'es-AR'));
  return { assets: series(assetNames), accounts: series(accountNames), assetRows, accountRows };
}

export function withAssetAverage(rows, assetIds) {
  return rows.map(row => {
    const values = assetIds.map(id => row.values.get(id)).filter(value => value !== undefined);
    return { ...row, average: values.length ? values.reduce((total, value) => total + value, 0) / values.length : null };
  });
}
