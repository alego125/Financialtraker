import test from 'node:test';
import assert from 'node:assert/strict';
import { parseReceipt, parseVoice } from '../src/utils/capture.js';
import { nextDue, copyFields } from '../src/components/layout/daily.js';

test('Lee el total con formato argentino e ignora subtotales y fechas imposibles', () => {
  const ticket = parseReceipt('Comercio\n31/02/2026\nSUBTOTAL 900\nTOTAL US$ 1.234,56\nTOTAL IVA 15');
  assert.equal(ticket.amount, '1234.56');
  assert.equal(ticket.currency, 'USD');
  assert.equal(ticket.date, undefined);
  assert.equal(parseReceipt('SUBTOTAL 45').amount, undefined);
});
test('El dictado conserva el texto y reconoce moneda y miles', () => {
  assert.deepEqual(parseVoice('Sueldo, veinte mil pesos'), {
    comment: 'Sueldo, veinte mil pesos',
    amount: '20000',
    currency: 'ARS',
  });
  assert.equal(parseVoice('Gasté 15,50 dólares').amount, '15.5');
});
test('El recordatorio respeta el último día y el duplicado omite el plan y la cotización', () => {
  assert.equal(nextDue(31, '2028-02'), '2028-02-29');
  assert.equal(nextDue(31, '2027-02'), '2027-02-28');
  const draft = copyFields({ id: '1', meta: { frequency: 'Recurrente', plan: { n: 3 }, rate: '1000' } });
  assert.deepEqual(draft.meta, { frequency: 'Recurrente' });
  assert.equal(draft.id, undefined);
});
