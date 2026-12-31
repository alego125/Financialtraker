const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { response } = require('./helpers.cjs');
const url = new URL(process.env.TEST_DATABASE_URL || 'postgresql://invalid/disabled');
if (!['127.0.0.1', 'localhost'].includes(url.hostname) || !/^\/fintrack_integrity_test(?:_[a-z0-9]+)*$/.test(url.pathname)) {
  throw new Error('TEST_DATABASE_URL must name an isolated local fintrack_integrity_test database');
}
process.env.DATABASE_URL = process.env.DIRECT_URL = url.href;
const db = require('../src/utils/prisma');
const transfers = require('../src/controllers/transfers.controller');
const transactions = require('../src/controllers/transactions.controller');
const categories = require('../src/controllers/categories.controller');
const investments = require('../src/controllers/investment.controller');
const personal = require('../src/controllers/accounts.controller');
const shared = require('../src/controllers/sharedAccounts.controller');
const { getAccountBalances } = require('../src/utils/accountBalances');

const date = '2026-06-03';
const users = [];
let userId, category;
test.before(async () => {
  for (let i = 0; i < 3; i++) {
    const user = await db.user.create({ data: { name: 'Ledger', email: randomUUID() + '@test.invalid', passwordHash: 'disabled' } });
    users.push(user.id);
  }
  userId = users[0];
  category = await db.category.create({ data: { userId, name: 'Gasto', type: 'EXPENSE' } });
});
test.after(async () => {
  try { await db.user.deleteMany({ where: { id: { in: users } } }); }
  finally { await db.$disconnect(); }
});
async function call(handler, body, id) {
  const res = response();
  await handler({ userId, body, params: { id } }, res, err => {
    if (!err.status) throw err;
    res.status(err.status).json({ error: err.message });
  });
  return res;
}
const account = (data = {}) => db.account.create({ data: { name: randomUUID(), userId, ...data } });
const joint = (data = {}) => db.sharedAccount.create({ data: { name: randomUUID(), userAId: userId, userBId: users[1], ...data } });
const expense = { type: 'EXPENSE', amount: 10, date };

test('card payments reject ambiguous sources and destinations without touching another household', async () => {
  const bank = await account({ initialBalance: 100 });
  const card = await account({ accountType: 'CREDIT' });
  const other = await joint({ userAId: users[2] });
  const payment = { sourceAccountId: bank.id, creditAccountId: card.id, amount: 50, date };
  for (const extra of [{ sourceSharedAccountId: other.id }, { creditSharedAccountId: other.id }, { currency: 'EUR' }]) {
    assert.equal((await call(transfers.payCreditCard, { ...payment, ...extra })).statusCode, 400);
  }
  assert.equal(await db.transaction.count({ where: { sharedAccountId: other.id } }), 0);
  assert.equal(await db.transfer.count({ where: { fromAccountId: bank.id } }), 0);
  assert.equal((await call(transfers.payCreditCard, payment)).statusCode, 201);
  const balances = await getAccountBalances(db, [bank.id, card.id]);
  assert.equal(balances.get(bank.id).currentBalance, 50);
  assert.equal(balances.get(card.id).currentBalance, 50);
});

test('transfer edits reject a shared self-transfer and preserve USD when no currency is supplied', async () => {
  const bank = await account({ initialBalanceUSD: 10 });
  const target = await joint();
  const body = { fromAccountId: bank.id, toSharedAccountId: target.id, amount: 5, date };
  const transfer = await call(transfers.create, { ...body, currency: 'USD' });
  assert.equal(transfer.statusCode, 201);
  const same = { ...body, fromAccountId: null, fromSharedAccountId: target.id };
  assert.equal((await call(transfers.fullUpdate, same, transfer.body.id)).statusCode, 400);
  const edited = await call(transfers.fullUpdate, { ...body, amount: 6 }, transfer.body.id);
  assert.equal(edited.statusCode, 200);
  assert.equal(edited.body.currency, 'USD');
  assert.equal(await db.transaction.count({ where: { transferId: transfer.body.id, currency: 'USD', amount: 6 } }), 2);
});

for (const [name, controller, create, sharedFlag] of [['personal', personal, account, false], ['shared', shared, joint, true]]) {
  test(name + ' account preserves spent funds and credit rules on edit', async () => {
    const a = await create({ initialBalance: 20, initialBalanceUSD: 10 });
    const source = sharedFlag ? { sharedAccountId: a.id } : { accountId: a.id };
    for (const currency of ['ARS', 'USD']) {
      assert.equal((await call(transactions.create, { ...expense, confirm: true, categoryId: category.id, ...source, currency })).statusCode, 201);
    }
    for (const patch of [{ initialBalance: 9.99 }, { initialBalanceUSD: 9.99 }, { accountType: 'CREDIT' }]) {
      assert.equal((await call(controller.update, patch, a.id)).statusCode, 400);
    }
    assert.equal((await call(controller.update, { initialBalance: 10 }, a.id)).statusCode, 200);
    const balances = await getAccountBalances(db, [a.id], sharedFlag);
    assert.deepEqual(balances.get(a.id), { currentBalance: 0, currentBalanceUSD: 0 });
  });
  test(name + ' FX rounds once, checks the rounded amount and protects exchange history', async () => {
    const a = await create({ initialBalance: 1.01 });
    const exchange = { usdAmount: 1, rate: 1.005, date };
    const result = await call(controller.exchange, exchange, a.id);
    assert.equal(result.statusCode, 201);
    assert.equal(Number(result.body.arsAmount), 1.01);
    assert.equal((await call(controller.remove, {}, a.id)).statusCode, 400);
    const balances = await getAccountBalances(db, [a.id], sharedFlag);
    assert.deepEqual(balances.get(a.id), { currentBalance: 0, currentBalanceUSD: 1 });
    const short = await create({ initialBalance: 1 });
    assert.equal((await call(controller.exchange, exchange, short.id)).statusCode, 400);
    const card = await create({ accountType: 'CREDIT' });
    assert.equal((await call(controller.exchange, exchange, card.id)).statusCode, 400);
  });
}
test('operations cannot reinterpret USD prices as ARS, use a card or lose their account on deletion', async () => {
  const bank = await account({ accountType: 'INVESTMENT' });
  const card = await account({ accountType: 'CREDIT' });
  const buy = { type: 'BUY', assetName: randomUUID(), currency: 'USD', accountId: bank.id, quantity: 1, unitPrice: 1, date };
  const saved = await call(investments.createOperation, buy);
  assert.equal(saved.statusCode, 201);
  assert.equal((await call(investments.createOperation, { ...buy, currency: 'ARS' })).statusCode, 400);
  assert.equal((await call(investments.createOperation, { ...buy, accountId: card.id })).statusCode, 400);
  assert.equal((await call(investments.updateOperation, { accountId: card.id }, saved.body.id)).statusCode, 400);
  assert.equal((await call(personal.remove, {}, bank.id)).statusCode, 400);
  assert.equal((await db.investmentOperation.findUnique({ where: { id: saved.body.id } })).accountId, bank.id);
});
test('category type must agree with manual movements, including partial edits', async () => {
  const a = await account({ initialBalance: 20 });
  const body = { ...expense, categoryId: category.id, accountId: a.id };
  const saved = await call(transactions.create, body);
  assert.equal(saved.statusCode, 201);
  assert.equal((await call(transactions.create, { ...body, type: 'INCOME' })).statusCode, 400);
  assert.equal((await call(transactions.update, { type: 'INCOME' }, saved.body.id)).statusCode, 400);
  assert.equal((await call(categories.update, { type: 'INCOME' }, category.id)).statusCode, 409);
  const income = await db.category.create({ data: { userId, name: 'Ingreso', type: 'INCOME' } });
  const patch = { categoryId: income.id, type: 'INCOME' };
  assert.equal((await call(transactions.update, { ...patch, isReimbursement: 'false' }, saved.body.id)).statusCode, 400);
  const edited = await call(transactions.update, { ...patch, isReimbursement: false }, saved.body.id);
  assert.equal(edited.statusCode, 200);
  assert.equal(edited.body.isReimbursement, false);
});

test('manual movements require an account, but legacy unassigned rows remain editable', async () => {
  const a = await account({ initialBalance: 20 });
  const body = { ...expense, categoryId: category.id };
  assert.equal((await call(transactions.create, body)).statusCode, 400);
  const saved = await call(transactions.create, { ...body, accountId: a.id });
  assert.equal((await call(transactions.update, { accountId: null }, saved.body.id)).statusCode, 400);
  const legacy = await db.transaction.create({ data: { ...body, userId, date: new Date(date) } });
  assert.equal((await call(transactions.update, { comment: 'Revisado' }, legacy.id)).statusCode, 200);
  assert.equal((await call(transactions.update, { accountId: a.id }, legacy.id)).statusCode, 200);
});

test('ledger dates reject invalid calendar days and accept ISO dates returned by the API', async () => {
  const a = await account({ initialBalance: 100 });
  const b = await account();
  const impossible = '2026-02-30';
  const body = { ...expense, accountId: a.id, categoryId: category.id };
  assert.equal((await call(transactions.create, { ...body, date: impossible })).statusCode, 400);
  const result = await call(transactions.create, { ...body, date: date + 'T12:00:00.000Z' });
  assert.equal(result.statusCode, 201);
  assert.equal(result.body.date.toISOString().slice(0, 10), date);
  const transfer = await call(transfers.create, { fromAccountId: a.id, toAccountId: b.id, amount: 1, date });
  assert.equal((await call(transfers.update, { date: impossible }, transfer.body.id)).statusCode, 400);
  assert.equal((await call(transfers.update, { date: transfer.body.date.toISOString() }, transfer.body.id)).statusCode, 200);
  assert.equal((await call(personal.exchange, { usdAmount: 1, rate: 1, date: impossible }, a.id)).statusCode, 400);
  assert.equal((await call(investments.createOperation, { type: 'BUY', assetName: randomUUID(), quantity: 1, unitPrice: 1, date: impossible })).statusCode, 400);
});
