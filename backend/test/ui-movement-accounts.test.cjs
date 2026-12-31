const test = require('node:test');
const assert = require('node:assert/strict');
const rules = import('../../frontend/src/utils/movementAccounts.js');

test('the movement form filters cards for purchases, income and refunds', async () => {
  const { compatibleAccount } = await rules;
  const card = { accountType: 'CREDIT' };
  const bank = { accountType: 'REGULAR' };
  assert.equal(compatibleAccount(card, { type: 'INCOME', isReimbursement: true }), false);
  assert.equal(compatibleAccount(bank, { type: 'INCOME' }), true);
  for (const paymentType of ['CREDITO', 'EFECTIVO', 'TRANSFERENCIA', 'DEBITO', '']) {
    const form = { type: 'EXPENSE', paymentType };
    assert.equal(compatibleAccount(card, form), !paymentType || paymentType === 'CREDITO');
    assert.equal(compatibleAccount(bank, form), paymentType !== 'CREDITO');
  }
});

test('only legacy unassigned entries can be saved without choosing an account', async () => {
  const { canKeepUnassigned } = await rules;
  const empty = { accountId: '', sharedAccountId: '' };
  assert.equal(canKeepUnassigned(null, empty), false);
  assert.equal(canKeepUnassigned({ accountId: 'a' }, empty), false);
  assert.equal(canKeepUnassigned({ sharedAccountId: 'b' }, empty), false);
  assert.equal(canKeepUnassigned({ id: 'old' }, empty), true);
  assert.equal(canKeepUnassigned({ id: 'old' }, { ...empty, paymentType: 'CREDITO' }), false);
});
