const test = require('node:test');
const assert = require('node:assert/strict');
const { panel } = require('../src/utils/quotes');

test('market backups share a request and reject stale or failed collector panels', async t => {
  let timestamp = Date.now();
  const fetch = t.mock.method(global,'fetch',async url=>{
    if (!url.startsWith('https://raw.githubusercontent.com/')) return {ok:false};
    return {ok:true,json:async()=>({
      actualizado:new Date(timestamp).toISOString(),
      lista:{cedear:{TEST:[300,0]},accion:{TEST:[100,0]},bono:{TEST:[200,0]}},
      errores:['lista accion: error'],
    })};
  });
  const [valid,failed]=await Promise.all([panel('cedears'),panel('stocks')]);
  assert.equal(valid.items[0].prices[1],300);
  assert.equal(valid.backup,true);
  assert.equal(failed,null);
  assert.equal(fetch.mock.callCount(),3);
  t.mock.method(Date,'now',()=>timestamp+7*3600000);
  assert.equal(await panel('bonds'),null);
});
