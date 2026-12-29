import {useSearchParams} from 'react-router-dom';
import {useDaily,today} from '../components/layout/daily';
import Quality from '../components/ui/Quality';
import TransactionModal from '../components/ui/TransactionModal';
const tabs={budgets:'Presupuestos',goals:'Metas',dues:'Cuotas',simulate:'Simulador',health:'Patrimonio'};
import Decimal from 'decimal.js-light';
import LoadingIndicator from '../components/ui/LoadingIndicator';
import RowActions from '../components/ui/RowActions';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Health from '../components/ui/Health';
import { useEffect, useState } from 'react';
import api from '../services/api';
import { formatCurrency, formatDate } from '../utils/format';

const currentMonth = () => {
  const date = new Date();
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0');
};
const defaultGoal = { currency: 'ARS', name: '', target: '', saved: '0', due: '' };
const message = error => error.response?.data?.error || 'No se pudo guardar el plan.';

function Progress({ label, value, limit, budget, currency = 'ARS', rate }) {
  const other = currency === 'USD' ? 'ARS' : 'USD';
  function equivalent(amount) {
    const original = new Decimal(amount);
    const result = currency === 'USD' ? original.times(rate) : original.div(rate);
    return formatCurrency(result.toFixed(2, Decimal.ROUND_HALF_UP), other);
  }
  const percent = Number(value) / Number(limit) * 100;
  const status = budget && percent >= 100 ? 'over' : budget && percent >= 80 ? 'warn' : budget ? 'ok' : 'goal';
  const text = budget ? (percent > 100 ? 'Presupuesto superado' : percent === 100 ? 'Límite alcanzado' : percent >= 80 ? 'Cerca del límite' : 'Dentro del límite') : (percent >= 100 ? 'Meta alcanzada' : '');
  const rounded = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 }).format(percent) + '%';
  return <div className={`plan-progress plan-progress-${status}`}>
    <div className="plan-progress-summary">
      {!budget && <strong>{currency}</strong>}
      <strong>{formatCurrency(value, currency)}</strong><span>de {formatCurrency(limit, currency)}</span>
    </div>
    {!budget && (Number(rate) > 0 ?
      <div className="plan-progress-summary">
        <strong>≈ {other}</strong>
        <strong>{equivalent(value)}</strong><span>de {equivalent(limit)}</span>
      </div> :
      <p className="text-muted text-sm">Guardá una cotización de referencia para ver el equivalente en {other}.</p>
    )}
    <progress max={100} value={Math.min(100, percent)} aria-label={label} aria-valuetext={rounded} />
    <div className="plan-progress-summary"><span>{text}</span><strong>{rounded}</strong></div>
  </div>;
}

export default function PlanningPage() {
  const [params,navigate]=useSearchParams();
  const tab=Object.hasOwn(tabs,params.get('tab'))?params.get('tab'):'budgets';
  const {daily,refresh:updateDaily}=useDaily();
  const [accounts,setAccounts]=useState([]);
  const [seed,setSeed]=useState(null);
  const [tx,edit]=useState(null);
  const [month, setMonth] = useState(currentMonth);
  const [plan, setPlan] = useState(null);
  const [categories, setCategories] = useState([]);
  const [fxSource,setSource]=useState('Manual');
  const [revision,refresh]=useState(0);
  const [history, setHistory] = useState(null);
  const [budgetForm, setBudget] = useState({ categoryId: '', limit: '' });
  const [goalForm, setGoal] = useState(defaultGoal);
  const [rate, setRate] = useState('');
  const [removal, setRemoval] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [messageText, setMessage] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api.get('/accounts',{signal:controller.signal}).then(r=>setAccounts(r.data.filter(a=>a.accountType==='REGULAR'))).catch(()=>{if(!controller.signal.aborted)setError('No se pudieron consultar las cuentas.')});
    Promise.all([api.get('/planning', { signal: controller.signal }), api.get('/categories', { signal: controller.signal })])
      .then(([response, categoryResponse]) => {
        if (controller.signal.aborted) return;
        setPlan(response.data);
        setRate(response.data.exchangeRate ?? '');
        setCategories(categoryResponse.data.filter(category => category.type === 'EXPENSE'));
      }).catch(error => {
        if (!controller.signal.aborted) setError(error.response?.status === 404
          ? 'El servidor todavía está actualizando la planificación.' : 'No se pudo consultar el plan.');
      });
    return () => controller.abort();
  }, [reload]);

  useEffect(() => {
    const controller = new AbortController();
    setHistory(null);
    api.get('/planning/budgets', { params: { month,fxSource }, signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setHistory({ month, ...data });
    }).catch(() => {
      if (!controller.signal.aborted) setHistory({ month, error: true });
    });
    return () => controller.abort();
  }, [month, reload,plan,fxSource,revision]);

  async function save(change, done) {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    const { budgets, goals, exchangeRate } = plan;
    const previous = { budgets, goals, exchangeRate };
    try {
      const { data } = await api.put('/planning', { ...previous, ...change, previous });
      setPlan(data);
      updateDaily();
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
    const budgets = plan.budgets.filter(item => item.month !== month || item.categoryId !== budgetForm.categoryId);
    save({ budgets: [...budgets, { ...budgetForm, month }] }, () => setBudget({ categoryId: '', limit: '' }));
  }

  function submitGoal(event) {
    event.preventDefault();
    const id = goalForm.id || crypto.randomUUID();
    const goal = { ...goalForm, id };
    const goals = goalForm.id ? plan.goals.map(item => item.id === id ? goal : item) : [...plan.goals, goal];
    save({ goals }, () => setGoal(defaultGoal));
  }

  function remove(text, change) {
    setRemoval({ text, change });
  }

  const period = history?.month === month ? history : null;
  const {used,budgeted,overLimit,missingRate}=period||{};
  const monthBudgets = (plan?.budgets || []).filter(item=>item.month===month);
  return <div className="p-4 sm:p-6 lg:p-8 space-y-6">
    <header><h1 className="text-3xl font-bold">Planificación</h1><p className="text-muted text-sm mt-1">Presupuestos, metas y conversión de monedas.</p></header>
    <nav className="daily-tabs" aria-label="Planificación">{Object.entries(tabs).map(([key,name])=>
      <button key={key} aria-pressed={tab===key} onClick={()=>{setMessage('');setSeed(null);navigate({tab:key})}}>{name}</button>)}</nav>
    {tab==='health'&&<label>Mes de referencia<input className="input" type="month" value={month} onChange={e=>e.target.value&&setMonth(e.target.value)}/></label>}
    {['health','simulate'].includes(tab)&&<Health key={tab} simulate={tab==='simulate'} seed={seed} month={month} onChange={()=>{refresh(n=>n+1);updateDaily()}}/>}
    {tab==='dues'&&<Quality expanded edit={edit} version={revision}/>}
    {tx&&<TransactionModal open transaction={tx} onClose={()=>edit(null)} onSaved={()=>{refresh(n=>n+1);updateDaily()}}/>}
    {error && <p className="text-expense" role="alert">{error}</p>}
    {messageText && <p className="text-income" role="status">{messageText}</p>}
    {error && !busy && <button className="btn-secondary" onClick={() => { setError(''); setReload(value => value + 1); }}>Volver a cargar</button>}
    {!plan && !error && <LoadingIndicator variant="page" label="Cargando planificación…" />}
    {plan && <div className="grid gap-4">
      {tab==='budgets'&&period?.items && budgeted > 0 && <section className="card section-summary finance-panel finance-budget-summary">
        <div><h2>{used > budgeted ? 'Exceso del presupuesto mensual' : 'Disponible en el presupuesto mensual'}</h2>
          <strong>{formatCurrency(period.difference)}</strong>
          <p>{missingRate?'Resultado parcial por cotizaciones pendientes.':overLimit > 0 ? `${overLimit} ${overLimit === 1 ? 'categoría supera' : 'categorías superan'} su límite.` : 'Todas las categorías están dentro de su límite.'}</p>
        </div>
        <div><Progress label="Presupuesto mensual" budget value={used} limit={budgeted} />
          {missingRate && <p>Gastos en USD pendientes de conversión.</p>}
        </div>
      </section>}
      {['goals','budgets'].includes(tab)&&<section className="card overview-panel space-y-4">
        <h2 className="font-semibold">Tipo de cambio de referencia</h2>
        <form className="plan-form" onSubmit={event => { event.preventDefault(); save({ exchangeRate: rate || null }); }}>
          <label>ARS por USD <input className="input" type="number" min=".0001" step=".0001" max="99999999.9999" value={rate} onChange={event => setRate(event.target.value)} /></label>
          <button className="btn-primary" disabled={busy}>Guardar cotización</button>
        </form>
        <p className="text-muted text-sm">El presupuesto usa la cotización efectiva de cada gasto o la del día. Podés aplicar la referencia fija a todo el mes de forma explícita.</p>
      </section>}
      {tab==='budgets'&&<section className="card overview-panel space-y-4">
        <h2 className="font-semibold">Presupuestos por categoría</h2>
        <label>Conversión de gastos USD<select className="input" value={fxSource} onChange={e=>setSource(e.target.value)}>
          {['Manual','MEP','Oficial'].map(k=><option key={k} value={k}>{k} histórica</option>)}
          <option value="reference" disabled={!plan.exchangeRate}>Referencia fija para todo el mes</option>
        </select></label>
        <label className="plan-month">Mes <input className="input" type="month" required value={month} onChange={event => { if (event.target.value) setMonth(event.target.value); }} /></label>
        <form className="plan-form" onSubmit={submitBudget}>
          <label>Categoría <select className="input" required value={budgetForm.categoryId} onChange={event => setBudget({ ...budgetForm, categoryId: event.target.value })}>
            <option value="">Elegí una categoría</option>
            {categories.map(category => <option value={category.id} key={category.id}>{category.name}</option>)}
          </select></label>
          <label>Límite en ARS <input className="input" required type="number" min=".01" step=".01" max="9999999999.99" value={budgetForm.limit} onChange={event => setBudget({ ...budgetForm, limit: event.target.value })} /></label>
          <button className="btn-primary" disabled={busy || !categories.length}>Guardar presupuesto</button>
        </form>
        {!categories.length && <p className="text-muted text-sm">Creá una categoría de gasto para asignarle un presupuesto.</p>}
        {!plan.budgets.some(item => item.month === month) && <p className="text-muted text-sm">Todavía no hay presupuestos para este mes.</p>}
        {monthBudgets.map(item => {
          const category=categories.find(c=>c.id===item.categoryId),name=category?.name||'Categoría eliminada';
          const {spent,pending}=period?.items?.find(r=>r.categoryId===item.categoryId)||{};
          return <article className="plan-item" key={item.categoryId}>
            <header><h3>{name}</h3>
              {!busy && <RowActions name="planning-actions" actions={[
                ...(category ? [{ label: 'Editar presupuesto', icon: 'edit', action: () => setBudget({ categoryId: item.categoryId, limit: item.limit }) }] : []),
                { label: 'Eliminar presupuesto', icon: 'trash', danger: true, action: () => remove('¿Eliminar este presupuesto?', { budgets: plan.budgets.filter(entry => entry !== item) }) },
              ]} />}
            </header>
            {period?.items ? <>
              <Progress label={name} budget value={spent} limit={item.limit} />
              {pending > 0 && <p className="text-muted text-sm">Falta la cotización para incluir {formatCurrency(pending, 'USD')}.</p>}
            </> : period?.error
              ? <p role="alert" className="text-muted text-sm">No se pudo consultar el gasto del mes.</p>
              : <LoadingIndicator variant="inline" label="Cargando gastos…" />}
          </article>;
        })}
      </section>}
      {tab==='goals'&&<section className="card overview-panel space-y-4">
        <h2 className="font-semibold">Metas de ahorro</h2>
        {!plan.goalCurrencies?.includes('USD') && <p role="status">El servidor todavía no admite guardar metas en USD. Volvé a cargar la página después de la actualización.</p>}
        {Number(plan.exchangeRate) > 0 && <p className="text-muted text-sm">
          Equivalencias al cambio de referencia guardado de {formatCurrency(plan.exchangeRate, 'ARS', 4)} por USD.
        </p>}
        <form className="plan-form" onSubmit={submitGoal}>
          <label>Moneda de la meta
            <select className="input" value={goalForm.currency || 'ARS'} disabled={!!goalForm.id}
              onChange={event => setGoal({ ...goalForm, currency: event.target.value, accountId:undefined })}>
              <option value="ARS">ARS · Pesos</option>
              <option value="USD" disabled={!plan.goalCurrencies?.includes('USD')}>USD · Dólares</option>
            </select>
          </label>
          <label>Nombre <input className="input" required maxLength={80} value={goalForm.name} onChange={event => setGoal({ ...goalForm, name: event.target.value })} /></label>
          <label>Objetivo en {goalForm.currency || 'ARS'} <input className="input" required type="number" min=".01" step=".01" max="9999999999.99" value={goalForm.target} onChange={event => setGoal({ ...goalForm, target: event.target.value })} /></label>
          <label>Origen del ahorro<select className="input" value={goalForm.accountId||''} onChange={e=>setGoal({...goalForm,accountId:e.target.value||undefined})}>
            <option value="">Aportes manuales</option>
            {accounts.map(a=><option key={a.id} value={a.id} disabled={plan.goals.some(g=>g.id!==goalForm.id&&g.accountId===a.id&&(g.currency||'ARS')===(goalForm.currency||'ARS'))}>{a.name}</option>)}
            {goalForm.accountId&&!accounts.some(a=>a.id===goalForm.accountId)&&<option value={goalForm.accountId}>Cuenta no disponible</option>}
          </select></label>
          {goalForm.accountId?<p className="text-sm">Se usa el saldo positivo actual de la cuenta en esa moneda. Los aportes manuales quedan guardados aparte.</p>:<label>Ahorrado en {goalForm.currency || 'ARS'} <input className="input" required type="number" min="0" step=".01" max="9999999999.99" value={goalForm.saved} onChange={event => setGoal({ ...goalForm, saved: event.target.value })} /></label>}
          <label>Fecha objetivo <input className="input" required type="date" value={goalForm.due} onChange={event => setGoal({ ...goalForm, due: event.target.value })} /></label>
          <button className="btn-primary" disabled={busy}>{goalForm.id ? 'Actualizar meta' : 'Crear meta'}</button>
          {goalForm.id && <button className="btn-secondary" type="button" onClick={() => setGoal(defaultGoal)}>Cancelar</button>}
        </form>
        {!plan.goals.length && <p className="text-muted text-sm">Todavía no hay metas.</p>}
        {plan.goals.map(item => {
          const amount=item.accountId?daily?.goals.find(g=>g.id===item.id&&g.accountId===item.accountId)?.saved:item.saved;
          return <article className="plan-item" key={item.id}>
          <header><div><h3>{item.name}</h3><small>{formatDate(item.due)}</small></div>
            {!busy && <RowActions name="planning-actions" actions={[
              { label: 'Editar meta', icon: 'edit', action: () => setGoal(item) },
              { label: 'Eliminar meta', icon: 'trash', danger: true, action: () => remove('¿Eliminar esta meta?', { goals: plan.goals.filter(entry => entry.id !== item.id) }) },
            ]} />}
          </header>
          {item.accountId&&<p>{accounts.find(a=>a.id===item.accountId)?.name}</p>}
          {amount==null?<p>Revisá la cuenta vinculada para ver el saldo.</p>:<>
          <Progress label={item.name} value={amount} limit={item.target} currency={item.currency} rate={plan.exchangeRate} />
          <div className="flex gap-2 flex-wrap mt-2">
            {!item.accountId&&<button className="btn-secondary" disabled={busy} onClick={()=>{
              const value=window.prompt('Aporte en '+(item.currency||'ARS')+'. Solo actualiza la meta, sin mover dinero entre cuentas.');
              if(value==null)return;
              const n=value.trim().replace(',','.');
              if(!/^\d{1,10}(\.\d{1,2})?$/.test(n)||Number(n)<=0)return setError('Ingresá un aporte positivo con hasta dos decimales.');
              const saved=new Decimal(amount).plus(n).toFixed(2);
              save({goals:plan.goals.map(g=>g.id===item.id?{...g,saved}:g)},()=>{if(goalForm.id===item.id)setGoal({...goalForm,saved})});
            }}>Registrar aporte</button>}
            <button className="btn-secondary" onClick={()=>{
              const date=new Date(today().slice(0,7)+'-01T00:00Z');date.setUTCMonth(date.getUTCMonth()-1);
              setSeed({name:item.name,initial:amount,target:item.target,due:item.due,currency:item.currency||'ARS',base:date.toISOString().slice(0,7)});
              navigate({tab:'simulate'});
            }}>Simular meta</button>
          </div></>}
        </article>})}
      </section>}
    </div>}
    {removal && <ConfirmDialog title="Eliminar" onClose={() => setRemoval(null)} onConfirm={() => save(removal.change)}>{removal.text}</ConfirmDialog>}
  </div>;
}
