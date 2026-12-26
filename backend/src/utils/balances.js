const { decimal, money } = require('./decimal');
function calcBalances(account) {
  let ars = decimal(account.initialBalance),
    usd = decimal(account.initialBalanceUSD);
  for (const tx of account.transactions || []) {
    const amount = decimal(tx.amount).mul(tx.type === 'INCOME' ? 1 : -1);
    if (tx.currency === 'USD') usd = usd.plus(amount);
    else ars = ars.plus(amount);
  }
  for (const ex of account.exchangesFrom || []) {
    usd = usd.plus(ex.usdAmount);
    ars = ars.minus(ex.arsAmount);
  }
  return { currentBalance: money(ars), currentBalanceUSD: money(usd) };
}
module.exports = { calcBalances };
