const { decimal } = require('./decimal');

const markets = { cedears: 'arg_cedears', stocks: 'arg_stocks', bonds: 'arg_bonds' };
const funds = ['rentaFija', 'rentaVariable', 'rentaMixta', 'mercadoDinero', 'otros'];
const supported = source => typeof source === 'string' && (Object.hasOwn(markets, source) || funds.includes(source));
const cache = new Map();

function normalize(source, rows, now) {
  const fund = funds.includes(source);
  const result = new Map();
  const today = new Date(now - 3 * 3600000).toISOString().slice(0, 10);
  for (const row of rows) {
    const key = fund ? row?.fondo : row?.symbol;
    if (typeof key !== 'string' || !key.trim() || key !== key.trim()) continue;
    if (result.has(key)) {
      result.set(key, null);
      continue;
    }
    result.set(key, null);
    const raw = fund ? row.vcp : row.c;
    if (!['number', 'string'].includes(typeof raw) || !/^\d+(\.\d+)?$/.test(String(raw))) continue;
    const date = row.fecha ?? row.date ?? null;
    if (fund || date !== null) {
      if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
          !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date ||
          date > today || Date.parse(today) - Date.parse(date) > 7 * 86400000) continue;
    }
    const currency = row.moneda ?? row.currency ?? null;
    if (currency !== null && !['ARS','USD'].includes(currency)) continue;
    const units = fund ? [1,1000] : source === 'bonds' ? [1,100] : [1];
    const prices = {};
    for (const unit of units) {
      const price = decimal(raw).div(unit).toDecimalPlaces(4);
      if (price.gt(0) && price.lt(1e10)) prices[unit] = price.toNumber();
    }
    if (Object.keys(prices).length) result.set(key, { key, currency, date, raw, prices });
  }
  return [...result.values()].filter(Boolean);
}

// Only public panels are cached. No account, asset name or holding is sent upstream.
async function panel(source) {
  if (!supported(source)) return null;
  const now = Date.now();
  const existing = cache.get(source);
  if (existing?.expires > now) return existing.promise;
  const fund = funds.includes(source);
  const url = fund ? 'https://api.argentinadatos.com/v1/finanzas/fci/' + source + '/ultimo'
    : 'https://data912.com/live/' + markets[source];
  const entry = { expires: now + (fund ? 3600000 : 60000) };
  entry.promise = (async () => {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(6000), redirect: 'error' });
      if (!response.ok) return null;
      const items = normalize(source, await response.json(), now);
      if (items.length) return { items, checkedAt: new Date(now) };
    } catch { /* Unavailable providers never replace a stored price. */ }
    return null;
  })().then(data => {
    if (!data) entry.expires = now + 30000;
    return data;
  });
  cache.set(source, entry);
  return entry.promise;
}

function selectPrice(data, asset, key, divisor) {
  const item = data?.items.find(i => i.key === key);
  if (!item || (item.currency && item.currency !== asset.currency) ||
      (asset.quoteDate && (!item.date || item.date < asset.quoteDate)) ||
      ![1,100,1000].includes(divisor) || !item.prices[divisor]) return null;
  return { referencePrice: item.prices[divisor], quoteDate: item.date, quoteCheckedAt: data.checkedAt };
}
module.exports = { normalize, supported, panel, selectPrice };
