import {useDaily} from '../layout/daily';
import InputHelp from './InputHelp';
import Classification from './Classification';
import Icon from './Icon';
import { useState, useEffect, useId } from 'react';
import api from '../../services/api';
import Modal from './Modal';
import MiniCalculatorModal from './MiniCalculatorModal';

const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };

const getDefaultForm = () => ({
  type: 'EXPENSE', amount: '', comment: '',
  date: localToday(),
  categoryId: '', accountId: '', sharedAccountId: '',
  paymentType: '', currency: 'ARS', isReimbursement: false,
});

export default function TransactionModal({ open, onClose, onSaved, transaction, initial, fixedAccount, ledgerLayout = false }) {
  const formId = useId();
  const {prefs,notify,daily,refresh}=useDaily();
  const [more,expand]=useState(false);
  const [recent,history]=useState([]);
  useEffect(()=>{
    if(!open)return;
    const c=new AbortController();
    api.get('/transactions',{params:{limit:100},signal:c.signal}).then(({data})=>history(data.data)).catch(()=>{});
    return ()=>c.abort();
  },[open]);
  const [form, setForm]             = useState(getDefaultForm);
  const [categories, setCategories] = useState([]);
  const [accounts, setAccounts]     = useState([]);
  const [sharedAccounts, setShared] = useState([]);
  const [loading, setLoading]       = useState(false);
  const [error, setError]           = useState('');
  const [isBalanceError, setIsBalanceError] = useState(false);
  const [showPass, setShowPass]     = useState(false); // unused here but pattern is set
  const [showCalc, setShowCalc]     = useState(false);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    api.get('/categories', { signal: controller.signal }).then(r => setCategories(r.data))
      .catch(() => { if (!controller.signal.aborted) setError('No se pudieron cargar las categorías'); });
    return () => controller.abort();
  }, [open]);

  useEffect(() => {
    api.get('/accounts').then(r => setAccounts(r.data)).catch(() => {});
    api.get('/shared-accounts').then(r => setShared(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    if (transaction) {
      setForm({
        originalId:transaction.originalId,meta:transaction.meta||{},type: transaction.type,
        amount: String(parseFloat(transaction.amount)),
        comment: transaction.comment || '',
        date: transaction.date?.slice(0, 10) || localToday(),
        categoryId: transaction.categoryId || '',
        accountId: transaction.accountId || '',
        sharedAccountId: transaction.sharedAccountId || '',
        paymentType: transaction.paymentType || '',
        currency: transaction.currency || 'ARS',
        isReimbursement: transaction.isReimbursement || false,
      });
    } else {
      setForm({...getDefaultForm(),...initial});
    }
    setError('');
    setIsBalanceError(false);
    expand(!!transaction||!!initial?.isReimbursement||!!initial?.categoryId||!!prefs.advanced);
    setShowCalc(false);
  }, [transaction, open, initial]);

  const accountContext = transaction ? null : fixedAccount;
  const filteredCategories = categories.filter(c => c.type === form.type);

  const handleSubmit = async (e,confirm=false) => {
    e.preventDefault();
    if (!form.amount || parseFloat(form.amount) <= 0) return setError('Monto debe ser mayor a 0');
    if (!form.date) return setError('Fecha requerida');
    if (!form.categoryId) return setError('Categoría requerida');
    if (!accountContext && !form.accountId && !form.sharedAccountId) return setError('Seleccioná una cuenta');
    setError(''); setLoading(true);
    try {
      const accountId = accountContext ? (accountContext.isShared ? null : accountContext.account.id) : form.accountId || null;
      const sharedAccountId = accountContext ? (accountContext.isShared ? accountContext.account.id : null) : form.sharedAccountId || null;
      const payload = {
        ...form,confirm,
        amount: parseFloat(form.amount),
        accountId,
        sharedAccountId,
        paymentType: form.type === 'EXPENSE' ? (payment || null) : null,
      };
      if (transaction) {await api.put(`/transactions/${transaction.id}`, payload);refresh();}
      else {
        delete payload.template;
        const result=await api.post('/transactions', payload);
        notify(result.data,initial?.template);
      }
      onSaved(); onClose();
    } catch (err) {
      const code = err.response?.data?.code;
      if(code==='REVIEW'&&window.confirm(err.response.data.error+'. ¿Guardar de todas formas?'))return handleSubmit(e,true);
      setIsBalanceError(code === 'INSUFFICIENT_BALANCE');
      setError(err.response?.data?.error || err.response?.data?.errors?.[0]?.msg || 'Error al guardar');
    } finally { setLoading(false); }
  };

  const set = (k, v) => setForm(p => {
    const u = { ...p, [k]: v };
    if(k==='isReimbursement'){u.meta={...u.meta,parts:[],classification:'',frequency:''};u.originalId=null;}
    if (k === 'type') { u.categoryId = ''; u.paymentType = ''; u.isReimbursement = false; u.meta={};u.originalId=null; }
    if (k === 'accountId' && v) u.sharedAccountId = '';
    if (k === 'sharedAccountId' && v) u.accountId = '';
    return u;
  });

  const handleAccountSelect = (e) => {
    const val = e.target.value;
    if (!val) { setForm(p => ({ ...p, accountId: '', sharedAccountId: '' })); return; }
    const [type, id] = val.split('::');
    if (type === 'personal') setForm(p => ({ ...p, accountId: id, sharedAccountId: '' }));
    else setForm(p => ({ ...p, sharedAccountId: id, accountId: '' }));
  };

  const accountSelectValue = form.accountId
    ? `personal::${form.accountId}`
    : form.sharedAccountId ? `shared::${form.sharedAccountId}` : '';

  const selectedAccount = form.accountId
    ? accounts.find(a => a.id === form.accountId)
    : sharedAccounts.find(a => a.id === form.sharedAccountId);

  const formatBalance = (a) => {
    if (form.currency === 'USD') return `U$D ${parseFloat(a.currentBalanceUSD || 0).toLocaleString('es-AR', { minimumFractionDigits: 2 })}`;
    return `$ ${parseFloat(a.currentBalance || 0).toLocaleString('es-AR', { minimumFractionDigits: 2 })}`;
  };

  const typeLabel = { REGULAR: '', INVESTMENT: ' ', CREDIT: ' ' };

  const account=accountContext?.account||selectedAccount;
  const payment=form.paymentType || (!transaction ? account?.accountType==='CREDIT'?'CREDITO':/efectivo/i.test(account?.name||'')?'EFECTIVO':'' : '');
  const query=form.comment.trim().toLowerCase();
  const prior=recent.find(r=>r.type===form.type&&r.isReimbursement===form.isReimbursement&&query.length>=3&&r.comment?.toLowerCase().includes(query));
  const keyword=/carrefour|supermercado|coto/.test(query)?/supermercado|alimentación/i:/ypf|shell|combustible/.test(query)?/combustible|transporte/i:/sueldo|salario/.test(query)?/sueldo|salario/i:/netflix/.test(query)?/suscrip|entretenimiento/i:null;
  const suggested=filteredCategories.find(c=>c.id===prior?.categoryId)||filteredCategories.find(c=>keyword?.test(c.name));
  const formActions = (
    <div className={`flex flex-wrap gap-3 ${ledgerLayout ? 'justify-end px-4 py-3 sm:px-5' : 'pt-2'}`}>
      <button type="button" onClick={onClose} className={`btn-secondary ${ledgerLayout ? 'rounded-none' : 'flex-1'}`}>Cancelar</button>
      <button type="submit" form={formId} disabled={loading} className={`btn-primary ${ledgerLayout ? 'rounded-none' : 'flex-1'}`}>
        {loading ? 'Guardando...' : transaction ? 'Actualizar' : 'Crear'}
      </button>
    </div>
  );

  return (
    <Modal open={open} onClose={onClose} title={transaction ? 'Editar Transacción' : 'Nueva Transacción'}
      flush={ledgerLayout} size={ledgerLayout ? 'lg' : 'md'} footer={ledgerLayout ? formActions : undefined}>
      <div className={ledgerLayout ? 'p-4 sm:p-5 [&_.input]:rounded-none [&_.input]:border-[var(--field-border)] [&_button]:rounded-none [&_button[aria-pressed=true]]:border-[var(--rail-accent)] [&_button[aria-pressed=true]]:bg-[var(--rail-active)] [&_button[aria-pressed=true]]:text-[var(--rail-accent)]' : undefined}>
      {error && (
        <div role="alert" className={`rounded-xl px-4 py-2.5 text-sm mb-4 border ${
          isBalanceError
            ? 'bg-yellow-500/10 border-yellow-500/30 text-yellow-400'
            : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
        }`}>
          {isBalanceError && <span className="mr-1.5">⚠️</span>}
          {error}
        </div>
      )}
      <form id={formId} onSubmit={handleSubmit} className="space-y-4">

        {/* Type toggle */}
        <div className={ledgerLayout ? 'border border-[var(--border)] bg-surface3 p-3' : undefined}>
          <span className="label" id={`${formId}-type`}>Tipo</span>
          <div role="group" aria-labelledby={`${formId}-type`} className={ledgerLayout ? 'grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2' : 'grid grid-cols-2 gap-2'}>
            {(['INCOME', 'EXPENSE']).map(t => (
              <button key={t} type="button" aria-pressed={form.type === t} onClick={() => set('type', t)}
                className={`py-2.5 rounded-xl text-sm font-display font-semibold border transition-all ${
                  form.type === t
                    ? t === 'INCOME' ? 'bg-income/20 border-income/40 text-income' : 'bg-expense/20 border-expense/40 text-expense'
                    : 'bg-surface3 border-[var(--border2)] text-[var(--muted)] hover:border-[var(--border2)]'
                }`}>{t === 'INCOME' ? '↑ Ingreso' : '↓ Gasto'}</button>
            ))}
          </div>
          {/* Reimbursement toggle — only for INCOME */}
          {form.type === 'INCOME' && (
            <button type="button" aria-pressed={form.isReimbursement} onClick={() => set('isReimbursement', !form.isReimbursement)}
              className={`mt-2 w-full py-2 rounded-xl text-xs font-display font-semibold border transition-all flex items-center justify-center gap-2 ${
                form.isReimbursement
                  ? 'bg-blue-500/20 border-blue-500/40 text-blue-300'
                  : 'bg-surface3 border-[var(--border2)] text-[var(--muted)] hover:border-[var(--border)]'
              }`}>
              <span>{form.isReimbursement ? '✓' : '○'}</span>
              <span>↩ Es reembolso <span className="font-normal opacity-75">(no cuenta como ingreso)</span></span>
            </button>
          )}
        </div>

        {/* Amount + Currency + Date */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="col-span-1">
            <label htmlFor={`${formId}-currency`} className="label">Moneda</label>
            <select id={`${formId}-currency`} className="input" value={form.currency} onChange={e => set('currency', e.target.value)}>
              <option value="ARS">$ ARS</option>
              <option value="USD">U$D USD</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor={`${formId}-amount`} className="label">Monto</label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input id={`${formId}-amount`} type="number" step="0.01" min="0.01" className="input flex-1" placeholder="0.00" value={form.amount} onChange={e => set('amount', e.target.value)} />
              <button type="button" onClick={() => setShowCalc(true)}
                className="btn-secondary px-3 flex-shrink-0 w-full sm:w-auto" aria-label="Abrir calculadora" title="Abrir calculadora" aria-haspopup="dialog"><Icon name="calculator" size={20} /><span>Calculadora</span></button>
            </div>
          </div>
        </div>

        <div>
          <label htmlFor={`${formId}-date`} className="label">Fecha</label>
          <input id={`${formId}-date`} type="date" className="input" value={form.date} onChange={e => set('date', e.target.value)} required />
        </div>

        <div>
          <label htmlFor={`${formId}-category`} className="label">Categoría</label>
          <select id={`${formId}-category`} className="input" value={form.categoryId} onChange={e => set('categoryId', e.target.value)} required>
            <option value="">Seleccionar...</option>
            {filteredCategories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>

        {/* Account */}
        {accountContext ? (
          <div>
            <p className="label">Cuenta</p>
            <p className="border border-[var(--border)] bg-surface3 px-3 py-2 text-sm [overflow-wrap:anywhere]">
              {accountContext.account.name}
              {accountContext.isShared && <span className="ml-2 text-xs text-[var(--muted)]">Compartida</span>}
            </p>
          </div>
        ) : <div>
          <label htmlFor={`${formId}-account`} className="label">Cuenta</label>
          <select id={`${formId}-account`} className="input" value={accountSelectValue} onChange={handleAccountSelect} required>
            <option value="">Seleccionar cuenta...</option>
            {accounts.length > 0 && (
              <optgroup label="Mis cuentas">
                {accounts.map(a => (
                  <option key={a.id} value={`personal::${a.id}`}>
                    {a.name}{typeLabel[a.accountType] || ''} — {formatBalance(a)}
                  </option>
                ))}
              </optgroup>
            )}
            {sharedAccounts.length > 0 && (
              <optgroup label="Cuentas compartidas">
                {sharedAccounts.map(a => (
                  <option key={a.id} value={`shared::${a.id}`}>
                    {a.name} (con {a.partner?.name})
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          {(accountContext?.account || selectedAccount)?.accountType === 'CREDIT' && form.type === 'INCOME' && (
            <p className="text-xs text-[var(--subtle)] mt-1.5">
              {form.isReimbursement
                ? 'Vinculá el reembolso con un gasto de esta tarjeta.'
                : 'El ingreso reduce la deuda o deja saldo a favor. Si pagaste la tarjeta desde otra cuenta, usá Pagar Tarjeta.'}
            </p>
          )}
          {accounts.length === 0 && sharedAccounts.length === 0 && (
            <p className="text-xs text-[var(--subtle)] mt-1.5">No tenés cuentas. Creá una en <strong className="text-[var(--text2)]">Cuentas</strong>.</p>
          )}
        </div>}

        {!transaction&&<InputHelp apply={fields=>{setForm(p=>({...p,...fields}));expand(true)}}/>}
        {account?.accountType==='CREDIT'&&form.type==='EXPENSE'&&!more&&<p className="text-sm">Pago con crédito · Para cuotas abrí los detalles.</p>}
        <details open={more||form.isReimbursement} onToggle={e=>{if(e.target===e.currentTarget)expand(e.target.open)}} className="space-y-3">
        <summary className="cursor-pointer font-semibold">Agregar detalles</summary>
        {form.type==='EXPENSE'&&(            <div>
              <label htmlFor={`${formId}-payment`} className="label">Tipo de Pago</label>
              <select id={`${formId}-payment`} className="input" value={form.paymentType} onChange={e => set('paymentType', e.target.value)}>
                <option value="">{!transaction&&account?.accountType==='CREDIT'?'Automático · Crédito':!transaction&&/efectivo/i.test(account?.name||'')?'Automático · Efectivo':'Sin especificar'}</option>
                <option value="EFECTIVO"> Efectivo</option>
                <option value="DEBITO"> Débito</option>
                <option value="CREDITO"> Crédito</option>
                <option value="TRANSFERENCIA"> Transferencia</option>
              </select>
            </div>
)}
        {/* Comment */}
        <div>
          <label htmlFor={`${formId}-comment`} className="label">Comentario (opcional)</label>
          <input id={`${formId}-comment`} type="text" className="input" placeholder="Descripción..."
            value={form.comment} onChange={e => set('comment', e.target.value)} />
        </div>

        {suggested&&suggested.id!==form.categoryId&&<button className="btn-secondary text-sm" type="button" onClick={()=>set('categoryId',suggested.id)}>Usar categoría {suggested.name}</button>}
        {/sueldo|salario|netflix/i.test(query)&&!form.isReimbursement&&<button className="btn-secondary text-sm" type="button" onClick={()=>set('meta',{...form.meta,frequency:'Recurrente'})}>Marcar recurrente</button>}
        {form.currency==='USD'&&daily?.fx&&daily.fx.date<=form.date&&<button type="button" className="btn-secondary text-sm" onClick={()=>set('meta',{...form.meta,rate:daily.fx.value})}>Usar cambio {daily.fx.value} · {daily.fx.source} · {daily.fx.date}</button>}
        {(more||form.isReimbursement)&&<Classification form={form} set={set}/>}
        </details>
        {!ledgerLayout && formActions}
      </form>
      </div>
      <MiniCalculatorModal
        ledgerLayout={ledgerLayout}
        open={showCalc}
        onClose={() => setShowCalc(false)}
        onUseResult={(result) => {
          set('amount', String(result));
          setShowCalc(false);
        }}
      />
    </Modal>
  );
}
