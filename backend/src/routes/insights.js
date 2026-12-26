const router = require('express').Router();
const db = require('../utils/prisma');
const { health } = require('../utils/health');
const { simulate, date, number } = require('../utils/projection');
const { fail } = require('../utils/quality');
const { inputDecimal } = require('../utils/decimal');
router.post('/simulate', (req, res, next) => {
  try {
    res.json(simulate(req.body));
  } catch (e) {
    next(e);
  }
});
router.get('/budgets', async (req, res, next) => {
  try {
    res.json(
      await db.$transaction((tx) => require('../utils/budgets').budgetReport(tx, req.userId, req.query), {
        isolationLevel: 'RepeatableRead',
      }),
    );
  } catch (e) {
    next(e);
  }
});
router.get('/health', async (req, res, next) => {
  try {
    res.json(
      await db.$transaction((tx) => health(tx, req.userId, req.query), {
        isolationLevel: 'RepeatableRead',
        timeout: 20000,
      }),
    );
  } catch (e) {
    next(e);
  }
});
router.post('/entries', async (req, res, next) => {
  try {
    const { kind, data: v } = req.body;
    if (!v || !['asset', 'fx', 'ipc', 'scenario'].includes(kind)) fail('Entrada inválida');
    let key, data;
    if (
      ['asset', 'scenario'].includes(kind) &&
      (typeof v.name !== 'string' || !v.name.trim() || v.name.length > 100)
    )
      fail('Nombre requerido');
    if (kind === 'scenario') {
      simulate(v);
      key = v.name.trim();
      data = v;
    } else {
      date(v.date);
      if (typeof v.source !== 'string' || !v.source.trim() || v.source.length > 80) fail('Indicá la fuente');
      data = { date: v.date, source: v.source };
      if (kind === 'ipc') {
        key = v.date.slice(0, 7);
        data.value = number(v.value, -99, 500).toString();
        data.projected = !!v.projected;
        if (String(v.value ?? '').trim() === '') fail('Falta la tasa');
      } else if (kind === 'fx') {
        key = v.date;
        data.value = inputDecimal(v.value, 6, 9, true);
        if (!['Manual', 'Oficial', 'MEP'].includes(v.source)) fail('Tipo de cambio inválido');
      } else {
        if (!['ARS', 'USD'].includes(v.currency) || !['Activo', 'Pasivo'].includes(v.side))
          fail('Valuación inválida');
        key = [v.side, v.currency, v.name.trim().toLowerCase()].join('/');
        Object.assign(data, {
          name: v.name.trim(),
          currency: v.currency,
          side: v.side,
          value: inputDecimal(v.value, 2, 12),
        });
      }
    }
    res.status(201).json(await db.financeEntry.create({ data: { userId: req.userId, kind, key, data } }));
  } catch (e) {
    next(e);
  }
});
module.exports = router;
