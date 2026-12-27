const {decimal,money}=require('./decimal');
const { calcBalances } = require('./balances');

// Validate the final state, including unchanged fields in a partial update.
async function validateAccounts(prisma, userId, state, previous = null) {
  if (!['ARS', 'USD'].includes(state.currency)) return { error: 'Moneda inválida' };
  if (state.accountId && state.sharedAccountId) return { error: 'Seleccioná una sola cuenta' };
  if (!Number.isFinite(Number(state.amount)) || Number(state.amount) <= 0) return { error: 'Monto debe ser mayor a 0' };
  const include = {
    transactions: { select: { type: true, amount: true, currency: true } },
    exchangesFrom: { select: { usdAmount: true, arsAmount: true } },
  };
  let account;
  if (state.accountId) {
    account = await prisma.account.findFirst({ where: { id: state.accountId, userId }, include });
    if (!account) return { error: 'Cuenta inválida' };
  } else if (state.sharedAccountId) {
    account = await prisma.sharedAccount.findFirst({
      where: { id: state.sharedAccountId, OR: [{ userAId: userId }, { userBId: userId }] }, include,
    });
    if (!account) return { error: 'Cuenta compartida inválida' };
  }
  // Keep legacy transactions without accounts editable.
  if (!account) return previous&&(previous.accountId||previous.sharedAccountId)?{error:'Cuenta requerida'}:null;
  if(state.plan&&account.accountType!=='CREDIT')return {error:'Las cuotas requieren tarjeta de crédito'};
  if(state.paymentType && state.confirm!==true && (account.accountType==='CREDIT')!==(state.paymentType==='CREDITO'))return {error:'Revisá el medio de pago de la cuenta',code:'REVIEW'};
  if (account.accountType === 'CREDIT' && state.type === 'INCOME' && state.isReimbursement === true) {
    if (!state.originalId||typeof state.originalId!=='string')return {error:'En tarjeta vinculá el reintegro con el consumo original'};
    const source=await prisma.transaction.findFirst({where:{userId,id:state.originalId,type:'EXPENSE',transferId:null,accountId:state.accountId||null,sharedAccountId:state.sharedAccountId||null}});
    if(!source)return {error:'El reintegro debe corresponder a esta tarjeta'};
  }
  if (state.type === 'EXPENSE' && account.accountType !== 'CREDIT') {
    const balances = calcBalances(account);
    let available = state.currency === 'USD' ? balances.currentBalanceUSD : balances.currentBalance;
    const sameAccount = previous && (state.accountId
      ? state.accountId === previous.accountId
      : state.sharedAccountId === previous.sharedAccountId);
    if (sameAccount && state.currency === previous.currency) {
      available=money(decimal(available).minus(decimal(previous.amount).mul(previous.type==='INCOME'?1:-1)));
    }
    // Compare cents to avoid binary floating point errors at an exact boundary.
    if (decimal(available).lt(state.amount)) {
      return { error: `Saldo insuficiente en "${account.name}"`, code: 'INSUFFICIENT_BALANCE', currentBalance: available, currency: state.currency };
    }
  }
  return null;
}

async function isDerived(prisma, transaction) {
  if (transaction.transferId) return true;
  return Boolean(await prisma.investmentOperation.findFirst({ where: { gainTransactionId: transaction.id }, select: { id: true } }));
}

module.exports = { validateAccounts, isDerived };
