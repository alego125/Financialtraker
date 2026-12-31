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
