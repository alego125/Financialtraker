export const isCard = account => account?.accountType === 'CREDIT';

export function compatibleAccount(account, { type, paymentType }) {
  if (!account) return false;
  if (type === 'INCOME') return !isCard(account);
  return !paymentType || isCard(account) === (paymentType === 'CREDITO');
}

// An old unassigned entry can stay unassigned. New movements and card
// purchases always need an account, as do edits of assigned entries.
export function canKeepUnassigned(transaction, form) {
  return !!transaction && !transaction.accountId && !transaction.sharedAccountId
    && !form.accountId && !form.sharedAccountId && form.paymentType !== 'CREDITO';
}
