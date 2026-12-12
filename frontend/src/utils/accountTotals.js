export function sumAccountBalances(accounts) {
  const cents = accounts.reduce((sum, account) => ({
    ars: sum.ars + Math.round(Number(account.currentBalance || 0) * 100),
    usd: sum.usd + Math.round(Number(account.currentBalanceUSD || 0) * 100),
  }), { ars: 0, usd: 0 });

  return { ars: cents.ars / 100, usd: cents.usd / 100 };
}
