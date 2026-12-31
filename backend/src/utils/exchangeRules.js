const { validateBalanceChanges } = require('./balanceChanges');
const { decimal, money } = require('./decimal');

async function prepareExchange(prisma, account, body, shared) {
  if (account.accountType === 'CREDIT') return { error: 'No podés comprar divisas con una tarjeta de crédito' };
  const usdAmount = Number(body.usdAmount), rate = Number(body.rate);
  if (!Number.isFinite(usdAmount) || usdAmount === 0 || !Number.isFinite(rate) || rate <= 0) return { error: 'Monto USD o cotización inválidos' };
  if (body.date && !Number.isFinite(new Date(body.date).getTime())) return { error: 'Fecha inválida' };
  const arsAmount = money(decimal(usdAmount).mul(rate));
  if (arsAmount === 0 || Math.abs(arsAmount) >= 1e10) return { error: 'El importe en pesos está fuera del rango admitido' };
  const source = shared ? { sharedAccountId: account.id } : { accountId: account.id };
  const error = await validateBalanceChanges(prisma, [
    { ...source, currency: 'ARS', delta: -arsAmount },
    { ...source, currency: 'USD', delta: usdAmount },
  ]);
  return error || { usdAmount, rate, arsAmount };
}
module.exports = { prepareExchange };
