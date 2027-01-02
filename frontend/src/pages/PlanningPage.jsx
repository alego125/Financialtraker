import useUsdSavings from '../hooks/useUsdSavings';
import { useLocation } from 'react-router-dom';
import LoadingStatus from '../components/ui/LoadingStatus';
import { useEffect, useState } from 'react';
import api from '../services/api';
import BudgetAlerts from '../components/BudgetAlerts';
import Modal from '../components/ui/Modal';
import { adjacentMonth, copyBudgets, monthlyBudgets } from '../utils/budgets';
import { formatCurrency, formatDate, formatMonth } from '../utils/format';

import { reportingDay, withoutBudget } from '../utils/reporting';

const currentMonth = () => reportingDay().slice(0, 7);
const defaultGoal = { currency: 'ARS', name: '', target: '', saved: '0', due: '' };
const message = error => error.response?.data?.error || 'No se pudo guardar el plan.';

function Progress({ label, value, limit, budget, currency = 'ARS' }) {
  const percent = Math.max(0, Number(value)) / Number(limit) * 100;
  const status = budget && percent >= 100 ? 'over' : budget && percent >= 80 ? 'warn' : budget ? 'ok' : 'goal';
  const text = budget ? (percent > 100 ? 'Presupuesto superado' : percent === 100 ? 'Límite alcanzado' : percent >= 80 ? 'Cerca del límite' : 'Dentro del límite') : (percent >= 100 ? 'Meta alcanzada' : '');
  const rounded = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 }).format(percent) + '%';
  return <div className={`plan-progress plan-progress-${status}`}>
    <div className="plan-progress-summary"><strong>{formatCurrency(value, currency)}</strong><span>de {formatCurrency(limit, currency)}</span></div>
    <progress max={100} value={Math.min(100, percent)} aria-label={label} aria-valuetext={rounded} />
    <div className="plan-progress-summary"><span>{text}</span><strong>{rounded}</strong></div>
  </div>;
}

export default function PlanningPage() {
  const location = useLocation();
  return <Plan key={location.key} target={location.state?.budgetAlert} />;
}

function Plan({ target }) {
  const [month, setMonth] = useState(currentMonth);
  const [copyOpen, setCopyOpen] = useState(false);
  const [replace, setReplace] = useState(false);
  const [plan, setPlan] = useState(null);
  const [partnershipId, setPartnershipId] = useState(target?.partnershipId || '');
  const categories = plan?.categories ?? [];
  const editable = plan?.canEditBudgets === true;
  const [budgetForm, setBudget] = useState({ categoryId: '', limit: '' });
  const [goalForm, setGoal] = useState(defaultGoal);
  const usesUsd = !!plan && (goalForm.currency === 'USD' || plan.goals.some(goal => goal.currency === 'USD'));
  const savings = useUsdSavings(usesUsd || !!plan?.partnershipId && !editable, plan?.partnershipId);

  // Refresh the shared target on the read-only side without resetting personal drafts.
  useEffect(() => {
    if (!savings.usdGoals || editable) return;
    setPlan(previous => previous?.partnershipId && previous.partnershipId === savings.partnershipId
      ? { ...previous, goals: [...previous.goals.filter(goal => goal.currency !== 'USD'), ...savings.usdGoals] }
      : previous);
  }, [savings.usdGoals, savings.partnershipId, editable]);
  const [rate, setRate] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [messageText, setMessage] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setPlan(null);
    api.get('/planning', { params: { month, partnershipId: partnershipId || undefined }, signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        setPlan(data);
        setRate(data.exchangeRate ?? '');
      }).catch(error => {
        if (!controller.signal.aborted) setError(error.response?.data?.error || 'No se pudo consultar el plan.');
      });
    return () => controller.abort();
  }, [month, partnershipId, reload]);

  useEffect(() => {
    if (!target || !plan || month !== currentMonth() || plan.partnershipId !== target.partnershipId) return;
    const el = document.getElementById(target.categoryId ? 'budget-' + target.categoryId : 'plan-rate');
    if (el) {
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: 'center' });
    }
  }, [target, !!plan, month, partnershipId]);

  async function save(change, done) {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    const { budgets, goals, exchangeRate } = plan;
    const previous = { budgets, goals, exchangeRate };
    try {
      const { data } = await api.put('/planning', { ...previous, ...change, previous }, { params: { month, partnershipId: plan.partnershipId } });
      setPlan(data);
      setRate(data.exchangeRate ?? '');
      setMessage('Cambios guardados.');
      done?.();
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  }

  function submitBudget(event) {
    event.preventDefault();
    const budgets = withoutBudget(plan.budgets, month, budgetForm.categoryId);
    save({ budgets: [...budgets, { ...budgetForm, month }] }, () => setBudget({ categoryId: '', limit: '' }));
  }

  function submitGoal(event) {
    event.preventDefault();
    const id = goalForm.id || crypto.randomUUID();
    const { name, target, due, currency, saved } = goalForm;
    const goal = { name, target, due, id, ...(currency === 'USD' ? { currency } : { saved }) };
    const goals = goalForm.id ? plan.goals.map(item => item.id === id ? goal : item) : [...plan.goals, goal];
    save({ goals }, () => setGoal(defaultGoal));
  }

  function remove(text, change) {
    if (confirm(text)) save(change, () => {
      if (change.goals && !change.goals.some(item => item.id === goalForm.id)) setGoal(defaultGoal);
      if (change.budgets && !change.budgets.some(item => item.month === month && item.categoryId === budgetForm.categoryId)) setBudget({ categoryId: '', limit: '' });
    });
  }

  function selectMonth(value) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return;
    setError('');
    setMonth(value);
    setBudget({ categoryId: '', limit: '' });
    setMessage('');
  }

  const monthBudgets = monthlyBudgets(plan, month);
  const from = monthBudgets.some(item => item.category) ? month : adjacentMonth(month, -1);
  const copy = copyBudgets(plan?.budgets || [], categories, from, replace);
  const canCopy = copy.to && (copy.added > 0 || copy.conflicts > 0);
  function applyCopy() {
    save({ budgets: copy.budgets }, () => {
      selectMonth(copy.to);
      setCopyOpen(false);
      setMessage('Presupuestos copiados a ' + formatMonth(copy.to) + '.');
    });
  }

  const used = monthBudgets.reduce((total, item) => total + Math.round(item.spent * 100), 0) / 100;
  const budgeted = monthBudgets.reduce((total, item) => total + Math.round(Number(item.limit) * 100), 0) / 100;
  const overLimit = monthBudgets.filter(item => item.spent > Number(item.limit)).length;
  const missingRate = !plan?.exchangeRate && monthBudgets.some(item => item.usd > 0);


  return <div className="p-4 sm:p-6 lg:p-8 space-y-6">
    <header><h1 className="text-3xl font-bold">Planificación</h1><p className="text-muted text-sm mt-1">Presupuestos, metas y conversión de monedas.</p></header>
    {error && <p className="text-expense" role="alert">{error}</p>}
    {messageText && <p className="text-income" role="status">{messageText}</p>}
    {error && !busy && <button className="btn-secondary" onClick={() => { setError(''); setPartnershipId(''); setGoal(defaultGoal); setCopyOpen(false); setBudget({ categoryId: '', limit: '' }); setReload(value => value + 1); }}>Volver a cargar</button>}
    {!plan && !error && <LoadingStatus variant="card">Cargando plan…</LoadingStatus>}
    {plan && <div className="grid grid-cols-1 gap-4">
      {plan.partnershipId && <section className="card overview-panel space-y-2">
        <h2 className="font-semibold">Presupuesto compartido con {plan.partnerships.find(link => link.id === plan.partnershipId)?.name}</h2>
        {plan.partnerships.length > 1 && <label>Vínculo
          <select className="input" value={plan.partnershipId} disabled={busy} onChange={e => { setPartnershipId(e.target.value); setGoal(defaultGoal); selectMonth(month); }}>
            {plan.partnerships.map(link => <option key={link.id} value={link.id}>{link.name}</option>)}
          </select>
        </label>}
        <p className="text-sm">{editable ? 'Vos administrás los límites y la cotización.' : 'Solo lectura. ' + plan.manager + ' administra los límites y la cotización.'}</p>
        <p className="text-muted text-sm">Sumamos los gastos de ambos en las categorías del presupuesto que tienen el mismo nombre. Las metas en USD son de ambos. Las metas en pesos son personales.</p>
      </section>}
      <div className="plan-form">
        <label className="plan-month">Mes <input className="input" type="month" required disabled={busy} value={month} onChange={event => selectMonth(event.target.value)} /></label>
        {editable && <button type="button" className="btn-secondary" disabled={busy || !canCopy}
          onClick={() => { setReplace(false); setError(''); setCopyOpen(true); }}>
          {from === month && copy.to ? 'Copiar presupuesto a ' + formatMonth(copy.to) : 'Usar presupuesto del mes anterior'}
        </button>}
      </div>
      {editable && !canCopy && copy.to && <p className="text-muted text-sm">
        {from === month ? 'El mes siguiente ya tiene estos límites.' : 'No hay límites activos para copiar del mes anterior.'}
      </p>}
      {editable && copyOpen && <Modal open busy={busy} size="sm" title="Copiar presupuesto" onClose={() => setCopyOpen(false)}>
        <div className="space-y-4">
          <p>De <strong>{formatMonth(from)}</strong> a <strong>{formatMonth(copy.to)}</strong></p>
          <p>{copy.added === 1 ? 'Se agregará un límite nuevo.' : copy.added ? 'Se agregarán ' + copy.added + ' límites nuevos.' : 'Todas las categorías ya tienen un límite.'} Los gastos y las metas se mantienen sin cambios.</p>
          {copy.conflicts > 0 && <label className="flex gap-2 items-start">
            <input className="mt-1" type="checkbox" disabled={busy} checked={replace} onChange={event => setReplace(event.target.checked)} />
            Reemplazar los límites diferentes del mes de destino ({copy.conflicts})
          </label>}
          {copy.budgets.length > 150 && <p role="alert">La copia superaría el máximo de 150 presupuestos del plan.</p>}
          {error && <p role="alert" className="text-expense">{error}</p>}
          <div className="flex flex-wrap gap-2 justify-end">
            <button className="btn-secondary" disabled={busy} onClick={() => setCopyOpen(false)}>Cancelar</button>
            <button className="btn-primary" disabled={busy || (!copy.added && !replace) || copy.budgets.length > 150} onClick={applyCopy}>
              {busy ? 'Copiando…' : 'Aplicar presupuesto'}
            </button>
          </div>
        </div>
      </Modal>}
      <BudgetAlerts items={monthBudgets} month={month} />
      {!missingRate && budgeted > 0 && <section className="card finance-panel finance-budget-summary">
        <div><h2>{used > budgeted ? 'Exceso del presupuesto mensual' : 'Disponible en el presupuesto mensual'}</h2>
          <strong>{formatCurrency(Math.abs(budgeted - used))}</strong>
          <p>{overLimit > 0 ? `${overLimit} ${overLimit === 1 ? 'categoría supera' : 'categorías superan'} su límite.` : 'Ninguna categoría superó su límite.'}</p>
        </div>
        <div><Progress label="Presupuesto mensual" budget value={used} limit={budgeted} />
        </div>
      </section>}
      <section id="plan-rate" tabIndex={-1} className="card overview-panel space-y-4">
        <h2 className="font-semibold">Tipo de cambio de referencia</h2>
        {editable ? <form className="plan-form" onSubmit={event => { event.preventDefault(); save({ exchangeRate: rate || null }); }}>
          <label>ARS por USD <input className="input" type="number" min=".0001" step=".0001" max="99999999.9999" value={rate} onChange={event => setRate(event.target.value)} /></label>
          <button className="btn-primary" disabled={busy}>Guardar cotización</button>
        </form> : <p>{plan.exchangeRate ? '1 USD = ' + Number(plan.exchangeRate).toLocaleString('es-AR', { maximumFractionDigits: 4 }) + ' ARS' : 'Sin cotización registrada.'}</p>}
        <p className="text-muted text-sm">La cotización convierte el gasto USD de los presupuestos. Las transferencias conservan el tipo de cambio registrado.</p>
      </section>
      <section className="card overview-panel space-y-4">
        <h2 className="font-semibold">Presupuestos por categoría</h2>
        {editable && <form className="plan-form" onSubmit={submitBudget}>
          <label>Categoría <select aria-label="Categoría" className="input" required value={budgetForm.categoryId} onChange={event => setBudget({ ...budgetForm, categoryId: event.target.value })}>
            <option value="">Elegí una categoría</option>
            {categories.map(category => <option value={category.id} key={category.id}>{category.name}</option>)}
          </select></label>
          <label>Límite en ARS <input className="input" required type="number" min=".01" step=".01" max="9999999999.99" value={budgetForm.limit} onChange={event => setBudget({ ...budgetForm, limit: event.target.value })} /></label>
          <button className="btn-primary" disabled={busy || !categories.length}>Guardar presupuesto</button>
        </form>}
        {editable && !categories.length && <p className="text-muted text-sm">Creá una categoría de gasto para asignarle un presupuesto.</p>}
        {!plan.budgets.some(item => item.month === month) && <p className="text-muted text-sm">Todavía no hay presupuestos para este mes.</p>}
        {monthBudgets.map(item => {
          const { category, name, spent, usd } = item;
          return <article className="plan-item" id={`budget-${item.categoryId}`} tabIndex={-1} key={item.categoryId}>
            <header><h3>{name}</h3>{editable && <div className="flex gap-2">
              {category && <button type="button" className="btn-secondary" disabled={busy} onClick={() => setBudget({ categoryId: item.categoryId, limit: item.limit })}>Editar</button>}
              <button type="button" className="btn-danger" disabled={busy} onClick={() => remove('¿Eliminar este presupuesto?', {
                budgets: withoutBudget(plan.budgets, item.month, item.categoryId),
              })}>Eliminar</button>
            </div>}</header>
              {spent !== null ? <Progress label={name} budget value={spent} limit={item.limit} /> : <p>Límite de {formatCurrency(item.limit)}</p>}
              {usd > 0 && !plan.exchangeRate && <p className="text-muted text-sm">Falta la cotización para incluir {formatCurrency(usd, 'USD')}.</p>}

          </article>;
        })}
      </section>
      <section className="card overview-panel space-y-4">
        <h2 className="font-semibold">Metas de ahorro</h2>
        {plan.partnershipId && <p className="text-sm text-muted">{editable
          ? 'Al elegir USD, ambos verán el nombre, el objetivo, la fecha y el progreso de la meta.'
          : plan.manager + ' administra las metas en dólares de ambos. Podés crear tus propias metas en pesos.'}</p>}
        {usesUsd && <div className="rounded-xl bg-[var(--surface3)] p-4 space-y-1" role="status">
          <p className="text-sm">{plan.partnershipId ? 'Saldo neto en USD de ambos' : 'Saldo neto de tus cuentas en USD'}</p>
          {savings.error ? <div>No se pudo actualizar el saldo. <button type="button" className="btn-secondary" onClick={savings.retry}>Reintentar</button></div>
            : savings.total == null ? <LoadingStatus variant="compact">Consultando saldos…</LoadingStatus>
            : <strong className="text-xl">{formatCurrency(savings.total, 'USD')}</strong>}
          <p className="text-muted text-sm">Cada meta en USD usa el saldo actual completo{plan.partnershipId ? ' de las cuentas personales y compartidas de este vínculo' : ''}, descontando deudas. El dinero sigue en las cuentas.</p>
        </div>}
        <form className="plan-form" onSubmit={submitGoal}>
          <label>Nombre <input className="input" required maxLength={80} value={goalForm.name} onChange={event => setGoal({ ...goalForm, name: event.target.value })} /></label>
          <label>Moneda de la meta <select className="input" value={goalForm.currency} onChange={event => setGoal({ ...goalForm, currency: event.target.value })}>
            <option value="ARS">ARS</option>
            {editable && <option value="USD">{plan.partnershipId ? 'USD compartida' : 'USD'}</option>}
          </select></label>
          <label>Objetivo en {goalForm.currency} <input className="input" required type="number" min=".01" step=".01" max="9999999999.99" value={goalForm.target} onChange={event => setGoal({ ...goalForm, target: event.target.value })} /></label>
          {goalForm.currency === 'ARS' && <label>Ahorrado en ARS <input className="input" required type="number" min="0" step=".01" max="9999999999.99" value={goalForm.saved} onChange={event => setGoal({ ...goalForm, saved: event.target.value })} /></label>}
          <label>Fecha objetivo <input className="input" required type="date" value={goalForm.due} onChange={event => setGoal({ ...goalForm, due: event.target.value })} /></label>
          <button className="btn-primary" disabled={busy}>{goalForm.id ? 'Actualizar meta' : 'Crear meta'}</button>
          {goalForm.id && <button className="btn-secondary" type="button" onClick={() => setGoal(defaultGoal)}>Cancelar</button>}
        </form>
        {!plan.goals.length && <p className="text-muted text-sm">Todavía no hay metas.</p>}
        {plan.goals.map(item => <article className="plan-item" key={item.id}>
          <header><div><h3>{item.name}</h3><small>{formatDate(item.due)}</small>
            {plan.partnershipId && <p className="text-sm text-muted">{item.currency === 'USD' ? 'Meta compartida en USD' : 'Meta personal en ARS'}</p>}
          </div>{(editable || item.currency !== 'USD') && <div className="flex gap-2">
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => setGoal({ ...defaultGoal, ...item })}>Editar</button>
            <button type="button" className="btn-danger" disabled={busy} onClick={() => remove(plan.partnershipId && item.currency === 'USD' ? '¿Eliminar esta meta para ambos?' : '¿Eliminar esta meta?', {
              goals: plan.goals.filter(entry => entry.id !== item.id),
            })}>Eliminar</button>
          </div>}</header>
          {item.currency !== 'USD' ? <Progress label={item.name} value={item.saved} limit={item.target} />
            : savings.total == null ? <p>Objetivo de {formatCurrency(item.target, 'USD')}</p>
            : <>
              <Progress label={item.name} value={savings.total} limit={item.target} currency="USD" />
              {savings.total < Number(item.target) && <p className="text-sm text-muted">Faltan {formatCurrency(Number(item.target) - savings.total, 'USD')}</p>}
            </>}
        </article>)}
      </section>
    </div>}
  </div>;
}
