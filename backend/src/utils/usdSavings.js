const { getAccountBalances } = require('./accountBalances');
const { decimal, money } = require('./decimal');
const { localDay, shift } = require('./liquidity');

// A goal is a view of today's net USD balance. Never post deposits or carry
// previous snapshots forward: moving money within the household nets to zero.
async function usdSavings(db, memberIds) {
  const [a, b] = memberIds;
  const select = { id: true };
  const at = shift(localDay(), 1);
  const personal = await db.account.findMany({ where: { userId: { in: memberIds } }, select });
  const shared = b ? await db.sharedAccount.findMany({
    where: { OR: [{ userAId: a, userBId: b }, { userAId: b, userBId: a }] }, select,
  }) : [];
  const balances = await getAccountBalances(db, personal.map(row => row.id), false, { at });
  const joint = await getAccountBalances(db, shared.map(row => row.id), true, { at });
  const sum = [...balances.values(), ...joint.values()]
    .reduce((total, row) => total.plus(row.currentBalanceUSD), decimal(0));
  return { total: money(sum), accounts: balances.size + joint.size };
}

module.exports = { usdSavings };
