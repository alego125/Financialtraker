const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const url = new URL(process.env.TEST_DATABASE_URL || 'postgresql://invalid/disabled');
if (!['127.0.0.1', 'localhost'].includes(url.hostname) || !/^\/fintrack_integrity_test(?:_[a-z0-9]+)*$/.test(url.pathname)) {
  throw new Error('TEST_DATABASE_URL must name an isolated local fintrack_integrity_test database');
}
process.env.DATABASE_URL = url.href;
process.env.DIRECT_URL = url.href;
const prisma = require('../src/utils/prisma');
const transactions = require('../src/controllers/transactions.controller');
const transfers = require('../src/controllers/transfers.controller');
const accounts = require('../src/controllers/accounts.controller');
const investments = require('../src/controllers/investment.controller');
const { financialMutation } = require('../src/utils/financialMutation');
const { calcBalances } = require('../src/utils/balances');
const { response, next } = require('./helpers.cjs');

let user, category;
test.before(async () => {
  user = await prisma.user.create({ data: { email: `${randomUUID()}@test.invalid`, name: 'Integration', passwordHash: 'not-a-real-login' } });
  category = await prisma.category.create({ data: { userId: user.id, name: 'Test', type: 'EXPENSE' } });
});
test.after(async () => { try { if (user) await prisma.user.delete({ where: { id: user.id } }); } finally { await prisma.$disconnect(); } });
const account = balance => prisma.account.create({ data: { userId: user.id, name: randomUUID(), initialBalance: balance } });
async function call(handler, body, id) {
  const res = response();
  await handler({ userId: user.id, body, params: { id } }, res, error => {
    if (error.status) res.status(error.status).json({ error: error.message });
    else next(error);
  });
  return res;
}
const expense = (id, amount) => ({ accountId: id, amount, type: 'EXPENSE', currency: 'ARS', categoryId: category.id, date: '2026-10-18' });
const transfer = (from, to, amount) => ({ fromAccountId: from.id, toAccountId: to.id, amount, currency: 'ARS', date: '2026-10-18' });
async function balances(id) {
  return calcBalances(await prisma.account.findUnique({ where: { id }, include: { transactions: true, exchangesFrom: true } }));
}

test('PostgreSQL: two simultaneous expenses cannot both spend the same funds', async () => {
  for (let round = 0; round < 5; round++) {
    const a = await account(100);
    const results = await Promise.all([call(transactions.create, expense(a.id, 80)), call(transactions.create, expense(a.id, 80))]);
    assert.equal(results.filter(r => r.statusCode === 201).length, 1);
    assert.equal(results.filter(r => r.statusCode === 400).length, 1, JSON.stringify(results.map(r => [r.statusCode,r.body.code,r.body.error])));
    assert.equal((await balances(a.id)).currentBalance, 20);
  }
});

test('PostgreSQL: investment purchases debit the selected currency and reject overspending on create and edit', async () => {
  const a = await prisma.account.create({ data: { userId: user.id, name: randomUUID(), accountType: 'INVESTMENT', initialBalance: 100, initialBalanceUSD: 50 } });
  for (const [currency, initial] of [['ARS', 100], ['USD', 50]]) {
    const body = { ...expense(a.id, 20), currency };
    const created = await call(transactions.create, body);
    assert.equal(created.statusCode, 201);
    const balanceKey = currency === 'ARS' ? 'currentBalance' : 'currentBalanceUSD';
    assert.equal((await balances(a.id))[balanceKey], initial - 20);
    const rejected = await call(transactions.create, { ...body, amount: initial });
    assert.equal(rejected.statusCode, 400);
    assert.equal(rejected.body.code, 'INSUFFICIENT_BALANCE');
    const edited = await call(transactions.update, { amount: 30 }, created.body.id);
    assert.equal(edited.statusCode, 200);
    assert.equal((await balances(a.id))[balanceKey], initial - 30);
    const rejectedEdit = await call(transactions.update, { amount: initial + 1 }, created.body.id);
    assert.equal(rejectedEdit.statusCode, 400);
    assert.equal((await balances(a.id))[balanceKey], initial - 30);
    const removed = await call(transactions.remove, {}, created.body.id);
    assert.equal(removed.statusCode, 200);
    assert.equal((await balances(a.id))[balanceKey], initial);
  }
});

test('PostgreSQL: simultaneous transfer and expense share the same funds constraint', async () => {
  const a = await account(100), b = await account(0);
  const results = await Promise.all([call(transfers.create, transfer(a, b, 80)), call(transactions.create, expense(a.id, 80))]);
  assert.equal(results.filter(r => r.statusCode === 201).length, 1);
  assert.equal((await balances(a.id)).currentBalance, 20);
});

test('PostgreSQL: a transfer edit checks funds and rolls back without losing either leg', async () => {
  const a = await account(100), b = await account(0);
  const created = await call(transfers.create, transfer(a, b, 80));
  const edited = await call(transfers.fullUpdate, transfer(a, b, 101), created.body.id);
  assert.equal(edited.statusCode, 400);
  assert.equal((await balances(a.id)).currentBalance, 20);
  assert.equal((await balances(b.id)).currentBalance, 80);
  assert.equal(await prisma.transaction.count({ where: { transferId: created.body.id } }), 2);
});

test('PostgreSQL: cancellation cannot take already spent funds from the recipient', async () => {
  const a = await account(100), b = await account(0);
  const created = await call(transfers.create, transfer(a, b, 80));
  await call(transactions.create, expense(b.id, 70));
  const cancelled = await call(transfers.cancel, {}, created.body.id);
  assert.equal(cancelled.statusCode, 400);
  assert.equal((await balances(a.id)).currentBalance, 20);
  assert.equal((await balances(b.id)).currentBalance, 10);
});

test('PostgreSQL: currency purchase cannot spend unavailable ARS', async () => {
  const a = await account(100);
  const result = await call(accounts.exchange, { usdAmount: 2, rate: 100 }, a.id);
  assert.equal(result.statusCode, 400);
  assert.equal(await prisma.currencyExchange.count({ where: { accountId: a.id } }), 0);
});

test('PostgreSQL: failure after a write rolls back the entire mutation and emits no success', async () => {
  const a = await account(100); let error;
  const handler = financialMutation(prisma, async (_req, res, _next, tx) => {
    await tx.transaction.create({ data: { ...expense(a.id, 20), userId: user.id, date: new Date('2026-10-18') } });
    res.status(201).json({ ok: true });
    throw new Error('injected failure after write');
  });
  const res = response();
  await handler({}, res, e => { error = e; });
  assert.match(error.message, /injected failure/); assert.equal(res.body, undefined);
  assert.equal((await balances(a.id)).currentBalance, 100);
  assert.equal(await prisma.transaction.count({ where: { accountId: a.id } }), 0);
});

test('PostgreSQL: core repair can run again without losing existing data', async () => {
  const a = await account(123.45);
  const migration = path.resolve(__dirname, '../prisma/migrations/20260701000000_restore_core_ledger/migration.sql');
  const psqlUrl = new URL(url.href);
  psqlUrl.searchParams.delete('schema'); // Prisma-only parameter; libpq rejects it.
  const result = spawnSync(process.env.TEST_PSQL_BIN || 'psql', ['-X', '-v', 'ON_ERROR_STOP=1', '-d', psqlUrl.href, '-f', migration], { encoding: 'utf8' });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr);
  assert.equal((await balances(a.id)).currentBalance, 123.45);
  assert.equal((await prisma.user.findUnique({ where: { id: user.id } })).email, user.email);
});

async function buy(quantity = '1', unitPrice = '10', currency = 'ARS') {
  const a = await account(100);
  const asset = await call(investments.createAsset, { name: randomUUID(), currency, referencePrice: unitPrice });
  const result = await call(investments.createOperation, { assetId: asset.body.id, accountId: a.id, type: 'BUY', quantity, unitPrice, date: '2026-10-01' });
  assert.equal(result.statusCode, 201);
  return { account: a, asset: asset.body, buy: result.body };
}
const sale = (f, quantity = '1', unitPrice = '20') => ({ assetId: f.asset.id, accountId: f.account.id, type: 'SELL', quantity, unitPrice, date: '2026-10-02' });

test('PostgreSQL: a six-decimal holding is retained and a one-millionth oversell is rejected', async () => {
  const f = await buy('0.004', '1000', 'USD');
  const board = await call(investments.getBoard, {});
  const position = board.body.find(p => p.assetId === f.asset.id);
  assert.equal(position.quantity, 0.004); assert.equal(position.currentValue, 4);
  const sold = await call(investments.createOperation, sale(f, '0.004001', '1000'));
  assert.equal(sold.statusCode, 400);
  assert.equal(await prisma.investmentOperation.count({ where: { assetId: f.asset.id } }), 1);
});

test('PostgreSQL: simultaneous sales cannot sell the same holding twice', async () => {
  const f = await buy();
  const results = await Promise.all([call(investments.createOperation, sale(f)), call(investments.createOperation, sale(f))]);
  assert.equal(results.filter(r => r.statusCode === 201).length, 1);
  assert.equal(results.filter(r => r.statusCode === 400).length, 1);
  assert.equal(await prisma.investmentOperation.count({ where: { assetId: f.asset.id, type: 'SELL' } }), 1);
  assert.equal((await balances(f.account.id)).currentBalance, 110);
});

test('PostgreSQL: editing the date of a sale synchronizes the gain even if its amount is unchanged', async () => {
  const f = await buy(); const sold = await call(investments.createOperation, sale(f));
  const edited = await call(investments.updateOperation, { date: '2026-10-03' }, sold.body.id);
  assert.equal(edited.statusCode, 200);
  const movement = await prisma.transaction.findUnique({ where: { id: edited.body.gainTransactionId } });
  assert.equal(movement.date.toISOString().slice(0, 10), '2026-10-03'); assert.equal(Number(movement.amount), 10);
});

test('PostgreSQL: a missing result movement is recreated without changing the computed gain', async () => {
  const f = await buy(); const sold = await call(investments.createOperation, sale(f));
  await prisma.transaction.delete({ where: { id: sold.body.gainTransactionId } });
  const edited = await call(investments.updateOperation, { notes: 'repair missing link' }, sold.body.id);
  assert.equal(edited.statusCode, 200); assert.notEqual(edited.body.gainTransactionId, sold.body.gainTransactionId);
  assert.equal((await balances(f.account.id)).currentBalance, 110);
});

test('PostgreSQL: deleting a sale whose gain was spent is rejected without changing its history', async () => {
  const f = await buy(); const sold = await call(investments.createOperation, sale(f));
  await call(transactions.create, expense(f.account.id, 110));
  const removed = await call(investments.deleteOperation, {}, sold.body.id);
  assert.equal(removed.statusCode, 400);
  assert.ok(await prisma.investmentOperation.findUnique({ where: { id: sold.body.id } }));
  assert.ok(await prisma.transaction.findUnique({ where: { id: sold.body.gainTransactionId } }));
  assert.equal((await balances(f.account.id)).currentBalance, 0);
});

test('PostgreSQL: failure to persist a sale result rolls back the sale itself', async () => {
  const f = await buy();
  await prisma.$executeRawUnsafe(`CREATE FUNCTION test_fail_investment_gain() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."userId" = '${user.id}' AND NEW."comment" LIKE 'Resultado venta%' THEN RAISE EXCEPTION 'injected gain failure'; END IF; RETURN NEW; END $$`);
  await prisma.$executeRawUnsafe('CREATE TRIGGER test_fail_gain BEFORE INSERT ON "Transaction" FOR EACH ROW EXECUTE FUNCTION test_fail_investment_gain()');
  try {
    await assert.rejects(call(investments.createOperation, sale(f)), /injected gain failure/);
    assert.equal(await prisma.investmentOperation.count({ where: { assetId: f.asset.id, type: 'SELL' } }), 0);
    assert.equal((await balances(f.account.id)).currentBalance, 100);
  } finally {
    await prisma.$executeRawUnsafe('DROP TRIGGER test_fail_gain ON "Transaction"');
    await prisma.$executeRawUnsafe('DROP FUNCTION test_fail_investment_gain()');
  }
});

test('PostgreSQL: prices and quantities with excess decimals are rejected before persistence', async () => {
  const f = await buy();
  for (const body of [sale(f, '0.0000001'), sale(f, '1', '10.00001')]) {
    const result = await call(investments.createOperation, body); assert.equal(result.statusCode, 400);
  }
  assert.equal(await prisma.investmentOperation.count({ where: { assetId: f.asset.id } }), 1);
});

test('PostgreSQL: editing an earlier buy recalculates later realized gains', async () => {
  const f = await buy(); const sold = await call(investments.createOperation, sale(f));
  const edited = await call(investments.updateOperation, { unitPrice: '15' }, f.buy.id);
  assert.equal(edited.statusCode, 200);
  const operation = await prisma.investmentOperation.findUnique({ where: { id: sold.body.id } });
  assert.equal(Number(operation.realizedGain), 5);
  assert.equal((await balances(f.account.id)).currentBalance, 105);
  const invalidEdit = await call(investments.updateOperation, { quantity: '0.5' }, f.buy.id);
  assert.equal(invalidEdit.statusCode, 400);
  assert.equal(Number((await prisma.investmentOperation.findUnique({ where: { id: f.buy.id } })).quantity), 1);
});

test('PostgreSQL: moving a sale to another funded holding moves its gain exactly once', async () => {
  const f = await buy(), other = await account(100);
  await call(investments.createOperation, { ...sale(f), type: 'BUY', accountId: other.id, date: '2026-10-01', unitPrice: '10' });
  const sold = await call(investments.createOperation, sale(f));
  const moved = await call(investments.updateOperation, { accountId: other.id }, sold.body.id);
  assert.equal(moved.statusCode, 200);
  assert.equal((await balances(f.account.id)).currentBalance, 100);
  assert.equal((await balances(other.id)).currentBalance, 110);
  assert.equal(await prisma.transaction.count({ where: { accountId: f.account.id } }), 0);
  const linked = await prisma.transaction.findUnique({ where: { id: moved.body.gainTransactionId } });
  assert.equal(linked.accountId, other.id); assert.equal(Number(linked.amount), 10);
});

test('PostgreSQL: deleting a historical sale validates its net effect including later recalculations', async () => {
  const f = await buy('2', '10');
  await prisma.account.update({ where: { id: f.account.id }, data: { initialBalance: 0 } });
  const first = await call(investments.createOperation, sale(f, '1', '20'));
  await call(investments.createOperation, { ...sale(f, '1', '30'), type: 'BUY', date: '2026-10-03' });
  const second = await call(investments.createOperation, { ...sale(f, '2', '30'), date: '2026-10-04' });
  await call(transactions.create, expense(f.account.id, 26));
  assert.equal((await balances(f.account.id)).currentBalance, 4);
  const removed = await call(investments.deleteOperation, {}, first.body.id);
  assert.equal(removed.statusCode, 204);
  assert.equal((await balances(f.account.id)).currentBalance, 0.67);
  const later = await prisma.investmentOperation.findUnique({ where: { id: second.body.id } });
  assert.equal(Number(later.realizedGain), 26.67);
});

const { getAccountBalances } = require('../src/utils/accountBalances');
const { accountBalanceSeries } = require('../src/utils/accountHistory');
test('PostgreSQL: balance SQL includes both currencies/exchanges and uses an exclusive opening cutoff', async () => {
  const a = await prisma.account.create({data:{userId:user.id,name:randomUUID(),initialBalance:100,initialBalanceUSD:2,createdAt:new Date('2026-09-01')}});
  const tx = (type,amount,date) => ({userId:user.id,accountId:a.id,categoryId:category.id,type,amount,date:new Date(date),currency:'ARS'});
  await prisma.transaction.createMany({data:[tx('EXPENSE','10','2026-09-15'),tx('INCOME','0.10','2026-10-01'),tx('INCOME','0.20','2026-10-02'),tx('EXPENSE','5','2026-11-01')]});
  await prisma.currencyExchange.create({data:{userId:user.id,accountId:a.id,date:new Date('2026-10-03'),usdAmount:1,arsAmount:20,rate:20}});
  const current = await getAccountBalances(prisma,[a.id]);
  assert.deepEqual(current.get(a.id),{currentBalance:65.3,currentBalanceUSD:3});
  const opening = await getAccountBalances(prisma,[a.id],false,{at:new Date('2026-10-01')});
  assert.deepEqual(opening.get(a.id),{currentBalance:90,currentBalanceUSD:2});
  const series = await accountBalanceSeries(prisma,[a],['2026-09','2026-10']);
  assert.deepEqual(series.map(row=>[row.month,row.balance,row.balanceUSD]),[['2026-09',90,2],['2026-10',70.3,3]]);
});
test('PostgreSQL: shared balance SQL sums both owners and shared exchange rows without binary drift', async () => {
  const other=await prisma.user.create({data:{email:`${randomUUID()}@test.invalid`,name:'Other',passwordHash:'not-a-login'}});
  try {
    const a=await prisma.sharedAccount.create({data:{name:randomUUID(),userAId:user.id,userBId:other.id,initialBalance:50,initialBalanceUSD:1}});
    await prisma.transaction.createMany({data:[user.id,other.id].map((userId,index)=>({userId,sharedAccountId:a.id,categoryId:category.id,type:'EXPENSE',currency:'ARS',amount:index?'0.20':'0.10',date:new Date('2026-10-01')}))});
    await prisma.sharedAccountExchange.create({data:{userId:user.id,sharedAccountId:a.id,date:new Date('2026-10-02'),usdAmount:1,arsAmount:10,rate:10}});
    assert.deepEqual((await getAccountBalances(prisma,[a.id],true)).get(a.id),{currentBalance:39.7,currentBalanceUSD:2});
    assert.deepEqual((await getAccountBalances(prisma,[a.id],true,{at:new Date('2026-10-01')})).get(a.id),{currentBalance:50,currentBalanceUSD:1});
  } finally {await prisma.user.delete({where:{id:other.id}});}
});
test('PostgreSQL: analysis SQL series accepts shared report filters and keeps currency totals separate',async()=>{
  const a=await account(100);
  await prisma.transaction.createMany({data:[
    {userId:user.id,accountId:a.id,categoryId:category.id,type:'EXPENSE',currency:'ARS',amount:'0.10',date:new Date('2026-10-03'),paymentType:'EFECTIVO',comment:'literal 10% item'},
    {userId:user.id,accountId:a.id,categoryId:category.id,type:'EXPENSE',currency:'USD',amount:'0.20',date:new Date('2026-10-04'),paymentType:'EFECTIVO',comment:'literal 10% item'},
    {userId:user.id,accountId:a.id,categoryId:category.id,type:'EXPENSE',currency:'ARS',amount:'1.00',date:new Date('2026-10-05'),paymentType:'EFECTIVO',comment:'literal 100 item'},
  ]});
  const {computeUserAnalysis}=require('../src/controllers/analysis.controller');
  const result=await computeUserAnalysis(user.id,{month:'2026-10',accountIds:a.id,categoryIds:category.id,paymentType:'EFECTIVO',comment:'10%',amountMax:'0.50',type:'EXPENSE'},'mine');
  assert.equal(result.kpis.expense,0.1);assert.equal(result.kpis.expenseUSD,0.2);
  const month=result.monthlySeries.find(row=>row.month==='2026-10');
  assert.equal(month.expense,0.1);assert.equal(month.expenseUSD,0.2);
  assert.equal(result.recentActivity.length,2);
});

test('PostgreSQL: payments credit the card and appear in its account movements', async () => {
  const source = await account(300);
  const card = await prisma.account.create({
    data: { userId: user.id, name: randomUUID(), accountType: 'CREDIT', initialBalance: -200 },
  });
  const payment = await call(transfers.create, transfer(source, card, 80));
  assert.equal(payment.statusCode, 201);
  assert.equal((await balances(source.id)).currentBalance, 220);
  assert.equal((await balances(card.id)).currentBalance, -120);

  const details = response();
  await transactions.list({
    userId: user.id, query: { accountId: card.id, includeTransfers: 'true' },
  }, details, next);
  assert.equal(details.body.data.length, 1);
  assert.equal(details.body.data[0].type, 'INCOME');
  assert.equal(details.body.data[0].transferId, payment.body.id);
  const report = response();
  await transactions.list({ userId: user.id, query: { accountId: card.id } }, report, next);
  assert.equal(report.body.data.length, 0);

  const rejected = await call(transfers.payCreditCard, {
    sourceAccountId: source.id, creditAccountId: card.id, amount: 500, currency: 'ARS',
  });
  assert.equal(rejected.statusCode, 400);
  assert.equal((await balances(source.id)).currentBalance, 220);
  assert.equal((await balances(card.id)).currentBalance, -120);
});

test('PostgreSQL: dedicated card payments credit a shared card in the selected currency', async () => {
  const partner = await prisma.user.create({
    data: { email: `${randomUUID()}@test.invalid`, name: 'Payment partner', passwordHash: 'not-a-real-login' },
  });
  try {
    const card = await prisma.sharedAccount.create({
      data: { name: randomUUID(), accountType: 'CREDIT', userAId: partner.id, userBId: user.id,
        initialBalance: -120, initialBalanceUSD: -100 },
    });
    const source = await prisma.account.create({
      data: { userId: user.id, name: randomUUID(), initialBalance: 300, initialBalanceUSD: 80 },
    });
    const payment = await call(transfers.payCreditCard, {
      sourceAccountId: source.id, creditSharedAccountId: card.id, amount: 60, currency: 'USD',
    });
    assert.equal(payment.statusCode, 201);
    assert.equal((await balances(source.id)).currentBalanceUSD, 20);
    assert.deepEqual(calcBalances(await prisma.sharedAccount.findUnique({
      where: { id: card.id }, include: { transactions: true, exchangesFrom: true },
    })), { currentBalance: -120, currentBalanceUSD: -40 });
    const movements = await prisma.transaction.findMany({ where: { transferId: payment.body.id } });
    assert.equal(movements.length, 2);
    assert.equal(movements.find(movement => movement.type === 'INCOME').sharedAccountId, card.id);
  } finally {
    await prisma.user.delete({ where: { id: partner.id } });
  }
});

test('couple catalog preserves IDs, filters both ledgers and stops syncing on unlink', async () => {
  const categories = require('../src/controllers/categories.controller');
  const { getSharedDashboard } = require('../src/controllers/dashboard.controller');
  const { getAnalysis } = require('../src/controllers/analysis.controller');
  const people = [];
  async function run(userId, action, body = {}, id, query = {}) {
    const res = response();
    await action({ userId, params: { id, partnerId: id }, query, body }, res, next);
    return res;
  }
  try {
    for (const name of ['Ana', 'Juan', 'Leo']) {
      const person = await prisma.user.create({ data: { name, email: randomUUID() + '@test.invalid', passwordHash: 'test' } });
      people.push(person.id);
    }
    const [a, b, c] = people;
    const link = await prisma.partnership.create({ data: { senderId: a, receiverId: b, status: 'ACCEPTED' } });
    await prisma.partnership.create({ data: { senderId: b, receiverId: c, status: 'PENDING' } });
    const add = (userId, name, type = 'EXPENSE') => prisma.category.create({ data: { userId, name, type } });
    const foodA = await add(a, 'Comida');
    const foodB = await add(b, 'comida');
    await add(a, 'Extra', 'INCOME');
    await add(b, 'Extra');
    const rent = await add(b, 'Alquiler');
    await add(c, 'Privada');
    await prisma.financialPlan.create({ data: { userId: b, budgets: [{ categoryId: rent.id, month: '2026-01', limit: '100' }] } });
    for (const cat of [foodA, foodB, rent]) {
      await prisma.transaction.create({ data: { userId: cat.userId, categoryId: cat.id, date: new Date('2026-01-10'), amount: 10, type: 'EXPENSE', currency: 'USD' } });
    }
    const list = async id => (await run(id, categories.list)).body;
    const [left, right] = await Promise.all([list(a), list(b)]);
    const labels = rows => rows.map(({ name, type, color }) => ({ name, type, color }));
    assert.deepEqual(labels(left), labels(right));
    assert.equal(left.length, 4);
    assert.equal(left.find(x => x.id === foodA.id)._count.transactions, 2);
    assert.ok(right.some(x => x.id === foodB.id));
    assert.equal((await list(c)).length, 1);
    assert.equal((await run(a, categories.remove, {}, foodA.id)).statusCode, 409);
    const rentA = left.find(x => x.name === 'Alquiler');
    assert.equal(rentA.hasBudget, true);
    assert.equal(rentA._count.transactions, 1);
    for (const [uid, id] of [[a, rentA.id], [b, rent.id]]) {
      const blocked = await run(uid, categories.remove, {}, id);
      assert.equal(blocked.statusCode, 409);
      assert.match(blocked.body.error, /movimientos/);
    }
    const { calculatorCategories, calculatorTransactions } = await import('../../frontend/src/utils/calculatorCategories.js');
    const { getPartnerData } = require('../src/controllers/partnership.controller');
    const api = { get: async url => {
      const [path, search] = url.split('?');
      const action = path === '/transactions' ? transactions.list : getPartnerData;
      return { data: (await run(a, action, {}, b, Object.fromEntries(new URLSearchParams(search)))).body };
    } };
    const options = calculatorCategories('both', left, right);
    assert.equal(options.length, 4);
    const params = { dateFrom: '2026-01-01', dateTo: '2026-01-31', type: 'EXPENSE' };
    const calculate = async ids => [
      ...await calculatorTransactions(api, params, undefined, options, ids),
      ...await calculatorTransactions(api, params, undefined, options, ids, b),
    ];
    const food = await calculate([foodA.id]);
    assert.deepEqual(food.map(tx => tx.categoryId), [foodA.id, foodB.id]);
    assert.deepEqual((await calculate([rentA.id])).map(tx => tx.categoryId), [rent.id]);
    assert.equal((await calculate([foodA.id, rentA.id])).length, 3);
    assert.equal((await calculate([])).length, 3);
    assert.equal((await calculate([left.find(c => c.type === 'INCOME').id])).length, 0);
    const query = { categoryId: foodA.id, month: '2026-01', currency: 'USD', source: 'both', partnerId: b };
    const dashboard = await run(a, getSharedDashboard, {}, b, query);
    assert.equal(dashboard.body.recentTransactions.length, 2);
    const analysis = await run(a, getAnalysis, {}, b, query);
    assert.deepEqual(analysis.body.combined.categoryBreakdownUSD.map(x => [x.amount, x.percentage]), [[20, 100]]);
    const created = await run(a, categories.create, { name: 'Nuevo', type: 'EXPENSE' });
    assert.equal(created.statusCode, 201);
    const copy = (await list(b)).find(x => x.name === 'Nuevo');
    assert.equal((await run(b, categories.update, { name: 'Viajes', color: '#112233' }, copy.id)).statusCode, 200);
    assert.equal((await list(a)).find(x => x.id === created.body.id).name, 'Viajes');
    assert.equal((await run(a, categories.remove, {}, created.body.id)).statusCode, 200);
    assert.equal((await list(b)).length, 4);
    await prisma.transaction.deleteMany({ where: { categoryId: rent.id } });
    for (const [uid, id] of [[a, rentA.id], [b, rent.id]]) {
      const blocked = await run(uid, categories.remove, {}, id);
      assert.equal(blocked.statusCode, 409);
      assert.match(blocked.body.error, /presupuesto/);
    }
    assert.equal(await prisma.category.count({ where: { id: { in: [rentA.id, rent.id] } } }), 2);
    await prisma.transaction.deleteMany({ where: { categoryId: foodB.id } });
    assert.equal((await run(b, categories.remove, {}, foodB.id)).statusCode, 409);
    const third = await prisma.partnership.create({ data: { senderId: a, receiverId: c, status: 'ACCEPTED' } });
    assert.equal((await list(c)).length, 1);
    assert.ok((await list(b)).every(x => !x.shared));
    await prisma.partnership.delete({ where: { id: third.id } });
    await prisma.partnership.delete({ where: { id: link.id } });
    await run(a, categories.create, { name: 'Solo mía', type: 'EXPENSE' });
    assert.equal((await list(b)).length, 4);
  } finally {
    await prisma.user.deleteMany({ where: { id: { in: people } } });
  }
});
const {snapshot}=require('../src/utils/snapshot');
const {health}=require('../src/utils/health');
test('PostgreSQL: duplicate review rolls back, linked refunds cannot overrun or cross owners',async()=>{
 const a=await account(200),categoryIn=await prisma.category.create({data:{userId:user.id,name:randomUUID(),type:'INCOME'}});
 const body={...expense(a.id,100),date:'2023-01-20'};
 const original=await call(transactions.create,body);
 assert.equal(original.statusCode,201);
 assert.equal((await call(transactions.create,body)).body.code,'REVIEW');
 assert.equal((await balances(a.id)).currentBalance,100);
 const refund={...body,amount:60,categoryId:categoryIn.id,type:'INCOME',isReimbursement:true,originalId:original.body.id,date:'2023-02-01',confirm:true};
 const results=await Promise.all([call(transactions.create,refund),call(transactions.create,refund)]);
 assert.deepEqual(results.map(r=>r.statusCode).sort(),[201,400]);
 assert.equal((await call(transactions.create,{...refund,amount:40})).statusCode,201);
 assert.equal((await call(transactions.update,{amount:99},original.body.id)).statusCode,400);
 assert.equal((await call(transactions.remove,{},original.body.id)).statusCode,409);
 const snap=(month,basis)=>snapshot(prisma,user.id,{month,basis,accountId:a.id});
 assert.equal((await snap('2023-01')).kpis.balance,-100);
 assert.equal((await snap('2023-02')).kpis.balance,100);
 assert.equal((await snap('2023-01','economic')).kpis.balance,0);
 assert.equal((await snap('2023-02','economic')).transactions.length,0);
 const stranger=await prisma.user.create({data:{name:'Other',email:randomUUID()+'@test.invalid',passwordHash:'unused'}});
 try{
   await assert.rejects(snapshot(prisma,stranger.id,{partnerId:user.id}),{status:403});
   await assert.rejects(require('../src/utils/quality').metadata(prisma,stranger.id,{...refund,amount:1}),{status:400});
 }finally{await prisma.user.delete({where:{id:stranger.id}})}
 for(const r of await prisma.transaction.findMany({where:{originalId:original.body.id}}))assert.equal((await call(transactions.remove,{},r.id)).statusCode,200);
});
test('PostgreSQL: card installment is consumption once and payment only affects cash and debt',async()=>{
 const a=await account(150);
 const card=await prisma.account.create({data:{userId:user.id,name:randomUUID(),accountType:'CREDIT'}});
 const body={...expense(card.id,90),date:'2021-01-10',paymentType:'CREDITO',meta:{plan:{due:'2021-02-28',n:3}}};
 assert.equal((await call(transactions.create,body)).statusCode,201);
 assert.equal((await call(transfers.payCreditCard,{creditAccountId:card.id,sourceAccountId:a.id,amount:30,date:'2021-01-25',currency:'ARS'})).statusCode,201);
 assert.equal((await balances(a.id)).currentBalance,120);assert.equal((await balances(card.id)).currentBalance,-60);
 const q={month:'2021-01'};
 assert.equal((await snapshot(prisma,user.id,q)).kpis.totalExpense,90);
 assert.equal((await health(prisma,user.id,q)).position.ARS.effective,-30);
});
test('PostgreSQL: signed FX buy and sale leave operating income and expense unchanged',async()=>{
 const a=await account(300);
 for(const usdAmount of [2,-1]) assert.equal((await call(accounts.exchange,{date:'2021-04-30',usdAmount,rate:100},a.id)).statusCode,201);
 assert.deepEqual(await balances(a.id),{currentBalance:200,currentBalanceUSD:1});
 assert.equal((await call(accounts.exchange,{date:'2021-04-30',usdAmount:-2,rate:100},a.id)).statusCode,400);
 assert.equal((await snapshot(prisma,user.id,{accountId:a.id})).kpis.count,0);
});
test('PostgreSQL: single export snapshot and analysis agree past 500 movements',async()=>{
 const a=await account(60);
 await prisma.transaction.createMany({data:Array.from({length:511},()=>({...expense(a.id,0.01),userId:user.id,date:new Date('2022-03-25')}))});
 const q={accountIds:a.id,month:'2022-03'};
 const report=await prisma.$transaction(tx=>snapshot(tx,user.id,q),{isolationLevel:'RepeatableRead'});
 const analysis=await require('../src/controllers/analysis.controller').computeUserAnalysis(user.id,q,'mine');
 const d=response();await require('../src/controllers/dashboard.controller').getDashboard({userId:user.id,query:q},d,next);
 assert.equal(report.transactions.length,511);assert.equal(report.kpis.balance,-5.11);
 assert.equal(d.body.kpis.version,report.kpis.version);
 assert.equal(analysis.kpis.net,report.kpis.balance);
 assert.equal(analysis.kpis.balance,analysis.kpis.accountBalance);
 assert.notEqual(analysis.kpis.balance,analysis.kpis.net);
 assert.equal((await snapshot(prisma,user.id,{...q,group:1})).byCategory[0].ARS,5.11);
});
test('PostgreSQL: fund fees reduce linked realized gain once',async()=>{
 const f=await buy('1','100');
 await call(investments.updateOperation,{fee:'1.20',instrument:'FCI'},f.buy.id);
 const r=await call(investments.createOperation,{...sale(f,'1','110'),fee:'0.80',instrument:'FCI'});
 assert.equal(r.statusCode,201);
 assert.equal(r.body.realizedGain,8);
 const report=await snapshot(prisma,user.id,{month:'2026-10',accountId:f.account.id});
 assert.equal(report.kpis.totalIncome,8);
 assert.equal(report.kpis.count,1);
});
test('PostgreSQL: card refund requires same card, reduces debt and is not cash received',async()=>{
 const createCard=()=>prisma.account.create({data:{userId:user.id,name:randomUUID(),accountType:'CREDIT'}});
 const a=await createCard(),b=await createCard();
 const original=await call(transactions.create,{...expense(a.id,40),date:'2020-09-01',paymentType:'CREDITO'});
 const c=await prisma.category.create({data:{name:randomUUID(),type:'INCOME',userId:user.id}});
 const refund={type:'INCOME',originalId:original.body.id,amount:20,currency:'ARS',isReimbursement:true,date:'2020-09-02',categoryId:c.id};
 assert.equal((await call(transactions.create,{...refund,accountId:b.id})).statusCode,400);
 const result=await call(transactions.create,{...refund,accountId:a.id});
 assert.equal(result.statusCode,201);
 assert.equal((await balances(a.id)).currentBalance,-20);
 assert.equal((await health(prisma,user.id,{month:'2020-09'})).position.ARS.effective,0);
 await call(transactions.remove,{},result.body.id);
});

test('PostgreSQL: card income pays down debt or leaves credit without creating cash', async () => {
  const card = await prisma.account.create({data:{userId:user.id,name:randomUUID(),accountType:'CREDIT'}});
  const income = await prisma.category.create({data:{name:randomUUID(),type:'INCOME',userId:user.id}});
  const purchase = await call(transactions.create,{...expense(card.id,40),date:'2021-06-01',paymentType:'CREDITO'});
  assert.equal(purchase.statusCode,201);
  const body = {accountId:card.id,type:'INCOME',categoryId:income.id,amount:25,date:'2021-06-02',currency:'ARS'};
  assert.equal((await call(transactions.create,{...body,isReimbursement:true})).statusCode,400);
  const credit = await call(transactions.create,body);
  assert.equal(credit.statusCode,201);
  assert.equal((await balances(card.id)).currentBalance,-15);
  const query = {month:'2021-06',accountId:card.id};
  const {kpis} = await snapshot(prisma,user.id,query);
  assert.equal(kpis.totalIncome,25);
  assert.equal(kpis.balance,-15);
  assert.equal((await health(prisma,user.id,query)).position.ARS.effective,0);
  assert.equal((await call(transactions.update,{amount:50},credit.body.id)).statusCode,200);
  assert.equal((await balances(card.id)).currentBalance,10);
  await call(transactions.remove,{},credit.body.id);
  assert.equal((await balances(card.id)).currentBalance,-40);
});

test('PostgreSQL: daily summary separates linked savings by currency and excludes paid installments', async () => {
  const { daily } = require('../src/utils/daily');
  const a = await account(100);
  await prisma.account.update({ where: { id:a.id }, data: { initialBalanceUSD: 51.25 } });
  const userId = user.id;
  const purchase = await prisma.transaction.create({data:{
    ...expense(a.id, 30), userId, date:new Date('2020-01-01'),
    meta:{plan:{n:3, paid:1, due:'2020-01-31', interest:'0'}}
  }});
  const goals = ['ARS','USD'].map(currency=>({id:randomUUID(),accountId:a.id,currency,saved:'10',target:'200'}));
  await prisma.financialPlan.create({data:{userId,goals}});
  try {
    const result = await daily(prisma,userId);
    assert.deepEqual(result.goals.map(g=>g.saved), ['70','51.25']);
    assert.deepEqual(result.dues.filter(d=>d.id===purchase.id).map(d=>[d.date,d.amount]),[['2020-02-29',10],['2020-03-31',10]]);
  } finally {
    await prisma.financialPlan.delete({where:{userId}});
  }
});
