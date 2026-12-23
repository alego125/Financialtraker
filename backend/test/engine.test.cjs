const test=require('node:test'), assert=require('node:assert/strict');
const {computeKpis,combineKpis}=require('../src/utils/financeReport');
const tx=(amount,type='INCOME',extra={})=>({amount,type,date:'2020-10-10',...extra});
const range={gte:new Date('2020-01-01'),lte:new Date('2020-12-31T23:59:59.999Z')};
test('net savings, capital, refunds and transfers stay distinct',()=>{
 const {kpis:k,charts}=computeKpis([tx(100),tx(80,'EXPENSE'),tx(20,'INCOME',{isReimbursement:true,date:'2020-12-01'}),tx(90,'INCOME',{meta:{classification:'Capital'}}),tx(1,'INCOME',{transferId:'t'}),tx(5,'EXPENSE',{currency:'USD'})],range);
 assert.equal(k.balance,40);assert.equal(k.netExpense,60);assert.equal(k.cashFlow,130);assert.equal(k.savingsRate,40);
 assert.equal(k.savingsRateUSD,null);assert.equal(k.balanceUSD,-5);assert.equal(k.count,4);
 assert.equal(charts.monthly[11].cumulative,40);assert.equal(charts.monthly[9].cumulative,20);
 assert.equal(k.stats.expense.active,40);assert.equal(k.stats.expense.calendar,6.67);
 assert.equal(combineKpis(k,k).savingsRate,40);
});
test('weighted annual rate, tiny bases, rolling and incomplete calendar',()=>{
 const {kpis:k,charts}=computeKpis([tx(1),tx(999,'EXPENSE'),tx(99,'INCOME',{date:'2020-02-01'})],range,new Date('2020-11-10'));
 assert.equal(k.savingsRate,-899);assert.equal(charts.monthly[9].savingsRate,-99800);
 assert.equal(charts.monthly[9].smallBase,true);assert.equal(charts.monthly[11].future,true);
 assert.equal(k.stats.expense.moving3,333);assert.equal(k.stats.expense.moving12,null);
 assert.equal(computeKpis([]).kpis.savingsRate,null);
});
