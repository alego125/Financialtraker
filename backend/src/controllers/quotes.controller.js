const prisma = require('../utils/prisma');
const { panel, supported, selectPrice } = require('../utils/quotes');
const { decimal } = require('../utils/decimal');

const save = async (asset, data) => {
  const { id, userId, updatedAt, quoteSource, quoteKey } = asset;
  const result = await prisma.investmentAsset.updateMany({
    where: { id, userId, updatedAt, quoteSource, quoteKey }, data,
  });
  return result.count === 1;
};

exports.list = async (req, res, next) => {
  try {
    if (!supported(req.query.source)) return res.status(400).json({ error: 'Panel inválido' });
    const data = await panel(req.query.source);
    if (!data) return res.status(503).json({ error: 'Panel sin precios verificables. Probá más tarde.' });
    res.json(data);
  } catch (err) { next(err); }
};

exports.link = async (req, res, next) => {
  try {
    const asset = await prisma.investmentAsset.findFirst({ where: { id: req.params.id, userId: req.userId } });
    if (!asset) return res.status(404).json({ error: 'Activo no encontrado' });
    const { source, key, divisor, price, confirmed, updatedAt } = req.body;
    const conflict = () => res.status(409).json({ error: 'Cambió el activo o su precio. Volvé a abrir la vista previa.' });
    if (updatedAt !== asset.updatedAt.toISOString()) return conflict();
    let values = { quoteSource: null, quoteKey: null, quoteDivisor: null, quoteCheckedAt: null, quoteDate: null };
    if (source !== null) {
      if (!supported(source) || confirmed !== true || asset.quoteSource) {
        return res.status(400).json({ error: 'Revisá el vínculo y confirmá los datos' });
      }
      const match = selectPrice(await panel(source), asset, key, divisor);
      if (!match || price !== match.referencePrice) return conflict();
      values = { ...match, quoteSource: source, quoteKey: key, quoteDivisor: divisor };
    }
    if (!await save(asset, values)) return conflict();
    res.json({ ok: true });
  } catch (err) { next(err); }
};

exports.sync = async (req, res, next) => {
  try {
    const assets = await prisma.investmentAsset.findMany({
      where: { userId: req.userId, quoteSource: { not: null } },
    });
    const panels = new Map();
    await Promise.all([...new Set(assets.map(a => a.quoteSource))].map(async source => {
      panels.set(source, await panel(source));
    }));
    const failed = [];
    let updated = 0;
    for (const asset of assets) {
      const match = selectPrice(panels.get(asset.quoteSource), asset, asset.quoteKey, asset.quoteDivisor);
      const previous = decimal(asset.referencePrice);
      if (!match || decimal(match.referencePrice).minus(previous).abs().gt(previous.times('0.35'))) {
        failed.push(asset.name);
        continue;
      }
      if (asset.quoteCheckedAt && match.quoteCheckedAt <= asset.quoteCheckedAt) continue;
      if (await save(asset, match)) updated++;
      else failed.push(asset.name);
    }
    res.json({ linked: assets.length, updated, failed });
  } catch (err) { next(err); }
};
