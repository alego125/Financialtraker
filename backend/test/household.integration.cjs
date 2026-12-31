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
