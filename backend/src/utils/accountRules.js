const { decimal } = require('./decimal');
const { getAccountBalances } = require('./accountBalances');

// Deletion cascades exchanges and detaches investments. Switching to or
// from credit would reinterpret every existing movement as cash or debt.
async function hasActivity(prisma, id, shared) {
  const model = shared ? prisma.sharedAccount : prisma.account;
  const { _count } = await model.findUniqueOrThrow({
    where: { id },
    select: { _count: { select: {
      transactions: true, exchangesFrom: true, transfersFrom: true, transfersTo: true,
      ...(!shared && { investmentOperations: true }),
    } } },
  });
  return Object.values(_count).some(count => count > 0);
}

async function validateAccountEdit(prisma, account, body, shared) {
  const wasCredit = account.accountType === 'CREDIT';
  const credit = (body.accountType ?? account.accountType) === 'CREDIT';
  if (wasCredit !== credit && await hasActivity(prisma, account.id, shared)) {
    return { error: 'No podés cambiar entre tarjeta y cuenta con movimientos registrados.' };
  }
  if (credit) return null;
  const changed = [
    ['ARS', 'initialBalance', 'currentBalance'],
    ['USD', 'initialBalanceUSD', 'currentBalanceUSD'],
  ].filter(([, key]) => wasCredit || (body[key] !== undefined && decimal(body[key]).lt(account[key])));
  if (!changed.length) return null;
  const balances = (await getAccountBalances(prisma, [account.id], shared)).get(account.id);
  for (const [currency, initial, current] of changed) {
    const final = decimal(balances[current]).minus(account[initial]).plus(body[initial] ?? account[initial]);
    if (final.lt(0)) return { error: 'El cambio dejaría un saldo negativo en ' + currency, code: 'INSUFFICIENT_BALANCE', currency };
  }
  return null;
}

module.exports = { hasActivity, validateAccountEdit };
