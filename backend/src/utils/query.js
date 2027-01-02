const { dateBound } = require('./reportFilters');
const invalid = message => Object.assign(new Error(message), { status: 400 });
function parsePagination(query = {}) {
  const parse = (value, fallback, max) => {
    if (value === undefined) return fallback;
    if (!/^[1-9]\d*$/.test(String(value)) || !Number.isSafeInteger(Number(value)) || Number(value) > max) throw invalid('Paginación inválida');
    return Number(value);
  };
  const page = parse(query.page, 1, 1000000), limit = parse(query.limit, 20, 500);
  return { page, limit, skip: (page - 1) * limit, take: limit };
}
function normalizeQuery(req, res, next) {
  try {
    const q = req.query;
    for (const [key, value] of Object.entries(q)) {
      const list = key === 'accountIds' || key === 'categoryIds';
      if (list && Array.isArray(value) && value.every(v => typeof v === 'string')) continue;
      if (typeof value !== 'string') throw invalid('Parámetro de consulta inválido');
    }
    if (q.page !== undefined || q.limit !== undefined) parsePagination(q);
    for (const [key, choices] of Object.entries({ type: ['INCOME', 'EXPENSE'], currency: ['ARS', 'USD'], paymentType: ['EFECTIVO', 'DEBITO', 'CREDITO', 'TRANSFERENCIA'], sortOrder: ['asc', 'desc'], sortBy: ['date', 'amount', 'type', 'createdAt'], source: ['mine', 'partner', 'both'], includeTransfers: ['true', 'false'], export: ['true', 'false'], portfolio: ['true', 'false'], current: ['true', 'false'], summary: ['true', 'false'] })) {
      // The quotes controller validates source against its own list of market panels.
      if (key === 'source' && req.method === 'GET' && /^\/investments\/quotes\/?$/i.test(req.path)) continue;
      if (q[key] && !choices.includes(q[key])) throw invalid(`${key} inválido`);
    }
    if (q.month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(q.month)) throw invalid('Mes inválido');
    if (q.year && !/^\d{4}$/.test(q.year)) throw invalid('Año inválido');
    const from = q.dateFrom && dateBound(q.dateFrom);
    const to = q.dateTo && dateBound(q.dateTo, true);
    if (from && to && from > to) throw invalid('Rango de fechas inválido');
    for (const key of ['amountMin', 'amountMax']) if (q[key] !== undefined && (!/^\d+(\.\d{1,2})?$/.test(q[key]) || Number(q[key]) >= 1e10)) throw invalid('Monto de filtro inválido');
    if (q.amountMin && q.amountMax && Number(q.amountMin) > Number(q.amountMax)) throw invalid('Rango de montos inválido');
    for (const key of ['accountIds', 'categoryIds']) if (q[key] && String(q[key]).split(',').length > 100) throw invalid('Demasiados filtros');
    next();
  } catch (error) { next(error); }
}
// Only the planning endpoint accepts structured JSON fields.
function validateBody(req, res, next) {
  const body = req.body;
  if (body == null) return next();
  if (Array.isArray(body) || typeof body !== 'object') return res.status(400).json({ error: 'Se esperaba un objeto JSON' });
  if (/^\/planning\/?$/i.test(req.path)) return next();
  for (const [field, value] of Object.entries(body)) {
    const text = /Id$/.test(field) || ['name', 'type', 'email', 'password', 'currentPassword', 'newPassword',
      'accountType', 'currency', 'paymentType', 'color', 'date', 'comment', 'notes', 'assetName'].includes(field);
    if (value !== null && (typeof value === 'object' || (text && typeof value !== 'string'))
      || (field === 'isReimbursement' && typeof value !== 'boolean')) {
      return res.status(400).json({ error: 'Tipo de dato inválido' });
    }
  }
  return next();
}
module.exports = { parsePagination, normalizeQuery, validateBody };
