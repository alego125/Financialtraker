import { createContext, useContext } from 'react';
export const Daily = createContext(null);
export const useDaily = () => useContext(Daily);
export const today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
export function nextDue(day, month = today().slice(0, 7)) {
  const [y, m] = month.split('-').map(Number);
  return month + '-' + String(Math.min(day, new Date(Date.UTC(y, m, 0)).getUTCDate())).padStart(2, '0');
}
export function copyFields(t) {
  const { type, amount, currency, categoryId, accountId, sharedAccountId, comment, paymentType } = t;
  const { plan, rate, origin, ...meta } = t.meta || {};
  return {
    type,
    amount,
    categoryId,
    currency,
    accountId: accountId || '',
    sharedAccountId: sharedAccountId || '',
    comment: comment || '',
    paymentType: paymentType || '',
    meta,
    date: today(),
  };
}
