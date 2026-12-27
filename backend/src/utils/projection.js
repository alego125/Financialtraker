const { decimal: D, money } = require('./decimal');
const { ratio } = require('./financeReport');
const { fail, day } = require('./quality');
const { dateBound } = require('./reportFilters');
function number(v, low = 0, high = 1e13) {
  if (v == null || v === '') return D(0);
  if (!/^-?\d{1,14}(\.\d{1,10})?$/.test(String(v)) || D(v).lt(low) || D(v).gt(high))
    fail('Importe o porcentaje inválido');
  return D(v);
}
function factor(v) {
  return number(v, -99, 500).div(100).plus(1);
}
function date(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(v)) fail('Fecha inválida');
  return dateBound(v);
}
function simulate(p) {
  const base = date(p.base + '-01'),
    due = date(p.due);
  if (due <= base || !['ARS', 'USD'].includes(p.currency) || !number(p.target).gt(0))
    fail('Revisá fecha y objetivo');
  const events = p.events || [],
    changes = p.changes || [];
  if (!Array.isArray(events) || !Array.isArray(changes) || events.length > 500 || changes.length > 600)
    fail('Demasiados conceptos');
  for (const e of events) {
    if (
      !e ||
      date(e.date) <= base ||
      !['Bono', 'Aguinaldo', 'Venta', 'Ingreso', 'Gasto'].includes(e.kind) ||
      !['USD', 'ARS'].includes(e.currency)
    )
      fail('Evento inválido');
    number(e.value);
  }
  for (const c of changes) {
    if (!c || !/^\d{4}-(0[1-9]|1[0-2])$/.test(c.month)) fail('Mes inválido');
  }
  const months = (due.getUTCFullYear() - base.getUTCFullYear()) * 12 + due.getUTCMonth() - base.getUTCMonth();
  if (months < 1 || months > 600) fail('Elegí entre 1 y 600 meses posteriores al mes base');
  const target = number(p.target).plus(number(p.costs)).plus(number(p.reserve));
  const initial = number(p.initial),
    fx = number(p.fx),
    end = number(p.fx12);
  const needsFx =
    (p.currency === 'USD' && (number(p.salary).gt(0) || number(p.expense).gt(0))) ||
    (p.currency === 'ARS' && number(p.usdExpense).gt(0)) ||
    events.some((e) =>
      ['Bono', 'Aguinaldo'].includes(e.kind) ? p.currency === 'USD' : e.currency !== p.currency,
    );
  if (!fx.gt(0) && (needsFx || end.gt(0))) fail('Falta cotización inicial');
  const growth = end.gt(0) ? end.div(fx).pow(D(1).div(12)) : factor(p.devaluation);
  function scenario(name, raise) {
    let capital = initial,
      salary = number(p.salary),
      expense = number(p.expense),
      rate = fx,
      ipc = D(1),
      sale = D(0),
      weight = D(0);
    let reached = capital.gte(target)
      ? day(new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0)))
      : null;
    const series = [];
    for (let i = 1; i <= months; i++) {
      const last = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + i + 1, 0));
      const month = day(last).slice(0, 7),
        change = changes.find((c) => c.month === month) || {};
      const occurs = (d) => {
        if (d && (!Number.isInteger(+d) || +d < 1 || +d > 31)) fail('Día del mes inválido');
        return month + '-' + String(Math.min(+d || 31, last.getUTCDate())).padStart(2, '0');
      };
      const inflation = factor(change.inflation || p.inflation);
      ipc = ipc.mul(inflation);
      expense = expense.mul(inflation);
      salary = salary.mul(factor(change.raise || raise));
      rate = rate.mul(change.devaluation ? factor(change.devaluation) : growth);
      const convert = (v, c) =>
        c === p.currency || v.isZero() ? v : c === 'ARS' ? v.div(rate) : v.mul(rate);
      if (last <= due) {
        const yieldFactor = factor(p.yield);
        capital = capital.mul(yieldFactor);
        sale = sale.mul(yieldFactor);
        weight = weight.mul(yieldFactor);
      }
      const flows = [
        [occurs(p.payDay), convert(salary, 'ARS')],
        [
          occurs(p.expenseDay),
          convert(expense, 'ARS')
            .plus(convert(number(p.usdExpense), 'USD'))
            .neg(),
        ],
        [occurs(p.saveDay), number(p.contribution)],
      ];
      if (occurs(p.saveDay) <= p.due) weight = weight.plus(1);
      for (const e of events.filter((e) => e.date.startsWith(month))) {
        const v = ['Bono', 'Aguinaldo'].includes(e.kind)
          ? convert(salary.mul(e.value).div(100), 'ARS')
          : convert(number(e.value), e.currency);
        flows.push([e.date, e.kind === 'Gasto' ? v.neg() : v, e.kind]);
      }
      for (const [date, value, kind] of flows.sort((a, b) => a[0].localeCompare(b[0]))) {
        if (date > p.due) continue;
        capital = capital.plus(value);
        if (kind === 'Venta') sale = sale.plus(value);
      }
      const cutoff = day(last > due ? due : last);
      if (capital.gte(target) && !reached) reached = cutoff;
      series.push({
        month,
        cutoff,
        rate: rate.gt(0) ? money(rate) : null,
        capital: money(capital),
        salary: money(salary),
        expense: money(expense),
        inflation: money(ipc.minus(1).mul(100)),
      });
    }
    const gap = target.gt(capital) ? target.minus(capital) : D(0);
    const extra = weight.gt(0)
      ? gap.div(weight).toDecimalPlaces(2, D(0).constructor.ROUND_CEIL).toNumber()
      : null;
    return {
      name,
      series,
      capital: money(capital),
      withoutSale: money(capital.minus(sale)),
      sale: money(sale),
      gap: money(gap),
      percent: ratio(capital, target),
      reached,
      extra,
      required: extra == null ? null : money(number(p.contribution).plus(extra)),
    };
  }
  return {
    growth: growth.minus(1).mul(100).toDecimalPlaces(8).toNumber(),
    scenarios: ['Conservador', 'Intermedio', 'Optimista', 'Personalizado'].map((name, i) =>
      scenario(name, [p.low, p.middle, p.high, p.raise][i]),
    ),
  };
}
module.exports = { simulate, factor, number, date };
