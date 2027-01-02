const { decimal } = require('./decimal');

const markets = { cedears: 'arg_cedears', stocks: 'arg_stocks', bonds: 'arg_bonds' };
const funds = ['rentaFija', 'rentaVariable', 'rentaMixta', 'mercadoDinero', 'retornoTotal'];
const supported = source => typeof source === 'string' && (Object.hasOwn(markets, source) || funds.includes(source));
const cache = new Map();

// Instrument families checked against ArgentinaDatos' CAFCI class directory.
function denomination(source, key) {
  if (funds.includes(source)) {
    if (/^Allaria Dólar Ahorro Plus - Clase /.test(key)) return 'USD';
    if (/^(GSS I{1,3}|GSS Renta Fija Argentina|BM Active Renta Fija Argentina) - Clase /.test(key)) return 'ARS';
  } else if (source === 'bonds' && /^(AL|GD|AO|AE|AN)\d{2}[DC]?$/.test(key)) {
    return /[DC]$/.test(key) ? 'USD' : 'ARS';
  } else if (source !== 'bonds' && !/[DC]$/.test(key)) return 'ARS';
  else if (source === 'cedears' && ['GLD', 'BBD', 'AMD', 'ABT', 'INTC'].includes(key)) return 'ARS';
  return null;
}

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
    const expected = denomination(source, key);
    const currency = row.moneda ?? row.currency ?? expected;
    if (expected && currency !== expected) continue;
    // CAFCI reports VCP per thousand. Reject inconsistent scale where NAV is available.
    if (fund && (row.ccp != null || row.patrimonio != null)) {
      const nav = Number(row.patrimonio) / Number(row.ccp);
      if (!(row.ccp > 0 && nav > 0 && Math.abs(raw / 1000 / nav - 1) < 0.001)) continue;
    }
    if (currency !== null && !['ARS','USD'].includes(currency)) continue;
    const units = fund ? [1000] : source === 'bonds' ? [1,100] : [1];
    const prices = {};
    for (const unit of units) {
      const price = decimal(raw).div(unit).toDecimalPlaces(4);
      if (price.gt(0) && price.lt(1e10)) prices[unit] = price.toNumber();
    }
    if (Object.keys(prices).length) result.set(key, { key, currency, date, raw, prices });
  }
  return [...result.values()].filter(Boolean);
}

const rawGitHub = 'https://raw.githubusercontent.com/';
const groups = { cedears: 'cedear', stocks: 'accion', bonds: 'bono' };
let snapshot;

async function readJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(5000), redirect: 'error' });
  if (!response.ok) throw new Error('Panel no disponible');
  return response.json();
}

async function load(source, now, backup) {
  const fund = funds.includes(source);
  let checkedAt = new Date(now);
  let rows;
  if (fund) {
    const path = '/v1/finanzas/fci/' + source + '/ultimo';
    rows = await readJson(backup
      ? rawGitHub + 'enzonotario/argentinadatos.com/HEAD/datos' + path + '/index.json'
      : 'https://api.argentinadatos.com' + path);
  } else if (!backup) {
    rows = await readJson('https://data912.com/live/' + markets[source]);
  } else {
    // One public Data912 snapshot serves all three panels. Its timestamp is
    // the collector's publication time, never the last trade time.
    if (!snapshot || snapshot.expires <= now) {
      snapshot = { expires: now + 60000, request: readJson(rawGitHub + 'Narigon-debug/tablero-inversiones/HEAD/data.json') };
    }
    const data = await snapshot.request;
    const group = groups[source];
    checkedAt = new Date(data.actualizado);
    const age = now - checkedAt.getTime();
    if (!Number.isFinite(age) || age < -60000 || age > 6 * 3600000 ||
        !Array.isArray(data.errores) || data.errores.some(e => String(e).includes('lista ' + group))) return null;
    rows = Object.entries(data.lista[group]).map(([symbol, values]) => ({ symbol, c: values?.[0] }));
  }
  if (!Array.isArray(rows)) return null;
  const items = normalize(source, rows, now);
  return items.length ? { items, checkedAt, backup } : null;
}

// Only public panels are cached. No portfolio data leaves the server.
async function panel(source) {
  if (!supported(source)) return null;
  const now = Date.now();
  const existing = cache.get(source);
  if (existing?.expires > now) return existing.promise;
  const entry = { expires: now + (funds.includes(source) ? 3600000 : 60000) };
  entry.promise = (async () => {
    for (const backup of [false, true]) {
      try {
        const data = await load(source, now, backup);
        if (data) return data;
      } catch { /* A failed provider cannot change a stored price. */ }
    }
    entry.expires = now + 30000;
    return null;
  })();
  cache.set(source, entry);
  return entry.promise;
}

function selectPrice(data, asset, key, divisor) {
  const item = data?.items.find(i => i.key === key);
  if (!item || (data.backup && !item.date && asset.quoteCheckedAt > data.checkedAt) || (item.currency && item.currency !== asset.currency) ||
      (asset.quoteDate && (!item.date || item.date < asset.quoteDate)) ||
      ![1,100,1000].includes(divisor) || !item.prices[divisor]) return null;
  return { referencePrice: item.prices[divisor], quoteDate: item.date, quoteCheckedAt: data.checkedAt };
}
module.exports = { normalize, supported, panel, selectPrice };
