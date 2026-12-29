import {useLocation as useQuickLocation,useNavigate as useQuickNavigate} from 'react-router-dom';
import LoadingIndicator from '../components/ui/LoadingIndicator';
import Icon from '../components/ui/Icon';
import useRequestScope from '../hooks/useRequestScope';
import { isCanceled } from '../utils/requestScope';
import { useState, useEffect, useId } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { portfolioInCurrency } from '../utils/portfolio';
import { formatCurrency, formatQuantity, formatDate } from '../utils/format';
import Modal from '../components/ui/Modal';
import RowActions from '../components/ui/RowActions';
import InvestmentPositions from '../components/ui/InvestmentPositions';

const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const emptyHistoryFilters = { from: '', to: '', assetId: '', accountId: '', type: '' };
const noHistoryAccount = 'without-account';
const byHistoryName = ([, a], [, b]) => a.localeCompare(b, 'es-AR');

function InvestmentDeleteDialog({ title, description, name, onClose, onDelete }) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

  const confirm = async () => {
    setDeleting(true);
    setError('');
    try {
      await onDelete();
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudo completar la eliminación.');
      setDeleting(false);
    }
  };

  return <Modal open onClose={() => { if (!deleting) onClose(); }} title={title} size="sm" flush
    footer={<div className="flex flex-wrap justify-end gap-2 px-4 py-3">
      <button type="button" className="btn-secondary rounded-none" onClick={onClose} disabled={deleting}>Cancelar</button>
      <button type="button" className="btn-danger inline-flex items-center gap-2 rounded-none" onClick={confirm} disabled={deleting}>
        <Icon name="trash" size={16} /> {deleting ? 'Eliminando…' : title}
      </button>
    </div>}>
    <div className="space-y-2 p-4 text-sm">
      <p className="font-semibold">{name}</p>
      <p className="text-[var(--muted)]">{description}</p>
      {error && <p role="alert" className="text-expense">{error}</p>}
    </div>
  </Modal>;
}

function OperationModal({ open, onClose, onSaved, assets, accounts, editing }) {
  const formId = useId();
  const emptyForm = {fee:'0',instrument:'Activo', assetMode: 'existing', assetId: '', assetName: '', currency: 'ARS', accountId: '', type: 'BUY', quantity: '', unitPrice: '', date: localToday(), notes: '' };
  const getDF = () => editing
    ? {fee:String(editing.fee||0),instrument:editing.instrument||'Activo',assetMode: 'existing', assetId: editing.assetId, assetName: '', currency: editing.currency, accountId: editing.accountId || '', type: editing.type, quantity: String(editing.quantity), unitPrice: String(editing.unitPrice), date: editing.date?.slice(0, 10) || localToday(), notes: editing.notes || '' }
    : emptyForm;
  const [form, setForm]       = useState(getDF);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');
  useEffect(() => { if (open) { setForm(getDF()); setError(''); } }, [open, editing]); // eslint-disable-line

  const total = (parseFloat(form.quantity) || 0) * (parseFloat(form.unitPrice) || 0);
  const selectedAsset = assets.find(asset => asset.id === form.assetId);
  const displayCurrency = selectedAsset?.currency || form.currency;

  const handleSubmit = async (e) => {
    e.preventDefault(); setError('');
    if (!editing) {
      if (form.assetMode === 'existing' && !form.assetId) return setError('Elegí un activo');
      if (form.assetMode === 'new' && !form.assetName.trim()) return setError('Ingresá el nombre del nuevo activo');
    }
    const quantity = parseFloat(form.quantity), unitPrice = parseFloat(form.unitPrice);
    if (!quantity || quantity <= 0) return setError('La cantidad debe ser mayor a 0');
    if (unitPrice == null || isNaN(unitPrice) || unitPrice < 0) return setError('Precio unitario inválido');
    setLoading(true);
    try {
      if (editing) {
        await api.put(`/investments/operations/${editing.id}`, {
          type: form.type, fee:form.fee||0,instrument:form.instrument, quantity, unitPrice, date: form.date, notes: form.notes.trim() || null,
          accountId: form.accountId || null,
        });
      } else {
        const payload = {
          ...(form.assetMode === 'existing' ? { assetId: form.assetId } : { assetName: form.assetName.trim(), currency: form.currency }),
          accountId: form.accountId || null,
          type: form.type, fee:form.fee||0,instrument:form.instrument, quantity, unitPrice, date: form.date, notes: form.notes.trim() || null,
        };
        await api.post('/investments/operations', payload);
      }
      onSaved();
    } catch (err) {
      setError(err.response?.data?.error || 'Error al guardar la operación');
    } finally { setLoading(false); }
  };

  return (
    <Modal open={open} onClose={onClose} title={editing ? 'Editar Operación' : 'Nueva Operación'} size="lg" flush
      footer={<div className="flex flex-wrap justify-end gap-2 px-4 py-3 sm:px-5">
        <button type="button" onClick={onClose} className="btn-secondary rounded-none">Cancelar</button>
        <button type="submit" form={formId} disabled={loading} className="btn-primary rounded-none">{loading ? 'Guardando...' : 'Guardar'}</button>
      </div>}>
      <form id={formId} onSubmit={handleSubmit} className="space-y-4 p-4 sm:p-5 [&_.input]:rounded-none [&_.input]:border-[var(--field-border)]">

        {error && <p role="alert" className="border border-[var(--border)] p-3 text-sm text-expense">{error}</p>}
        <div role="group" aria-label="Tipo de operación" className="flex gap-2 border border-[var(--border)] bg-surface3 p-3">
          {['BUY', 'SELL'].map(t => (
            <button key={t} type="button" aria-pressed={form.type === t} onClick={() => setForm(p => ({ ...p, type: t }))}
              className={`min-h-11 flex-1 border px-2 text-sm font-semibold ${form.type === t ? 'border-[var(--rail-accent)] bg-[var(--rail-active)] text-[var(--rail-accent)]' : 'border-[var(--border)] bg-surface2 text-[var(--muted)] hover:text-[var(--text)]'}`}>
              {t === 'BUY' ? 'Compra' : 'Venta'}
            </button>
          ))}
        </div>

        <div>
          <label className="label" htmlFor={`${formId}-asset`}>Activo</label>
          {editing ? (
            <div className="border border-[var(--border)] bg-surface3 px-3 py-2 text-sm">
              {selectedAsset?.name || editing.assetName}
            </div>
          ) : form.assetMode === 'existing' ? (
            <div className="flex flex-wrap gap-2">
              <select id={`${formId}-asset`} className="input min-w-0 flex-1" value={form.assetId} onChange={e => setForm(p => ({ ...p, assetId: e.target.value }))}>
                <option value="">Elegir activo...</option>
                {assets.map(a => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
              </select>
              <button type="button" onClick={() => setForm(p => ({ ...p, assetMode: 'new', assetId: '' }))} className="btn-secondary text-xs px-3">+ Nuevo</button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input type="text" id={`${formId}-asset`} className="input sm:col-span-2" placeholder="Nombre del activo" value={form.assetName} onChange={e => setForm(p => ({ ...p, assetName: e.target.value }))} />
              <select aria-label="Moneda del nuevo activo" className="input" value={form.currency} onChange={e => setForm(p => ({ ...p, currency: e.target.value }))}>
                <option value="ARS">$ ARS</option>
                <option value="USD">U$D USD</option>
              </select>
              <button type="button" onClick={() => setForm(p => ({ ...p, assetMode: 'existing', assetName: '' }))} className="sm:col-span-3 text-xs text-[var(--muted)] hover:text-accent-light text-left">← Elegir uno existente</button>
            </div>
          )}
          {editing && <p className="text-xs text-[var(--subtle)] mt-1">Para cambiar de activo, eliminá esta operación y cargá una nueva.</p>}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor={`${formId}-quantity`} className="label">Cantidad</label>
            <input id={`${formId}-quantity`} type="number" step="0.000001" min="0.000001" className="input" value={form.quantity} onChange={e => setForm(p => ({ ...p, quantity: e.target.value }))} required />
          </div>
          <div>
            <label htmlFor={`${formId}-price`} className="label">Precio unitario</label>
            <input id={`${formId}-price`} type="number" step="0.0001" min="0" className="input" value={form.unitPrice} onChange={e => setForm(p => ({ ...p, unitPrice: e.target.value }))} required />
          </div>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <label>Instrumento<select className="input" value={form.instrument} onChange={e=>setForm({...form,instrument:e.target.value})}><option>Activo</option><option>FCI</option><option>Plazo fijo</option></select></label>
          <label>Comisión en moneda del activo<input type="number" className="input" step="0.01" min="0" value={form.fee} onChange={e=>setForm({...form,fee:e.target.value})}/></label>
        </div>
        <p className="text-xs">La comisión se suma al costo de compra o se descuenta de la venta. Evitá cargarla también como gasto.</p>
        {total > 0 && <div className="flex flex-wrap items-baseline justify-between gap-2 bg-[var(--summary-bg)] p-3 text-sm text-[var(--summary-ink)]">
          <span className="text-[var(--summary-muted)]">Total bruto</span>
          <strong className="tabular-nums">{formatCurrency(total, displayCurrency)}</strong>
        </div>}

        <div>
          <label htmlFor={`${formId}-date`} className="label">Fecha</label>
          <input id={`${formId}-date`} type="date" className="input" value={form.date} onChange={e => setForm(p => ({ ...p, date: e.target.value }))} required />
        </div>

        <div>
          <label htmlFor={`${formId}-account`} className="label">Cuenta de inversión</label>
          <select id={`${formId}-account`} className="input" value={form.accountId} onChange={e => setForm(p => ({ ...p, accountId: e.target.value }))}>
            <option value="">Sin cuenta asociada</option>
            {accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          {form.type === 'SELL' && (
            <p className="text-xs text-[var(--subtle)] mt-1">Si vendés en ganancia se acredita a esta cuenta; si vendés en pérdida se descuenta.</p>
          )}
          {editing && form.accountId !== (editing.accountId || '') && (
            <p className="text-xs text-[var(--subtle)] mt-1">Vas a mover esta operación de cuenta: se recalcula el costo promedio de ambas cuentas y, si hubo ganancia/pérdida realizada, la transacción acreditada se recrea en la cuenta nueva.</p>
          )}
        </div>

        <div>
          <label htmlFor={`${formId}-notes`} className="label">Notas (opcional)</label>
          <textarea id={`${formId}-notes`} className="input" rows={2} value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
        </div>

        {editing && (
          <p className="text-xs text-[var(--subtle)]">Editar esta operación recalcula el costo promedio y la ganancia/pérdida realizada de las operaciones posteriores de este activo/cuenta, y ajusta la transacción acreditada si corresponde.</p>
        )}

      </form>
    </Modal>
  );
}

function AssetsModal({ open, onClose, onChanged, assets }) {
  const [newAsset, setNewAsset] = useState({ name: '', currency: 'ARS', referencePrice: '' });
  const [editing, setEditing]   = useState({});
  const [error, setError]       = useState('');
  const [deleteAsset, setDeleteAsset] = useState(null);

  useEffect(() => { if (open) { setNewAsset({ name: '', currency: 'ARS', referencePrice: '' }); setError(''); } }, [open]);

  const handleCreate = async (e) => {
    e.preventDefault(); setError('');
    if (!newAsset.name.trim()) return setError('Ingresá un nombre');
    try {
      await api.post('/investments/assets', { name: newAsset.name.trim(), currency: newAsset.currency, referencePrice: parseFloat(newAsset.referencePrice) || 0 });
      setNewAsset({ name: '', currency: 'ARS', referencePrice: '' });
      onChanged();
    } catch (err) { setError(err.response?.data?.error || 'Error al crear el activo'); }
  };

  const handleUpdatePrice = async (id) => {
    const value = editing[id];
    if (value === undefined) return;
    try {
      await api.put(`/investments/assets/${id}`, { referencePrice: parseFloat(value) || 0 });
      setEditing(p => { const n = { ...p }; delete n[id]; return n; });
      onChanged();
    } catch (err) { setError(err.response?.data?.error || 'Error al actualizar el precio'); }
  };

  return (
    <Modal open={open} onClose={onClose} title="Activos y precio de referencia" size="lg" flush
      footer={<div className="flex justify-end px-4 py-3"><button type="button" className="btn-secondary rounded-none" onClick={onClose}>Cerrar</button></div>}>
      <div className="space-y-4 p-4 sm:p-5 [&_.input]:rounded-none [&_.input]:border-[var(--field-border)] [&_button]:rounded-none">
      {error && <p role="alert" className="border border-[var(--border)] p-3 text-sm text-expense">{error}</p>}
      <p className="text-xs text-[var(--subtle)] mb-4">El precio de referencia es la cotización actual del activo. Actualizalo manualmente para que el valor de tu cartera refleje el mercado.</p>

      <form onSubmit={handleCreate} className="grid grid-cols-2 gap-2 border border-[var(--border)] bg-surface3 p-3 sm:grid-cols-[minmax(0,1fr)_80px_128px_auto] sm:items-end">
        <label className="col-span-2 min-w-0 text-xs sm:col-span-1">Nuevo activo
          <input type="text" className="input mt-1" placeholder="Ej. AL30" value={newAsset.name} onChange={e => setNewAsset(p => ({ ...p, name: e.target.value }))} />
        </label>
        <label className="min-w-0 text-xs">Moneda
          <select className="input mt-1" value={newAsset.currency} onChange={e => setNewAsset(p => ({ ...p, currency: e.target.value }))}>
            <option value="ARS">ARS</option><option value="USD">USD</option>
          </select>
        </label>
        <label className="min-w-0 text-xs">Precio de referencia
          <input type="number" step="0.0001" min="0" className="input mt-1" value={newAsset.referencePrice} onChange={e => setNewAsset(p => ({ ...p, referencePrice: e.target.value }))} />
        </label>
        <button type="submit" className="btn-primary col-span-2 gap-2 text-xs sm:col-span-1"><Icon name="plus" size={16} /> Agregar</button>
      </form>

      <ul className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
        {assets.length === 0 && <li className="p-6 text-center text-sm text-[var(--muted)]">Todavía no cargaste activos</li>}
        {assets.map(asset => (
          <li key={asset.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_140px_auto]">
            <div className="min-w-0 text-sm">
              <div className="font-semibold [overflow-wrap:anywhere]">{asset.name}</div>
              <div className="text-xs text-[var(--muted)]">{asset.currency}</div>
            </div>
            <input aria-label={`Precio de referencia de ${asset.name}`} type="number" step="0.0001" min="0" className="input min-w-0"
              value={editing[asset.id] !== undefined ? editing[asset.id] : asset.referencePrice}
              onChange={e => setEditing(p => ({ ...p, [asset.id]: e.target.value }))} />
            <div className="col-span-2 flex flex-wrap justify-end gap-2 sm:col-span-1">
              <button type="button" onClick={() => handleUpdatePrice(asset.id)} disabled={editing[asset.id] === undefined} className="btn-secondary gap-1.5 px-2.5 text-xs">
                <Icon name="check" size={15} /> Guardar
              </button>
              <button type="button" onClick={() => setDeleteAsset(asset)} className="btn-danger inline-flex items-center gap-1.5 px-2.5 text-xs">
                <Icon name="trash" size={15} /> Eliminar
              </button>
            </div>
          </li>
        ))}
      </ul>
      </div>
      {deleteAsset && <InvestmentDeleteDialog title="Eliminar activo" name={deleteAsset.name}
        description="¿Querés eliminar este activo del catálogo?"
        onClose={() => setDeleteAsset(null)} onDelete={async () => {
          await api.delete(`/investments/assets/${deleteAsset.id}`);
          setDeleteAsset(null);
          onChanged();
        }} />}
    </Modal>
  );
}

function OperationHistory({ operations, emptyMessage, onEdit, onDelete }) {
  const actions = operation => <RowActions name="investment-operation-actions" actions={[
    { label: 'Editar operación', icon: 'edit', action: () => onEdit(operation) },
    { label: 'Eliminar operación', icon: 'trash', danger: true, action: () => onDelete(operation) },
  ]} />;
  const type = operation => <span className={operation.type === 'BUY' ? 'text-income' : 'text-expense'}>
    {operation.type === 'BUY' ? 'Compra' : 'Venta'}
  </span>;
  const identity = operation => <div className="min-w-0 [overflow-wrap:anywhere]">
    <div className="font-semibold">{operation.assetName}</div>
    <div className="text-xs text-[var(--muted)]">{operation.accountName || 'Sin cuenta asociada'}</div>
  </div>;
  const result = operation => operation.realizedGain == null ? '—' :
    <span className={operation.realizedGain >= 0 ? 'text-income' : 'text-expense'}>
      {operation.realizedGain >= 0 ? '+' : ''}{formatCurrency(operation.realizedGain, operation.currency)}
      {operation.recoveredCapital != null && <small className="block text-muted">Capital recuperado {formatCurrency(operation.recoveredCapital, operation.currency)}</small>}
    </span>;

  if (operations.length === 0) return <p className="p-6 text-center text-sm text-[var(--muted)]">{emptyMessage}</p>;

  return <>
    <table className="hidden w-full table-fixed text-sm lg:table" aria-labelledby="investment-history-title">
      <colgroup><col className="w-[12%]" /><col /><col className="w-[10%]" /><col className="w-[15%]" /><col className="w-[16%]" /><col className="w-[16%]" /><col className="w-[118px]" /></colgroup>
      <thead><tr>
        {['Fecha', 'Activo y cuenta', 'Tipo', 'Cantidad y precio', 'Total', 'Resultado', 'Acciones'].map((label, index) => (
          <th key={label} scope="col" className={`px-3 py-3 text-xs ${index >= 3 ? 'text-right' : 'text-left'}`}>{label}</th>
        ))}
      </tr></thead>
      <tbody>{operations.map(operation => (
        <tr key={operation.id} className="[overflow-wrap:anywhere]">
          <td className="px-3 py-3 text-xs text-[var(--muted)]">{formatDate(operation.date)}</td>
          <td className="px-3 py-3">{identity(operation)}</td>
          <td className="px-3 py-3 text-xs">{type(operation)}</td>
          <td className="px-3 py-3 text-right tabular-nums">
            {formatQuantity(operation.quantity)}
            <div className="text-xs text-[var(--muted)]">{formatCurrency(operation.unitPrice, operation.currency, 4)}</div>
          </td>
          <td className="px-3 py-3 text-right font-semibold tabular-nums">{formatCurrency(operation.total, operation.currency)}</td>
          <td className="px-3 py-3 text-right tabular-nums">{result(operation)}</td>
          <td className="px-2 py-3">{actions(operation)}</td>
        </tr>
      ))}</tbody>
    </table>
    <ul className="divide-y divide-[var(--border)] lg:hidden">
      {operations.map(operation => (
        <li key={operation.id} className="space-y-2 p-3 text-sm sm:p-4">
          <div className="flex gap-2 text-xs text-[var(--muted)]">
            <time dateTime={operation.date?.slice(0, 10)}>{formatDate(operation.date)}</time>{type(operation)}
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,42%)] gap-2">
            {identity(operation)}
            <strong className="text-right tabular-nums [overflow-wrap:anywhere]">{formatCurrency(operation.total, operation.currency)}</strong>
          </div>
          <dl className="grid grid-cols-3 gap-2 border-t border-[var(--border)] pt-2">
            {[
              ['Cantidad', formatQuantity(operation.quantity)],
              ['Precio unitario', formatCurrency(operation.unitPrice, operation.currency, 4)],
              ['Resultado', result(operation)],
            ].map(([label, value]) => <div key={label} className="min-w-0">
              <dt className="text-xs text-[var(--muted)]">{label}</dt><dd className="tabular-nums [overflow-wrap:anywhere]">{value}</dd>
            </div>)}
          </dl>
          {actions(operation)}
        </li>
      ))}
    </ul>
  </>;
}

export default function InvestmentsPage() {
  const requestScope = useRequestScope();
  const navigate = useNavigate();
  const [board, setBoard]         = useState([]);
  const [operations, setOperations] = useState([]);
  const [assets, setAssets]       = useState([]);
  const [currency, setCurrency] = useState('ARS');
  const [accounts, setAccounts]   = useState([]);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState('');
  const [opModalOpen, setOpModalOpen]     = useState(false);
  const [deleteOperation, setDeleteOperation] = useState(null);
  const [editingOp, setEditingOp]         = useState(null);
  const [assetsModalOpen, setAssetsModalOpen] = useState(false);
  const [historyFilters, setHistoryFilters] = useState(emptyHistoryFilters);

  const fetchAll = () => {
    const request = requestScope.start();
    setError('');
    setLoading(true);
    Promise.all([
      api.get('/investments/board', { signal: request.signal }),
      api.get('/investments/operations', { signal: request.signal }),
      api.get('/investments/assets', { signal: request.signal }),
      api.get('/accounts', { signal: request.signal }),
    ]).then(([boardRes, opsRes, assetsRes, accRes]) => {
      request.check();
      const nextOperations = (opsRes.data || []).slice().reverse();
      setBoard(boardRes.data || []);
      setOperations(nextOperations);
      setHistoryFilters(current => {
        const assetId = nextOperations.some(operation => operation.assetId === current.assetId) ? current.assetId : '';
        const accountId = nextOperations.some(operation => (operation.accountId || noHistoryAccount) === current.accountId) ? current.accountId : '';
        return { ...current, assetId, accountId };
      });
      setAssets(assetsRes.data || []);
      setAccounts((accRes.data || []).filter(a => a.accountType === 'INVESTMENT'));
      setLoading(false);
    }).catch(err => { if (request.current() && !isCanceled(err)) setError('Error al cargar las inversiones'); }).finally(() => { if (request.current()) setLoading(false); });
  };

  useEffect(() => { fetchAll(); }, []); // eslint-disable-line

  const currencyBoard = portfolioInCurrency(board, currency);
  const totalInvested     = currencyBoard.reduce((s, g) => s + Number(g.invested || 0), 0);
  const totalCurrent      = currencyBoard.reduce((s, g) => s + Number(g.currentValue || 0), 0);
  const totalUnrealized   = totalCurrent - totalInvested;
  const totalUnrealizedPct = totalInvested > 0 ? (totalUnrealized / totalInvested) * 100 : 0;
  const totalRealized     = currencyBoard.reduce((s, g) => s + Number(g.realizedGain || 0), 0);

  const byAccount = (() => {
    const groups = new Map();
    for (const g of currencyBoard) {
      const key = g.accountId || 'none';
      if (!groups.has(key)) groups.set(key, { accountId: g.accountId, accountName: g.accountName, invested: 0, currentValue: 0, realizedGain: 0, assetCount: 0 });
      const acc = groups.get(key);
      acc.invested += Number(g.invested || 0);
      acc.currentValue += Number(g.currentValue || 0);
      acc.realizedGain += Number(g.realizedGain || 0);
      if (g.quantity > 0) acc.assetCount += 1;
    }
    return [...groups.values()].map(a => {
      const unrealizedGain = a.currentValue - a.invested;
      return {
        ...a, unrealizedGain,
        unrealizedGainPct: a.invested > 0 ? (unrealizedGain / a.invested) * 100 : 0,
      };
    }).sort((a, b) => b.currentValue - a.currentValue);
  })();

  const quick=useQuickLocation(),navQuick=useQuickNavigate();
  useEffect(()=>{if(quick.search==='?action=new'){setEditingOp(null);setOpModalOpen(true);navQuick('/investments',{replace:true})}},[quick.key]);
  if (loading) return <LoadingIndicator variant="page"  label="Cargando inversiones…" />;

  const historyAssets = new Map();
  const historyAccounts = new Map();
  for (const operation of operations) {
    historyAssets.set(operation.assetId, operation.assetName);
    if (operation.accountId) historyAccounts.set(operation.accountId, operation.accountName || 'Cuenta sin nombre');
  }
  const hasUnassignedOperations = operations.some(operation => !operation.accountId);
  const { from, to, assetId, accountId, type } = historyFilters;
  const hasHistoryFilters = Object.values(historyFilters).some(Boolean);
  const invalidHistoryDates = Boolean(from && to && from > to);
  const visibleOperations = operations.filter(operation => {
    const date = operation.date?.slice(0, 10);
    return (!from || (date && date >= from))
      && (!to || (date && date <= to))
      && (!assetId || operation.assetId === assetId)
      && (!accountId || (operation.accountId || noHistoryAccount) === accountId)
      && (!type || operation.type === type);
  });
  const changeHistoryFilter = (event) => {
    const { name, value } = event.target;
    setHistoryFilters(current => ({ ...current, [name]: value }));
  };

  return (
    <div className="min-w-0 max-w-full [overflow-wrap:anywhere] p-4 sm:p-6 space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-[var(--text)]">Inversiones</h1>
          <p className="text-[var(--muted)] text-sm mt-0.5">Seguimiento de tus posiciones</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select aria-label="Moneda del resumen de inversiones" className="input w-auto" value={currency} onChange={e => setCurrency(e.target.value)}><option value="ARS">ARS</option><option value="USD">USD</option></select>
          <button onClick={() => navigate('/investments/dashboard')} className="btn-secondary text-sm py-2 px-4"><Icon name="chart" size={16} />Dashboard</button>
          <button onClick={() => setAssetsModalOpen(true)} className="btn-secondary text-sm py-2 px-4">Activos</button>
          <button onClick={() => { setEditingOp(null); setOpModalOpen(true); }} className="btn-primary text-sm py-2 px-4">+ Nueva operación</button>
        </div>
      </div>

      <section aria-label="Cartera" className="border border-[var(--summary-line)] bg-[var(--summary-bg)] p-4 text-[var(--summary-ink)] sm:p-5">
        <h2 className="text-sm text-[var(--summary-muted)]">Cartera {currency}</h2>
        <div className="mt-1 text-3xl font-semibold tabular-nums [overflow-wrap:anywhere]">{formatCurrency(totalCurrent, currency)}</div>
        <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-[var(--summary-line)] pt-3 sm:grid-cols-3">
          {[
            ['Invertido', formatCurrency(totalInvested, currency)],
            ['Resultado no realizado', `${totalUnrealized >= 0 ? '+' : ''}${formatCurrency(totalUnrealized, currency)} (${totalUnrealized >= 0 ? '+' : ''}${totalUnrealizedPct.toFixed(1)}%)`],
            ...(totalRealized !== 0 ? [['Resultado realizado', `${totalRealized >= 0 ? '+' : ''}${formatCurrency(totalRealized, currency)}`]] : []),
          ].map(([label, value]) => <div key={label} className="min-w-0">
            <dt className="text-xs text-[var(--summary-muted)]">{label}</dt>
            <dd className="mt-1 text-sm font-semibold tabular-nums [overflow-wrap:anywhere]">{value}</dd>
          </div>)}
        </dl>
      </section>

      {error && <p role="alert" className="border border-[var(--border)] p-3 text-sm text-expense">{error}</p>}

      {byAccount.length > 0 && (
        <div>
          <h2 className="text-sm font-display font-bold text-[var(--text)] mb-2">Resumen por cuenta</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {byAccount.map(a => (
              <div key={a.accountId || 'none'} className="card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="font-display font-semibold text-[var(--text)]">{a.accountName}</div>
                  <div className="text-xs text-[var(--subtle)]">{a.assetCount} {a.assetCount === 1 ? 'activo' : 'activos'}</div>
                </div>
                <div className="text-xl font-display font-bold text-[var(--text)]">{formatCurrency(a.currentValue, currency)}</div>
                <div className="text-xs text-[var(--muted)] mt-1">Invertido: {formatCurrency(a.invested, currency)}</div>
                <div className={`text-xs font-semibold mt-1 ${a.unrealizedGain >= 0 ? 'text-income' : 'text-expense'}`}>
                  {a.unrealizedGain >= 0 ? '+' : ''}{formatCurrency(a.unrealizedGain, currency)} ({a.unrealizedGain >= 0 ? '+' : ''}{a.unrealizedGainPct.toFixed(1)}%)
                </div>
                {a.realizedGain !== 0 && (
                  <div className="text-xs text-[var(--subtle)] mt-1">Realizada: {a.realizedGain >= 0 ? '+' : ''}{formatCurrency(a.realizedGain, currency)}</div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {board.length === 0 ? (
        <div className="card p-10 text-center">
          <div className="flex justify-center text-accent-light mb-3"><Icon name="trend" size={36} /></div>
          <div className="text-[var(--text)] font-display font-bold mb-1">Sin posiciones</div>
          <div className="text-[var(--muted)] text-sm mb-4">Todavía no registraste ninguna operación</div>
          <button onClick={() => { setEditingOp(null); setOpModalOpen(true); }} className="btn-primary text-sm">Nueva operación</button>
        </div>
      ) : (
        <InvestmentPositions title="Posiciones por activo" positions={board} showAccount />
      )}

      <section aria-labelledby="investment-history-title">
        <div className="card min-w-0">
          <h2 id="investment-history-title" className="px-3 pt-4 text-lg sm:px-4">Historial de operaciones</h2>
          <div className="p-3 sm:p-4 border-b border-[var(--border)]">
            <div role="group" aria-label="Filtros del historial" className="grid grid-cols-2 xl:grid-cols-5 gap-3 text-xs text-[var(--muted)]">
              <label className="grid min-w-0 gap-1">
                Fecha desde
                <input type="date" name="from" className="input min-w-0" value={from} onChange={changeHistoryFilter}
                  aria-invalid={invalidHistoryDates} aria-describedby={invalidHistoryDates ? 'investment-history-date-error' : undefined} />
              </label>
              <label className="grid min-w-0 gap-1">
                Fecha hasta
                <input type="date" name="to" className="input min-w-0" value={to} onChange={changeHistoryFilter}
                  aria-invalid={invalidHistoryDates} aria-describedby={invalidHistoryDates ? 'investment-history-date-error' : undefined} />
              </label>
              <label className="grid min-w-0 gap-1">
                Activo
                <select name="assetId" className="input" value={assetId} onChange={changeHistoryFilter}>
                  <option value="">Todos los activos</option>
                  {[...historyAssets].sort(byHistoryName).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
              <label className="grid min-w-0 gap-1">
                Cuenta
                <select name="accountId" className="input" value={accountId} onChange={changeHistoryFilter}>
                  <option value="">Todas las cuentas</option>
                  {hasUnassignedOperations && <option value={noHistoryAccount}>Sin cuenta</option>}
                  {[...historyAccounts].sort(byHistoryName).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
              <label className="grid min-w-0 gap-1">
                Tipo
                <select name="type" className="input" value={type} onChange={changeHistoryFilter}>
                  <option value="">Todos los tipos</option>
                  <option value="BUY">Compra</option>
                  <option value="SELL">Venta</option>
                </select>
              </label>
            </div>
            {invalidHistoryDates && <p id="investment-history-date-error" role="alert" className="mt-2 text-xs text-expense">La fecha desde debe ser anterior o igual a la fecha hasta.</p>}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p role="status" className="text-xs text-[var(--muted)]">{visibleOperations.length} de {operations.length} operaciones</p>
              {hasHistoryFilters && <button type="button" className="btn-secondary text-xs px-3 py-1" onClick={() => setHistoryFilters(emptyHistoryFilters)}>Limpiar filtros</button>}
            </div>
          </div>
          <OperationHistory operations={visibleOperations}
            emptyMessage={operations.length ? 'No hay operaciones que coincidan con los filtros.' : 'Sin operaciones'}
            onEdit={operation => { setEditingOp(operation); setOpModalOpen(true); }} onDelete={setDeleteOperation} />
        </div>
        <p className="mt-2 text-xs text-[var(--muted)]">Editar o eliminar una operación recalcula automáticamente el costo promedio, la ganancia/pérdida realizada y la transacción acreditada de todo lo posterior de ese activo/cuenta.</p>
      </section>

      <OperationModal open={opModalOpen} onClose={() => { setOpModalOpen(false); setEditingOp(null); }} onSaved={() => { setOpModalOpen(false); setEditingOp(null); fetchAll(); }} assets={assets} accounts={accounts} editing={editingOp} />
      <AssetsModal open={assetsModalOpen} onClose={() => setAssetsModalOpen(false)} onChanged={fetchAll} assets={assets} />
      {deleteOperation && <InvestmentDeleteDialog title="Eliminar operación" name={deleteOperation.assetName}
        description="Al eliminar esta operación se recalculan las operaciones posteriores del activo en esa cuenta."
        onClose={() => setDeleteOperation(null)} onDelete={async () => {
          await api.delete(`/investments/operations/${deleteOperation.id}`);
          setDeleteOperation(null);
          fetchAll();
        }} />}
    </div>
  );
}
