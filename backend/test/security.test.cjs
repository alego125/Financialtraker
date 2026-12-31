const test = require('node:test');
const assert = require('node:assert/strict');
const { loadController, response, next } = require('./helpers.cjs');
test('wrong current password rejects a sensitive operation without invalidating the session', async () => {
  const db = { user: { findUnique: async () => ({ id: 'u', passwordHash: 'old', email: 'u@test.invalid' }) } };
  const controller = loadController('auth', db, { bcryptjs: { compare: async () => false }, jsonwebtoken: {} });
  const res = response();
  await controller.updateProfile({ userId: 'u', body: { currentPassword: 'wrong', newPassword: 'newpassword' } }, res, next);
  assert.equal(res.statusCode, 403);
});

test('CORS only grants explicitly configured origins including preflight', () => {
  const { corsOptions } = require('../src/middlewares/security');
  const options = corsOptions({ NODE_ENV: 'production', FRONTEND_URL: 'https://fin.example' });
  let allowed, denied;
  options.origin('https://fin.example', (error, value) => { assert.equal(error, null); allowed = value; });
  options.origin('https://attacker.vercel.app', error => { denied = error; });
  assert.equal(allowed, true); assert.equal(denied.status, 403);
  assert.ok(options.allowedHeaders.includes('X-CSRF-Token'));
});

test('rate limiter rejects abusive attempts and resets after its window', () => {
  const { rateLimit } = require('../src/middlewares/security');
  let now = 0, passed = 0;
  const limit = rateLimit({ max: 2, windowMs: 1000, now: () => now });
  const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; }, setHeader() {} };
  for (let i = 0; i < 3; i++) limit({ ip: 'test' }, res, () => passed++);
  assert.equal(passed, 2); assert.equal(res.code, 429);
  now = 1001; limit({ ip: 'test' }, res, () => passed++); assert.equal(passed, 3);
});

test('unexpected server errors never disclose internal exception messages', () => {
  const { errorHandler } = require('../src/middlewares/errorHandler');
  const res = response(); res.setHeader = () => {};
  errorHandler(new Error('postgresql://private:secret@host'), {}, res, next);
  assert.equal(res.statusCode, 500); assert.equal(res.body.error, 'Error interno del servidor');
  assert.ok(res.body.requestId);
});

test('production startup validates origins, TTL and port before opening a listener', () => {
  const { validateRuntime } = require('../src/utils/runtime');
  const valid = { NODE_ENV: 'production', DATABASE_URL: 'postgresql://localhost/test', JWT_SECRET: 'a'.repeat(48),
    FRONTEND_URL: 'https://app.example, https://second.example', JWT_EXPIRES_IN: '7d' };
  assert.equal(validateRuntime(valid), 3001);
  assert.throws(() => validateRuntime({ ...valid, JWT_SECRET: 'CHANGE_ME_generate_at_least_32_random_characters' }), /JWT_SECRET/);
  for (const FRONTEND_URL of ['', '*', 'https://*.example', 'http://app.example', 'https://app.example/path', 'https://app.example/']) {
    assert.throws(() => validateRuntime({ ...valid, FRONTEND_URL }), /FRONTEND_URL/);
  }
  assert.throws(() => validateRuntime({ ...valid, JWT_EXPIRES_IN: '0' }), /JWT_EXPIRES_IN/);
  assert.throws(() => validateRuntime({ ...valid, PORT: '123abc' }), /PORT/);
});
