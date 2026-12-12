const prisma = require('../utils/prisma');
const { decimal } = require('../utils/decimal');
const { getAccountBalances } = require('../utils/accountBalances');
const { localDay, shift, liquiditySeries, positionBreakdown, sumAccountBalances } = require('../utils/liquidity');

async function getLiquidity(req, res, next) {
  try {
    const today = localDay();
    const date = { gte: shift(today, -14), lt: shift(today, 15) };

    const result = await prisma.$transaction(async database => {
      const [accounts, sharedAccounts] = await Promise.all([
        database.account.findMany({
          where: { userId: req.userId },
          select: { id: true, accountType: true },
        }),
        database.sharedAccount.findMany({
          where: { OR: [{ userAId: req.userId }, { userBId: req.userId }] },
          select: { id: true, accountType: true },
        }),
      ]);
      const regularIds = accounts.filter(account => account.accountType === 'REGULAR').map(account => account.id);
      const sharedRegularIds = sharedAccounts.filter(account => account.accountType === 'REGULAR').map(account => account.id);
      const personalIds = accounts.map(account => account.id);
      const sharedIds = sharedAccounts.map(account => account.id);
      const accountId = { in: regularIds };
      const sharedAccountId = { in: sharedRegularIds };
      const where = { userId: req.userId, accountId, date };
      const cutoff = { at: shift(today, 1) };
      const eventOrder = [{ date: 'asc' }, { id: 'asc' }];
      const transactionFields = { id: true, date: true, type: true, amount: true, currency: true, comment: true,
        category: { select: { name: true } } };
      const exchangeFields = { id: true, date: true, arsAmount: true, usdAmount: true };
      const [opening, sharedOpening, transactions, exchanges, current, sharedCurrent,
        recorded, sharedRecorded, sharedTransactions, sharedExchanges] = await Promise.all([
        getAccountBalances(database, regularIds, false, { at: date.gte }),
        getAccountBalances(database, sharedRegularIds, true, { at: date.gte }),
        database.transaction.findMany({ where, select: transactionFields, orderBy: eventOrder }),
        database.currencyExchange.findMany({ where, select: exchangeFields, orderBy: eventOrder }),
        getAccountBalances(database, personalIds, false, cutoff),
        getAccountBalances(database, sharedIds, true, cutoff),
        getAccountBalances(database, personalIds),
        getAccountBalances(database, sharedIds, true),
        sharedRegularIds.length ? database.transaction.findMany({
          where: { sharedAccountId, date }, select: transactionFields, orderBy: eventOrder,
        }) : [],
        sharedRegularIds.length ? database.sharedAccountExchange.findMany({
          where: { sharedAccountId, date }, select: exchangeFields, orderBy: eventOrder,
        }) : [],
      ]);
      const initial = { ARS: decimal(0), USD: decimal(0) };
      for (const account of [...opening.values(), ...sharedOpening.values()]) {
        initial.ARS = initial.ARS.plus(account.currentBalance);
        initial.USD = initial.USD.plus(account.currentBalanceUSD);
      }
      const movements = [...transactions, ...sharedTransactions].map(row => ({
        id: row.id, date: row.date, currency: row.currency,
        description: row.comment || row.category.name,
        amount: decimal(row.amount).mul(row.type === 'INCOME' ? 1 : -1),
      }));
      for (const row of [...exchanges, ...sharedExchanges]) {
        movements.push(
          { id: row.id, date: row.date, currency: 'ARS', amount: decimal(row.arsAmount).neg(), description: 'Cambio de moneda' },
          { id: row.id, date: row.date, currency: 'USD', amount: decimal(row.usdAmount), description: 'Cambio de moneda' },
        );
      }
      const allAccounts = [...accounts, ...sharedAccounts];
      const breakdown = positionBreakdown(
        allAccounts.filter(account => account.accountType !== 'INVESTMENT'),
        new Map([...current, ...sharedCurrent]),
      );
      const cardBalances = positionBreakdown(
        allAccounts.filter(account => account.accountType === 'CREDIT'),
        new Map([...recorded, ...sharedRecorded]),
      );
      for (const currency of ['ARS', 'USD']) {
        breakdown[currency].registeredCardDebt = cardBalances[currency].creditDebt;
      }
      const accountTotals = sumAccountBalances([...recorded.values(), ...sharedRecorded.values()]);
      return {
        breakdown,
        accountTotals,
        ...liquiditySeries(today, initial, movements.sort((a, b) => a.date - b.date)),
        accountCount: regularIds.length + sharedRegularIds.length,
      };
    }, { isolationLevel: 'RepeatableRead' });

    res.json(result);
  } catch (error) { next(error); }
}

module.exports = { getLiquidity };
