import LoadingStatus from './LoadingStatus';
import { reportingDay as localToday } from '../../utils/reporting';
import { compatibleAccount, isCard, canKeepUnassigned } from '../../utils/movementAccounts';
import Icon from './Icon';
import { useState, useEffect } from 'react';
import api from '../../services/api';
import Modal from './Modal';
import MiniCalculatorModal from './MiniCalculatorModal';



const getDefaultForm = () => ({
  type: 'EXPENSE', amount: '', comment: '',
  date: localToday(),
  categoryId: '', accountId: '', sharedAccountId: '',
  paymentType: '', currency: 'ARS', isReimbursement: false,
});

export default function TransactionModal({ open, onClose, onSaved, transaction, simulation, initialCurrency = 'ARS' }) {
  const [form, setForm]             = useState(getDefaultForm);
  const [categories, setCategories] = useState([]);
  const [accounts, setAccounts]     = useState([]);
  const [sharedAccounts, setShared] = useState([]);
  const [ready, setReady] = useState(false);
  const [loading, setLoading]       = useState(false);
  const [error, setError]           = useState('');
  const [isBalanceError, setIsBalanceError] = useState(false);
  const [showCalc, setShowCalc]     = useState(false);

  useEffect(() => {
    if (!open) { setReady(false); return; }
    if (simulation) {
      setAccounts(simulation.accounts);
      setCategories(simulation.categories);
      setReady(true);
      return;
    }
    const controller = new AbortController();
    const config = { signal: controller.signal };
    Promise.all([api.get('/categories', config), api.get('/accounts', config), api.get('/shared-accounts', config)])
      .then(([cats, personal, shared]) => {
        if (controller.signal.aborted) return;
        setCategories(cats.data);
        setAccounts(personal.data);
        setShared(shared.data);
        setReady(true);
      }).catch(() => {
        if (!controller.signal.aborted) setError('No se pudieron consultar las cuentas y categorías. Cerrá y volvé a intentar.');
      });
    return () => controller.abort();
  }, [open, simulation]);

  useEffect(() => {
    if (transaction) {
      setForm({
        type: transaction.type,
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
      setForm({ ...getDefaultForm(), currency: initialCurrency, ...simulation?.defaults });
    }
    setError('');
    setIsBalanceError(false);
    setShowCalc(false);
  }, [transaction, open, simulation, initialCurrency]);

  const filteredCategories = categories.filter(c => c.type === form.type);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!ready || loading) return;
    if (!form.amount || parseFloat(form.amount) <= 0) return setError('Monto debe ser mayor a 0');
    if (!form.date) return setError('Fecha requerida');
    if (!form.categoryId) return setError('Categoría requerida');
    if (!allowUnassigned && (!selected || !eligible(selected))) return setError('Seleccioná una cuenta');
    setError(''); setLoading(true);
    try {
      const payload = {
        ...form,
        amount: parseFloat(form.amount),
        accountId: form.accountId || null,
        sharedAccountId: form.sharedAccountId || null,
        paymentType: isCard(selected) ? 'CREDITO' : form.type === 'EXPENSE' ? (form.paymentType || null) : null,
      };
      if (simulation) {
        simulation.save(payload);
        onClose();
        return;
      }
      if (transaction) await api.put(`/transactions/${transaction.id}`, payload);
      else             await api.post('/transactions', payload);
      onSaved(); onClose();
    } catch (err) {
      const code = err.response?.data?.code;
      setIsBalanceError(code === 'INSUFFICIENT_BALANCE');
      setError((simulation && err.message) || err.response?.data?.error || err.response?.data?.errors?.[0]?.msg || 'Error al guardar');
    } finally { setLoading(false); }
  };

  const selected = form.accountId ? accounts.find(a => a.id === form.accountId)
    : sharedAccounts.find(a => a.id === form.sharedAccountId);
  const choices = [
    ...accounts.map(a => ({ ...a, accountId: a.id, sharedAccountId: '' })),
    ...sharedAccounts.map(a => ({ ...a, accountId: '', sharedAccountId: a.id })),
  ];
  const cards = choices.filter(isCard);
  const eligible = account => compatibleAccount(account, form);
  const allowUnassigned = canKeepUnassigned(transaction, form);
  const availableAccounts = accounts.filter(eligible);
  const availableShared = sharedAccounts.filter(eligible);
  const accountSelectValue = !selected || !eligible(selected) ? ''
    : form.accountId ? 'personal::' + form.accountId : 'shared::' + form.sharedAccountId;

  const set = (k, v) => setForm(p => {
    const u = { ...p, [k]: v };
    if (k === 'type' && v !== p.type) {
      u.categoryId = ''; u.paymentType = ''; u.isReimbursement = false;
      if (isCard(selected)) { u.accountId = ''; u.sharedAccountId = ''; }
    }
    if (k === 'paymentType' && (v === 'CREDITO') !== isCard(selected)) {
      const options = v === 'CREDITO' ? cards : choices.filter(a => !isCard(a));
      const single = options.length === 1 ? options[0] : null;
      u.accountId = single?.accountId || '';
      u.sharedAccountId = single?.sharedAccountId || '';
    }
    return u;
  });

  const handleAccountSelect = (e) => {
    const [type, id] = e.target.value.split('::');
    const account = (type === 'personal' ? accounts : sharedAccounts).find(a => a.id === id);
    setForm(p => ({ ...p, accountId: type === 'personal' ? id : '', sharedAccountId: type === 'shared' ? id : '',
      paymentType: isCard(account) ? 'CREDITO' : p.paymentType }));
  };

  const formatBalance = (a) => {
    if (form.currency === 'USD') return `U$D ${parseFloat(a.currentBalanceUSD || 0).toLocaleString('es-AR', { minimumFractionDigits: 2 })}`;
    return `$ ${parseFloat(a.currentBalance || 0).toLocaleString('es-AR', { minimumFractionDigits: 2 })}`;
  };

  const typeLabel = { REGULAR: '', INVESTMENT: ' (inversión)', CREDIT: ' (crédito)' };

  return (
    <Modal open={open} bodyClassName="transaction-body" busy={loading} onClose={onClose} title={transaction ? 'Editar Transacción' : 'Nueva Transacción'}>
      <form className="transaction-form" onSubmit={handleSubmit}>
        <div className="transaction-fields">
          {error && (
            <div role="alert" className={`rounded-xl px-4 py-2.5 text-sm mb-4 border ${
              isBalanceError
                ? 'bg-yellow-500/10 border-yellow-500/30 text-[var(--warning)]'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
            }`}>
              {isBalanceError && <span className="mr-1.5">⚠️</span>}
              {error}
            </div>
          )}
          {!ready && !error && <LoadingStatus variant="compact">Cargando cuentas y categorías…</LoadingStatus>}
        <fieldset className="space-y-4 min-w-0" disabled={loading || !ready}>

        {/* Type toggle */}
        <div>
          <label className="label">Tipo</label>
          <div className="grid grid-cols-2 gap-2">
            {['INCOME','EXPENSE'].map(t => (
              <button key={t} type="button" aria-pressed={form.type === t} onClick={() => set('type', t)}
                className={`py-2.5 rounded-xl text-sm font-display font-semibold border transition-colors ${
                  form.type === t
                    ? t === 'INCOME' ? 'bg-income/20 border-income/40 text-income' : 'bg-expense/20 border-expense/40 text-expense'
                    : 'bg-surface3 border-[var(--border2)] text-[var(--muted)] hover:border-[var(--border2)]'
                }`}>{t === 'INCOME' ? '↑ Ingreso' : '↓ Gasto'}</button>
            ))}
          </div>
          {/* Reimbursement toggle — only for INCOME */}
          {form.type === 'INCOME' && (
            <button type="button" aria-pressed={form.isReimbursement} onClick={() => set('isReimbursement', !form.isReimbursement)}
              className={`mt-2 w-full py-2 rounded-xl text-xs font-display font-semibold border transition-colors flex items-center justify-center gap-2 ${
                form.isReimbursement
                  ? 'bg-accent/10 border-accent/40 text-accent-light'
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
            <label className="label">Moneda</label>
            <select aria-label="Moneda" className="input" value={form.currency} onChange={e => set('currency', e.target.value)}>
              <option value="ARS">$ ARS</option>
              <option value="USD">U$D USD</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="label">Monto</label>
            <div className="movement-amount flex flex-col sm:flex-row gap-2">
              <input aria-label="Monto" required type="number" step="0.01" min="0.01" max="9999999999.99" className="input flex-1" placeholder="0.00" value={form.amount} onChange={e => set('amount', e.target.value)} />
              <button type="button" onClick={() => setShowCalc(true)}
                className="btn-secondary px-3 flex-shrink-0 w-full sm:w-auto" aria-label="Abrir calculadora" title="Abrir calculadora" aria-haspopup="dialog"><Icon name="calculator" size={20} /><span>Calculadora</span></button>
            </div>
          </div>
        </div>

        <div>
          <label className="label">Fecha</label>
          <input aria-label="Fecha" type="date" min={simulation?.min} max={simulation?.max} className="input" value={form.date} onChange={e => set('date', e.target.value)} required />
        </div>

        {/* Category + Payment type */}
        {form.type === 'EXPENSE' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label">Categoría</label>
              <select aria-label="Categoría" className="input" value={form.categoryId} onChange={e => set('categoryId', e.target.value)} required>
                <option value="">Seleccionar...</option>
                {filteredCategories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Tipo de Pago</label>
              <select aria-label="Tipo de pago" className="input" value={form.paymentType} onChange={e => set('paymentType', e.target.value)}>
                <option value="">Sin especificar</option>
                <option value="EFECTIVO"> Efectivo</option>
                <option value="DEBITO"> Débito</option>
                <option value="CREDITO" disabled={!cards.length}>Crédito{!cards.length && ready ? ' (sin tarjetas)' : ''}</option>
                <option value="TRANSFERENCIA"> Transferencia</option>
              </select>
            </div>
          </div>
        ) : (
          <div>
            <label className="label">Categoría</label>
            <select aria-label="Categoría" className="input" value={form.categoryId} onChange={e => set('categoryId', e.target.value)} required>
              <option value="">Seleccionar...</option>
              {filteredCategories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        )}

        {/* Account */}
        <div>
          <label className="label">Cuenta</label>
          <select aria-label="Cuenta" className="input" value={accountSelectValue} onChange={handleAccountSelect} required={!allowUnassigned}>
            <option value="">{allowUnassigned ? 'Sin cuenta asignada' : 'Seleccionar cuenta...'}</option>
            {availableAccounts.length > 0 && (
              <optgroup label="Mis cuentas">
                {availableAccounts.map(a => (
                  <option key={a.id} value={`personal::${a.id}`}>
                    {a.name}{typeLabel[a.accountType] || ''} — {formatBalance(a)}
                  </option>
                ))}
              </optgroup>
            )}
            {availableShared.length > 0 && (
              <optgroup label="Cuentas compartidas">
                {availableShared.map(a => (
                  <option key={a.id} value={`shared::${a.id}`}>
                    {a.name}{typeLabel[a.accountType]} (con {a.partner?.name})
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          {form.paymentType === 'CREDITO' && <p className="text-xs text-[var(--muted)] mt-1.5">
            La compra aumenta la deuda de la tarjeta. El saldo del banco se mantiene hasta que la pagues.
          </p>}
          {ready && !filteredCategories.length && <p className="text-xs text-[var(--muted)] mt-1.5">Creá una categoría para este tipo de movimiento en Categorías.</p>}
          {ready && !allowUnassigned && !availableAccounts.length && !availableShared.length && (
            <p className="text-xs text-[var(--subtle)] mt-1.5">No hay cuentas compatibles. Creá una en <strong className="text-[var(--text2)]">Cuentas</strong>.</p>
          )}
        </div>

        {/* Comment */}
        <div>
          <label className="label">Comentario (opcional)</label>
          <input type="text" aria-label="Comentario" className="input" placeholder="Descripción..."
            value={form.comment} onChange={e => set('comment', e.target.value)} />
        </div>

        </fieldset>
        </div>
        <div className="transaction-actions flex gap-3">
          <button type="button" disabled={loading} onClick={onClose} className="btn-secondary flex-1">Cancelar</button>
          <button type="submit" disabled={loading || !ready} className="btn-primary flex-1">
            {loading ? 'Guardando...' : transaction ? 'Actualizar' : 'Crear'}
          </button>
        </div>
      </form>
      <MiniCalculatorModal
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
