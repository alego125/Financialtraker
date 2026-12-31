const { replay } = require('./investmentMath');
const { decimal, money } = require('./decimal');

function readOperations(db, userId, before) {
  return db.investmentOperation.findMany({
    where: { userId, ...(before && { date: { lt: before } }) },
    include: { asset: true, account: { select: { id: true, name: true } } },
    orderBy: [{ date: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  });
}

function operationSummary(op) {
  return {
    type: op.type, date: op.date, currency: op.asset.currency,
    total: money(decimal(op.quantity).mul(op.unitPrice)),
    realizedGain: op.realizedGain == null ? null : Number(op.realizedGain),
  };
}

function investmentBoard(ops) {
  const groups = new Map();
  for (const o of ops) {
    const key = `${o.assetId}::${o.accountId || 'none'}`;
    if (!groups.has(key)) groups.set(key, { asset: o.asset, account: o.account, ops: [] });
    groups.get(key).ops.push(o);
  }
  const board = [...groups.values()].map(g => {
    const state = replay(g.ops);
    const refPrice = Number(g.asset.referencePrice);
    const currentValue = money(state.quantityDecimal.mul(g.asset.referencePrice));
    const unrealizedGain = money(decimal(currentValue).minus(state.investedDecimal));
    const realizedGain = money(g.ops.reduce((s, o) => s.plus(o.realizedGain ?? 0), decimal(0)));
    return {
      assetId: g.asset.id, assetName: g.asset.name, currency: g.asset.currency, referencePrice: refPrice,
      accountId: g.account?.id || null, accountName: g.account?.name || 'Sin cuenta',
      quantity: state.qty, avgCost: state.avgCostDecimal.toDecimalPlaces(4).toNumber(), invested: state.invested,
      currentValue, unrealizedGain,
      unrealizedGainPct: state.invested > 0 ? money(decimal(unrealizedGain).div(state.invested).mul(100)) : 0,
      realizedGain,
      operationCount: g.ops.length,
    };
  }).filter(g => g.quantity > 0 || g.realizedGain !== 0)
    .sort((a, b) => a.assetName.localeCompare(b.assetName));
  return board;
}

// The ledger records gains/losses on sale, but does not debit BUY principal.
// Only capital still tied up in the same account and currency offsets its cash.
function portfolioSummary(board, accounts, balances, currency) {
  const costs = new Map();
  let value = decimal(0), realized = decimal(0), unrealized = decimal(0), cost = decimal(0);
  for (const row of board) {
    if (row.currency !== currency) continue;
    value = value.plus(row.currentValue);
    realized = realized.plus(row.realizedGain);
    unrealized = unrealized.plus(row.unrealizedGain);
    cost = cost.plus(row.invested);
    if (row.accountId) costs.set(row.accountId, (costs.get(row.accountId) || decimal(0)).plus(row.invested));
  }
  let cash = decimal(0), committed = decimal(0);
  const key = currency === 'USD' ? 'currentBalanceUSD' : 'currentBalance';
  for (const account of accounts) {
    const balance = decimal(balances.get(account.id)[key]);
    if (balance.lte(0)) continue;
    const invested = costs.get(account.id) || decimal(0);
    if (account.accountType === 'INVESTMENT' && balance.gt(invested)) cash = cash.plus(balance.minus(invested));
    // Older records may link a position to a regular account. Its ledger
    // balance already contributes to gross cash, unlike an investment account.
    if (account.accountType === 'REGULAR') committed = committed.plus(balance.gt(invested) ? invested : balance);
  }
  return { value: money(value), realized: money(realized), unrealized: money(unrealized),
    cost: money(cost), committedCash: money(committed), investmentCash: money(cash) };
}

module.exports = { readOperations, operationSummary, investmentBoard, portfolioSummary };
