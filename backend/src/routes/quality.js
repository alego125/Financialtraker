const router = require('express').Router();
const db = require('../utils/prisma');
const { warnings, names, fail, schedule } = require('../utils/quality');
router.get('/options', async (req, res, next) => {
  try {
    const expenses = await db.transaction.findMany({
      where: { userId: req.userId, transferId: null, type: 'EXPENSE' },
      select: {
        id: true,
        date: true,
        comment: true,
        amount: true,
        currency: true,
        category: { select: { name: true } },
      },
      orderBy: { date: 'desc' },
    });
    res.json({ names, expenses });
  } catch (e) {
    next(e);
  }
});
router.get('/', async (req, res, next) => {
  try {
    const userId = req.userId;
    const [transactions, history] = await Promise.all([
      db.transaction.findMany({
        where: { userId, transferId: null },
        include: { category: true, account: true, sharedAccount: true },
        orderBy: [{ date: 'desc' }, { id: 'asc' }],
      }),
      db.financeEntry.findMany({
        where: { userId, kind: { in: ['review', 'edit'] } },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    const decisions = new Map(
      history
        .filter((e) => e.kind === 'review')
        .reverse()
        .map((e) => [e.key, e.data.action]),
    );
    const alerts = warnings(transactions)
      .map((a) => ({ ...a, key: JSON.stringify([a.id, a.reason, a.other]) }))
      .filter((a) => !decisions.get(a.key) || decisions.get(a.key) === 'Reabrir');
    if (req.query.summary === '1') {
      return res.json({ duplicates: alerts.filter(a => a.reason.includes('duplicado')).length });
    }
    const plans = transactions.filter((t) => t.meta?.plan).map((t) => ({ id: t.id, ...schedule(t) }));
    res.json({ transactions, alerts, history, plans });
  } catch (e) {
    next(e);
  }
});
router.post('/', async (req, res, next) => {
  try {
    const { id, action, reason, other, link } = req.body,
      userId = req.userId;
    if (
      !['Correcto', 'Descartar', 'Duplicado', 'Vincular', 'Reabrir'].includes(action) ||
      typeof reason !== 'string' ||
      reason.length > 160
    )
      fail('Revisión inválida');
    if (action === 'Vincular' && !link) fail('Seleccioná un movimiento');
    const ids = [...new Set([id, other, link].filter(Boolean))];
    if (
      !id ||
      link === id ||
      ids.some((v) => typeof v !== 'string') ||
      (await db.transaction.count({ where: { id: { in: ids }, userId } })) !== ids.length
    )
      fail('Movimiento inválido');
    res.json(
      await db.financeEntry.create({
        data: {
          userId,
          kind: 'review',
          key: JSON.stringify([id, reason, other]),
          data: { id, action, reason, other, link },
        },
      }),
    );
  } catch (e) {
    next(e);
  }
});
module.exports = router;
