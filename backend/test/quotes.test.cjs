const test = require('node:test');
const assert = require('node:assert/strict');
const { normalize, selectPrice, supported, panel } = require('../src/utils/quotes');
const now = Date.parse('2026-10-15T16:00Z');
test('quotes: exclude duplicates, unavailable values, invalid dates and unknown feeds', () => {
  assert.equal(supported('__proto__'),false);
  assert.equal(supported(['stocks']),false);
  assert.deepEqual(normalize('stocks',[1,2,0,null,-3,'1,2',1e11].map((c,i)=>({symbol:i<2?'A':String(i),c})),now),[]);
  assert.deepEqual(normalize('rentaFija',['2026-10-01','2026-10-16',null,'invalid'].map((fecha,i)=>({fondo:String(i),vcp:1,fecha})),now),[]);
});
test('quotes: require exact class, valid currency, date and divisor', () => {
  const data={items:normalize('rentaFija',[{fondo:'Fondo B',vcp:1234.55,fecha:'2026-10-14',moneda:'USD'}],now)};
  const usd = {currency:'USD'};
  assert.equal(selectPrice(data,usd,'Fondo B',1000).referencePrice,1.2346);
  assert.equal(selectPrice(data,usd,'Fondo A',1000),null);
  assert.equal(selectPrice(data,usd,'Fondo B',100),null);
  assert.equal(selectPrice(data,{currency:'ARS'},'Fondo B',1000),null);
  assert.equal(selectPrice(data,{...usd,quoteDate:'2026-10-15'},'Fondo B',1000),null);
  assert.equal(normalize('bonds',[{symbol:'TEST',c:123.45}],now)[0].prices[100],1.2345);
});
test('quotes: provider outage is shared and fails closed',async t=>{
  const mock=t.mock.method(global,'fetch',async()=>{throw Error('offline')});
  assert.deepEqual(await Promise.all([panel('stocks'),panel('stocks')]),[null,null]);
  assert.equal(mock.mock.callCount(),2);
});

test('fund NAV verifies the thousand-share scale, including the currency and class', () => {
  const row = { fondo: 'Allaria Dólar Ahorro Plus - Clase A', fecha:'2026-10-14', vcp:1100.358, ccp:1000, patrimonio:1100.358 };
  const [item] = normalize('rentaFija',[row],now);
  assert.equal(item.currency,'USD');
  assert.deepEqual(item.prices,{1000:1.1004});
  assert.deepEqual(normalize('rentaFija',[{...row, vcp:1.100358}],now),[]);
  assert.deepEqual(normalize('rentaFija',[{...row, moneda:'ARS'}],now),[]);
});

test('reject a delayed publication older than the saved price', () => {
  const items = normalize('bonds',[{symbol:'AL30', c:90000},{symbol:'AL30D',c:55}],now);
  assert.deepEqual(items.map(i=>i.currency),['ARS','USD']);
  const data={items,backup:true,checkedAt:new Date(now)};
  assert.equal(selectPrice(data,{currency:'ARS',quoteCheckedAt:new Date(now+1)},'AL30',100),null);
});
