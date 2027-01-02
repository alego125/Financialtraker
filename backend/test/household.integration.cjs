const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const url = new URL(process.env.TEST_DATABASE_URL || 'postgresql://invalid/disabled');
if (!['127.0.0.1', 'localhost'].includes(url.hostname) || !/^\/fintrack_integrity_test(?:_[a-z0-9]+)*$/.test(url.pathname)) {
  throw new Error('Isolated local test DB required');
}
process.env.DATABASE_URL = process.env.DIRECT_URL = url.href;
process.env.JWT_SECRET = 'test-only-secret-at-least-32-characters';
process.env.NODE_ENV = 'production';
process.env.FRONTEND_URL = 'https://app.example';
const { app } = require('../server');
const prisma = require('../src/utils/prisma');
let server, base;
const users = [];

async function request(path, status, session = {}, method = 'GET', body) {
  const res = await fetch(base + path, {
    method, headers: {
      'Content-Type': 'application/json',
      Origin: process.env.FRONTEND_URL,
      ...(session.cookie && { cookie: session.cookie, 'X-CSRF-Token': session.csrf }),
    }, body: JSON.stringify(body),
  });
  const result = res.status === 204 ? {} : await res.json();
  assert.equal(res.status, status, path + ' ' + (result.error || res.status));
  if (path !== '/auth/register') return result;
  const cookie = res.headers.get('set-cookie');
  assert.match(cookie, /^__Host-fintrack=.*; Path=\/;.*HttpOnly; Secure/);
  return { ...result.user, cookie: cookie.split(';')[0], csrf: result.csrfToken };
}

test.before(async () => {
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port + '/api';
  for (const name of ['A', 'B', 'C']) {
    users.push(await request('/auth/register', 201, {}, 'POST', {
      name, email: randomUUID() + '@example.test', password: 'household-test-only',
    }));
  }
});
test.after(async () => {
  await prisma.user.deleteMany({ where: { id: { in: users.map(u => u.id) } } });
  await prisma.$disconnect();
  server.close();
});

test('production cookies, session changes, query and JSON field types', async () => {
  const [a, b] = users;
  await request('/auth/me', 403, { cookie: a.cookie, csrf: b.csrf });
  await request('/transactions?accountId[x]=1', 400, a);
  await request('/transactions?currency=ARS&currency=USD', 400, a);
  await request('/transactions?dateFrom=2026-02-01T16:00:00Z&dateTo=2026-02-01', 200, a);
  await request('/auth/profile', 400, a, 'PUT', { name: ['invalid'] });
  await request('/partnerships', 400, a, 'POST', { email: [b.email] });
  await request('/transactions', 400, a, 'POST', { isReimbursement: 'false' });
  const blocked = await fetch(base + '/auth/me', { headers: { origin: 'https://other.example' } });
  assert.equal(blocked.status, 403);
});

test('only one invitation survives concurrent reciprocal requests', async () => {
  const [, b, c] = users;
  const invite = (from, to) => fetch(base + '/partnerships', {
    method: 'POST', headers: { cookie: from.cookie, 'X-CSRF-Token': from.csrf, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: to.email }),
  });
  const responses = await Promise.all([invite(b, c), invite(c, b)]);
  assert.deepEqual(responses.map(r => r.status).sort(), [201, 409]);
});

test('shared totals, accounts, transfers and exports respect the selected relationship and revocation', async () => {
  const [a, b, c] = users;
  const report = '/dashboard/shared/' + b.id + '?year=2026&export=true';
  const link = await request('/partnerships', 201, a, 'POST', { email: b.email.toUpperCase() });
  await request(report, 403, a);
  await request('/partnerships/' + link.id + '/respond', 403, c, 'PATCH', { action: 'accept' });
  await request('/partnerships/' + link.id + '/respond', 200, b, 'PATCH', { action: 'accept' });
  const shared = await request('/shared-accounts', 201, a, 'POST', { name: 'Home', partnerId: b.id, initialBalance: 100 });
  await prisma.sharedAccount.create({ data: { userAId: a.id, userBId: c.id, name: 'Other', initialBalance: 400 } });
  const mine = await request('/accounts', 201, a, 'POST', { name: 'Mine', initialBalance: 600 });
  const theirs = await request('/accounts', 201, b, 'POST', { name: 'Theirs', initialBalance: 500 });
  await request('/transfers', 201, a, 'POST', {
    fromAccountId: mine.id, toAccountId: theirs.id, amount: 100, currency: 'ARS', date: '2026-01-01',
  });
  for (const [u, amount] of [[a, 20], [b, 30]]) {
    const cat = (await request('/categories', 200, u)).find(row => row.type === 'EXPENSE');
    await request('/transactions', 201, u, 'POST', { sharedAccountId: shared.id, type: 'EXPENSE', amount, categoryId: cat.id, date: '2026-02-10' });
  }
  const data = await request(report, 200, a);
  assert.deepEqual(data.sharedAccounts.map(row => row.currentBalance), [50]);
  assert.equal(data.transactions.length, 2);
  assert.equal(data.combined.totalExpense, 50);
  assert.equal(data.kpis.totalExpense, data.transactions.reduce((sum, t) => sum + Number(t.amount), 0));
  assert.equal((await request('/partnerships/partner/' + b.id + '/transactions', 200, a)).pagination.total, 1);
  await request('/partnerships/' + link.id, 200, a, 'DELETE');
  await request(report, 403, a);
  await request('/partnerships/partner/' + a.id + '/accounts', 403, b);
});

test('only the inviter manages shared budgets, totals include both and goals stay private', async () => {
  const [a,b,c] = users;
  const month = '2026-07';
  const personal = '/planning?month=' + month;
  const cat = async (user, name) => prisma.category.create({data:{userId:user.id,type:'EXPENSE',name}});
  const ca = await cat(a,'Café familiar'), cb = await cat(b,'CAFÉ FAMILIAR');
  const empty = { budgets:[],goals:[],exchangeRate:null };
  const limit = { categoryId:ca.id, month, limit:'100' };
  const goal = { id:randomUUID(),name:'Viaje',target:'100',saved:'0',due:'2028-12-01' };
  const original = { budgets:[limit],goals:[goal],exchangeRate:'10' };
  await request(personal,200,a,'PUT',{...original,previous:empty});
  const link = await request('/partnerships',201,a,'POST',{email:b.email});
  const shared = personal + '&partnershipId=' + link.id;
  await request(shared,403,b);
  await request('/partnerships/'+link.id+'/respond',200,b,'PATCH',{action:'accept'});
  await request(shared,403,c);
  for (const [user,category,amount,currency] of [[a,ca,55,'ARS'],[b,cb,25,'ARS'],[b,cb,3,'USD']]) {
    await prisma.transaction.create({data:{userId:user.id,categoryId:category.id,amount,currency,type:'EXPENSE',date:new Date('2026-07-10')}});
  }
  const owner = await request(personal,200,a), viewer = await request(personal,200,b);
  assert.equal(owner.canEditBudgets,true);
  assert.equal(viewer.canEditBudgets,false);
  assert.deepEqual(viewer.goals,[]);
  assert.deepEqual(owner.goals,[goal]);
  assert.deepEqual(viewer.budgets,[limit]);
  assert.deepEqual(owner.expenses,viewer.expenses);
  assert.deepEqual(viewer.expenses[ca.id],{ARS:80,USD:3});
  const previous = {...original,goals:[]};
  for (const change of [{budgets:[]},{exchangeRate:'500'},{budgets:[{...limit,limit:'50'}]},
    {budgets:[limit,{...limit,month:'2026-08'}]}]) {
    await request(shared,403,b,'PUT',{...previous,previous,...change,canEditBudgets:true});
  }
  const ownGoal = {...goal,id:randomUUID(),name:'Ahorros'};
  await request(shared,200,b,'PUT',{...previous,previous,goals:[ownGoal]});
  const edited = {...original,budgets:[{...limit,limit:'90'}],exchangeRate:'12'};
  await request(shared,200,a,'PUT',{...edited,previous:original});
  await request(shared,409,a,'PUT',{...edited,previous:original});
  const updated = await request(shared,200,b);
  assert.deepEqual(updated.budgets,edited.budgets);
  assert.equal(updated.exchangeRate,'12');
  assert.deepEqual(updated.goals,[ownGoal]);
  assert.deepEqual((await request(shared,200,a)).goals,[goal]);
  await request('/partnerships/'+link.id,200,a,'DELETE');
  await request(shared,403,b);
  await request(shared,403,a,'PUT',{...original,previous:edited});
  assert.deepEqual((await request(personal,200,a)).budgets,[limit]);
  assert.deepEqual((await request(personal,200,b)).budgets,[]);
});

test('USD goals use both current ledgers once and never persist a balance snapshot', async () => {
  const [a,b,c] = users;
  const { localDay, shift } = require('../src/utils/liquidity');
  const date = localDay();
  const account = (userId, initialBalanceUSD, accountType = 'REGULAR') =>
    prisma.account.create({data:{userId, initialBalanceUSD, accountType, name:randomUUID()}});
  const mine = await account(a.id,100.10);
  const theirs = await account(b.id,20.20,'INVESTMENT');
  await account(b.id,-5,'CREDIT');
  await account(c.id,900);
  const shared = await prisma.sharedAccount.create({data:{name:'USD',userAId:b.id,userBId:a.id,initialBalanceUSD:25}});
  await prisma.sharedAccount.create({data:{name:'Other USD',userAId:c.id,userBId:a.id,initialBalanceUSD:800}});
  const path = '/planning/usd-savings';
  assert.equal((await request(path,200,a)).total,100.10);
  const link = await request('/partnerships',201,a,'POST',{email:b.email});
  const query = '?partnershipId=' + link.id;
  const total = async user => (await request(path+query,200,user)).total;
  await request(path+query,403,b);
  await request('/partnerships/'+link.id+'/respond',200,b,'PATCH',{action:'accept'});
  await request(path+query,403,c);
  assert.equal(await total(a),140.30);
  assert.equal(await total(b),140.30);
  await request('/transfers',201,a,'POST',{
    fromAccountId:mine.id,toAccountId:theirs.id,amount:5,currency:'USD',date:date.toISOString().slice(0,10),
  });
  assert.equal(await total(b),140.30);
  const cat = await prisma.category.findFirst({where:{userId:b.id,type:'EXPENSE'}});
  const expense = {userId:b.id,categoryId:cat.id,type:'EXPENSE',sharedAccountId:shared.id,date,currency:'USD',amount:2.15};
  await prisma.transaction.createMany({data:[expense,{...expense,date:shift(date,1)},{...expense,currency:'ARS'}]});
  assert.equal(await total(a),138.15);
  await prisma.currencyExchange.create({data:{userId:a.id,accountId:mine.id,date,usdAmount:1.25,arsAmount:1250,rate:1000}});
  assert.equal(await total(b),139.40);
  const read = async user => {
    const { budgets, goals, exchangeRate } = await request('/planning'+query,200,user);
    return { budgets, goals, exchangeRate };
  };
  const save = (user,previous,goals,status) => request('/planning'+query,status,user,'PUT',{...previous,previous,goals});
  const owner = await read(a), reader = await read(b);
  const goal = {id:randomUUID(),name:'Ahorro USD',target:'150',currency:'USD',due:'2029-12-31'};
  await save(a,owner,[...owner.goals,{...goal,currency:'EUR'}],422);
  await save(b,reader,[...reader.goals,goal],403);
  const plan = await save(a,owner,[...owner.goals,{...goal,saved:'1000'}],200);
  assert.deepEqual(plan.goals,[...owner.goals,goal]);
  const viewed = await read(b);
  assert.deepEqual(viewed.goals,[...reader.goals,goal]);
  assert.deepEqual((await request(path+query,200,b)).usdGoals,[goal]);
  assert.equal(await total(b),139.40);
  const revised = {...goal,target:'200'};
  await save(b,viewed,[...reader.goals,revised],403);
  await save(b,viewed,reader.goals,403);
  await save(a,await read(a),[...owner.goals,revised],200);
  assert.deepEqual((await read(b)).goals,[...reader.goals,revised]);
  await save(a,await read(a),owner.goals,200);
  assert.deepEqual((await read(b)).goals,reader.goals);
  await save(a,owner,[...owner.goals,goal],200);
  await request('/partnerships/'+link.id,200,a,'DELETE');
  await request(path+query,403,b);
  assert.equal((await request(path,200,a)).total,96.35);
  assert.deepEqual((await request('/planning',200,b)).goals,reader.goals);
  assert.deepEqual((await request('/planning',200,a)).goals,owner.goals);
});
