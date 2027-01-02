const test = require('node:test');
const assert = require('node:assert/strict');
const helpers = import('../../frontend/src/utils/budgets.js');

test('budget copy crosses December, skips removed categories and preserves other limits', async () => {
  const { copyBudgets, adjacentMonth } = await helpers;
  const from = '2026-12', to = '2027-01';
  assert.equal(adjacentMonth(to,-1),from);
  const categories = [{id:'a'},{id:'b'},{id:'c'}];
  const rows = [
    { month:from,categoryId:'a',limit:'12.50' },
    { month:from,categoryId:'b',limit:'30' },
    { month:from,categoryId:'removed',limit:'11' },
    { month:to,categoryId:'b',limit:'19' },
    { month:to,categoryId:'c',limit:'28' },
  ];
  const copy = copyBudgets(rows,categories,from);
  assert.equal(copy.to,to);
  assert.equal(copy.added,1);
  assert.equal(copy.conflicts,1);
  assert.deepEqual(copy.budgets,[...rows,{month:to,categoryId:'a',limit:'12.50'}]);
  const overwrite = copyBudgets(copy.budgets,categories,from,true);
  assert.equal(overwrite.budgets[3].limit,'30');
  assert.equal(rows[3].limit,'19');
  assert.equal(overwrite.budgets[4].limit,'28');
  assert.equal(overwrite.added,0);
  assert.deepEqual(copyBudgets(overwrite.budgets,categories,from).budgets,overwrite.budgets);
});

test('budget alerts include 80%, exact cap and excess, sorted by severity', async () => {
  const { budgetAlerts } = await helpers;
  const { budgetSpent } = await import('../../frontend/src/utils/reporting.js');
  const rows = [79.99,80,100,100.01,budgetSpent(10,1,null),budgetSpent(10,1,80)]
    .map(spent => ({ spent, category:{}, limit:'100' }));
  rows.push({spent:200,category:null,limit:'100'});
  assert.deepEqual(budgetAlerts(rows).map(item=>item.remaining),[-0.01,0,10,20]);
});
