const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const url = new URL(process.env.TEST_DATABASE_URL || 'postgresql://invalid/disabled');
if (!['127.0.0.1','localhost'].includes(url.hostname) || !/^\/fintrack_integrity_test(?:_[a-z0-9]+)*$/.test(url.pathname)) throw new Error('Isolated local test DB required');
process.env.DATABASE_URL = process.env.DIRECT_URL = url.href;
process.env.JWT_SECRET = 'integration-only-secret-at-least-32-characters';
process.env.NODE_ENV = 'test';
process.env.FRONTEND_URL = 'https://fin.example';
const { app } = require('../server');
const prisma = require('../src/utils/prisma');

test('HTTP: panel source is distinct from reporting scope, including link and sync', async t => {
  const server = app.listen(0, '127.0.0.1');
  const email = randomUUID() + '@test.invalid';
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await prisma.user.deleteMany({ where: { email } });
    await prisma.$disconnect();
  });
  await new Promise(resolve => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  const http = global.fetch;
  const post = (path, data, headers = {}) => http(base + path, {
    method:'POST', headers:{'Content-Type':'application/json', ...headers}, body:JSON.stringify(data),
  });
  const registration = await post('/auth/register',{ name:'Test', email, password:'securepassword123' });
  assert.equal(registration.status,201);
  const headers = { cookie:registration.headers.get('set-cookie').split(';')[0], 'X-CSRF-Token':(await registration.json()).csrfToken };
  const get = path => http(base + path, { headers });
  const today = new Date(Date.now()-10800000).toISOString().slice(0,10);
  t.mock.method(global, 'fetch', async address => Response.json(address.includes('/fci/')
    ? [{ fondo:'Test - Clase A', vcp:1500, fecha:today }]
    : [{ symbol:'AO27', c:12345 }]));
  const path = '/investments/quotes?source=';
  const response = await get(path+'bonds');
  const panel = await response.json();
  assert.equal(response.status,200, panel.error);
  const bond = panel.items.find(item => item.key === 'AO27');
  assert.equal(bond.prices[100],123.45);
  for (const source of ['stocks','cedears','rentaFija','rentaVariable','rentaMixta','mercadoDinero','retornoTotal']) {
    assert.equal((await get(path+source)).status,200,source);
  }
  for (const invalid of [path+'mine',path+'bad',path+'stocks&source=bonds','/transactions?source=bonds']) {
    assert.equal((await get(invalid)).status,400,invalid);
  }
  const asset = await (await post('/investments/assets',{name:'AO27',currency:'ARS'},headers)).json();
  const link = await post('/investments/assets/'+asset.id+'/quote',{
    source:'bonds',key:bond.key,divisor:100,price:bond.prices[100],updatedAt:asset.updatedAt,confirmed:true,
  },headers);
  assert.equal(link.status,200);
  const sync = await post('/investments/quotes/sync',{},headers);
  assert.equal((await sync.json()).linked,1);
  const [saved] = await (await get('/investments/assets')).json();
  assert.equal(saved.referencePrice,123.45);
});
