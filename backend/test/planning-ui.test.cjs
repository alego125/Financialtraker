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

test('global notices combine current shared limits without mixing partners, currencies or months', async () => {
  const { budgetNotices } = await helpers;
  const month = '2027-01';
  const base = {
    categories:[{ id:'c', name:'Compras' }],
    partnerships:[{ id:'p', name:'A' },{ id:'q', name:'B' }],
    budgets:[{month,categoryId:'c',limit:'100'},{month:'2026-12',categoryId:'c',limit:'1'},
      {month,categoryId:'deleted',limit:'1'}],
    expenses:{ c:{ARS:60,USD:2},deleted:{ARS:100} },
  };
  const plans = [{...base,partnershipId:'p',exchangeRate:'10'},{...base,partnershipId:'q',exchangeRate:'25'}];
  const notices = budgetNotices(plans,month);
  assert.deepEqual(notices.map(n=>[n.partner,n.remaining]),[['B',-10],['A',20]]);
  assert.deepEqual(budgetNotices(plans,'2027-02'),[]);
  const [rate] = budgetNotices([{...base,partnershipId:'q',exchangeRate:null}],month);
  assert.deepEqual(rate.missing,['Compras']);
  assert.equal(rate.partnershipId,'q');
});
