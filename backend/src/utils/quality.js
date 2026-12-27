const { decimal: D, inputDecimal, money } = require('./decimal');
const { sum } = require('./financeReport');
const { dateBound } = require('./reportFilters');
const { localDay } = require('./liquidity');
const fail = (message) => {
  throw Object.assign(new Error(message), { status: 400 });
};
const day = (d) => new Date(d).toISOString().slice(0, 10);
const names = {
  INCOME: [
    'Salario',
    'Aguinaldo',
    'Bono',
    'Horas extras',
    'Ingreso recurrente',
    'Ingreso extraordinario',
    'Rendimiento financiero',
    'Dividendo',
    'Regalo',
    'Venta de productos o servicios',
    'Venta de activos',
    'Capital',
    'Otros',
  ],
  EXPENSE: ['Esencial', 'Discrecional', 'Comprometido', 'Financiero', 'Patrimonial', 'Productivo', 'Otros'],
};
function validateMeta(meta, type, amount, refund) {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) fail('Clasificación inválida');
  function part(p) {
    if (
      !p ||
      (p.classification && !names[type].includes(p.classification)) ||
      (p.frequency && !['Recurrente', 'Ocasional', 'Extraordinaria'].includes(p.frequency))
    )
      fail('Concepto incompatible');
    return { classification: p.classification || '', frequency: p.frequency || '' };
  }
  const out = part(meta);
  for (const k of ['subcategory', 'origin', 'behavior'])
    if (meta[k]) {
      if (typeof meta[k] !== 'string' || meta[k].length > 100) fail('Texto inválido');
      out[k] = meta[k];
    }
  if (meta.rate) out.rate = inputDecimal(meta.rate, 6, 9, true);
  if (meta.behavior && !['Fijo', 'Variable'].includes(meta.behavior)) fail('Comportamiento inválido');
  if (meta.parts != null && !Array.isArray(meta.parts)) fail('Desglose inválido');
  if (meta.parts?.length) {
    if (refund || !Array.isArray(meta.parts) || meta.parts.length > 50) fail('Desglose inválido');
    out.parts = meta.parts.map((p) => ({ ...part(p), amount: inputDecimal(p.amount, 2, 10, true) }));
    if (!sum(out.parts.map((p) => p.amount)).eq(amount)) fail('Los conceptos deben sumar el importe');
  }
  if (meta.plan) {
    const { n, due, close, charges=0, interest = '0', paid = 0 } = meta.plan;
    if (
      type !== 'EXPENSE' ||
      !Number.isInteger(+n) ||
      +n < 1 ||
      +n > 360 ||
      !Number.isInteger(+paid) ||
      +paid < 0 ||
      +paid > +n ||
      !/^\d{4}-\d\d-\d\d$/.test(due)
    )
      fail('Cuotas inválidas');
    dateBound(due);
    if (close && (!/^\d{4}-\d\d-\d\d$/.test(close) || dateBound(close) > dateBound(due)))
      fail('Cierre posterior al vencimiento');
    out.plan = {
      n: +n,
      due,
      close: close || null,
      charges:inputDecimal(charges||0,2,10),
      interest: inputDecimal(interest || 0, 2, 10),
      paid: +paid,
    };
    if (D(out.plan.interest).plus(out.plan.charges).gte(amount) || D(amount).mul(100).lt(n))
      fail('Revisá costo y cantidad de cuotas');
  }
  return out;
}
function schedule(t) {
  const { n, due, paid, interest,charges=0,close } = t.meta.plan;
  const cost=D(interest).plus(charges);
  const divide = (value, i) => {
    const cents = D(value).mul(100);
    return cents
      .div(n)
      .floor()
      .plus(cents.mod(n).gt(i) ? 1 : 0)
      .div(100);
  };
  const [year, month, d] = due.split('-').map(Number);
  const rows = Array.from({ length: n }, (_, i) => {
    const date = new Date(Date.UTC(year, month + i, 0));
    date.setUTCDate(Math.min(d, date.getUTCDate()));
    const total = divide(t.amount, i);
    let closing=null;
    if(close){
      const [y,m,d]=close.split('-').map(Number);
      const cut=new Date(Date.UTC(y,m+i,0));
      cut.setUTCDate(Math.min(d,cut.getUTCDate()));closing=day(cut);
    }
    return {
      closing,date: day(date),
      number: i + 1,
      amount: money(total),
      paid: i < paid,
      principal: money(total.minus(divide(cost, i))),
    };
  });
  return {
    rows,cost:money(cost),
    pending: money(sum(rows.slice(paid).map((r) => r.principal))),
    status: paid === n ? 'Pagada' : 'Pendiente',
  };
}
async function metadata(db, uid, body, old = {}) {
  const t = { ...old, ...body };
  if (body.paymentType && !['EFECTIVO', 'CREDITO', 'DEBITO', 'TRANSFERENCIA'].includes(body.paymentType))
    fail('Medio de pago inválido');
  if (body.meta === null) fail('Clasificación inválida');
  if (body.date && typeof body.date !== 'string') fail('Fecha inválida');
  const refund = t.type === 'INCOME' && t.isReimbursement === true;
  if (body.isReimbursement !== undefined && typeof body.isReimbursement !== 'boolean')
    fail('Reembolso inválido');
  const originalId = refund ? t.originalId || null : null;
  if (originalId) {
    if (typeof originalId !== 'string' || originalId === old.id) fail('Gasto inválido');
    const source = await db.transaction.findFirst({
      where: {
        id: originalId,
        userId: uid,
        type: 'EXPENSE',
        transferId: null,
        currency: t.currency || 'ARS',
      },
      include: { refunds: true },
    });
    if (
      !source ||
      (await db.investmentOperation.findFirst({ where: { gainTransactionId: originalId } })) ||
      day(source.date) > day(t.date) ||
      sum(source.refunds.filter((r) => r.id !== old.id).map((r) => r.amount))
        .plus(t.amount)
        .gt(source.amount)
    )
      fail('Gasto incompatible o reintegro superior al saldo');
  }
  if (
    old.refunds?.length &&
    (t.type !== 'EXPENSE' ||
      old.currency !== t.currency ||
      (old.accountId||null)!==(t.accountId||null) || (old.sharedAccountId||null)!==(t.sharedAccountId||null) ||
      sum(old.refunds.map((r) => r.amount)).gt(t.amount) ||
      old.refunds.some((r) => day(r.date) < day(t.date)))
  )
    fail('Revisá primero los reintegros vinculados');
  const meta = t.meta ? validateMeta(t.meta, t.type, t.amount, refund) : undefined;
  if (meta?.plan && meta.plan.due < day(t.date)) fail('Vencimiento anterior a la compra');
  return { originalId, isReimbursement: refund, meta };
}
function warnings(rows, today = localDay()) {
  const alerts = [],
    seen = new Map(),
    groups = new Map(),
    origins = new Map();
  for (const t of rows) {
    if (t.transferId) continue;
    const text = (t.comment || '').toLowerCase(),
      cat = t.category?.name || '',
      account = t.account || t.sharedAccount;
    const warn = (reason, other) => alerts.push({ id: t.id, reason, other: other?.id });
    const key = [day(t.date), D(t.amount).toString(), t.type].join('/');
    const list = seen.get(key) || [];
    const other = list.find(
      (r) =>
        r.id !== t.id &&
        ((r.categoryId === t.categoryId &&
          r.accountId === t.accountId &&
          r.sharedAccountId === t.sharedAccountId &&
          r.paymentType === t.paymentType) ||
          text.split(/\s+/).some((w) => w.length >= 4 && r.comment?.toLowerCase().includes(w))),
    );
    if (other)
      warn(other.currency === t.currency ? 'Posible duplicado' : 'Mismo importe en distinta moneda', other);
    list.push(t);
    seen.set(key, list);
    if (t.meta?.origin) {
      if (origins.has(t.meta.origin)) warn('Origen repetido', origins.get(t.meta.origin));
      origins.set(t.meta.origin, t);
    }
    if (!account || !cat || !t.currency || !D(t.amount).gt(0)) warn('Datos incompletos');
    if (
      t.category?.type !== t.type ||
      (/alquiler/i.test(cat) && /supermercado|carrefour|coto|jumbo/.test(text))
    )
      warn('Revisar categoría');
    if (t.paymentType && (account?.accountType === 'CREDIT') !== (t.paymentType === 'CREDITO'))
      warn('Cuenta y medio de pago incompatibles');
    if (t.isReimbursement && !t.originalId) warn('Reintegro pendiente de vinculación');
    if (!t.isReimbursement && t.type === 'INCOME' && /reintegro|reembolso|devolución/.test(text))
      warn('Posible reintegro');
    if (
      t.type === 'EXPENSE' &&
      /transferencia (propia|interna)|compra (de )?(usd|dólar)|inversión|suscripción|pago (de )?tarjeta/.test(
        text,
      )
    )
      warn('Posible movimiento patrimonial o pago duplicado');
    if (t.type === 'INCOME' && /rescate/.test(text) && t.meta?.classification !== 'Capital')
      warn('Separá capital y ganancia');
    const group = [t.categoryId, t.currency, t.type].join('/');
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(t);
  }
  for (const group of groups.values()) {
    if (group.length < 3) continue;
    const sorted = group.map((t) => D(t.amount)).sort((a, b) => a.cmp(b)),
      median = sorted[Math.floor(sorted.length / 2)];
    for (const t of group)
      if (D(t.amount).gt(median.mul(10)) || D(t.amount).lt(median.div(10)))
        alerts.push({ id: t.id, reason: 'Importe atípico' });
    const months = new Set(group.map((t) => day(t.date).slice(0, 7)));
    const recent = [1, 2, 3, 4].map((i) =>
      day(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - i, 1)).slice(0, 7),
    );
    if (group[0].type === 'EXPENSE' && !months.has(recent[0]) && recent.slice(1).every((m) => months.has(m)))
      alerts.push({ id: group[0].id, reason: 'Gasto habitual ausente en ' + recent[0] });
  }
  return alerts;
}
module.exports = { warnings, metadata, names, fail, schedule, day, validateMeta };
