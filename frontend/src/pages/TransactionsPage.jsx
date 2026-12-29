import {today,useDaily} from '../components/layout/daily';
import LoadingIndicator from '../components/ui/LoadingIndicator';
import Quality from '../components/ui/Quality';
import useRequestScope from '../hooks/useRequestScope';
import { isCanceled } from '../utils/requestScope';
import { getCompleteResponse } from '../utils/pagination';
import { useState, useEffect, useCallback, useRef } from 'react';
import api from '../services/api';
import Icon from '../components/ui/Icon';
import Modal from '../components/ui/Modal';
import TransactionLedger from '../components/ui/TransactionLedger';
import TransactionModal from '../components/ui/TransactionModal';

const fmtARS = v => new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(v||0);
const fmtUSD = v => new Intl.NumberFormat('es-AR',{style:'currency',currency:'USD'}).format(v||0);
const LIMIT = 20;

export default function TransactionsPage() {
  const {prefs,save,refresh}=useDaily();
  const presets=prefs.movements||[];
  function applyPreset(f){
    setSearch(f.search);setTypeFilter(f.typeFilter);setPayFil(f.paymentFilter);setAccFil(f.accountFilter);
    setCatFil(f.categoryFilter);setDateFrom(f.dateFrom);setDateTo(f.dateTo);
  }
  function quickPeriod(period){
    const now=today(),d=new Date(now+'T12:00Z');
    if(period==='Esta semana')d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
    if(period==='Este mes')d.setUTCDate(1);
    setDateFrom(d.toISOString().slice(0,10));setDateTo(now);
  }
  const [transactions, setTxs]      = useState([]);
  const [page, setPage]             = useState(1);
  const [hasMore, setHasMore]       = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [sortBy, setSortBy]         = useState('date');
  const [sortOrder, setSortOrder]   = useState('desc');
  const [search, setSearch] = useState(()=>new URLSearchParams(window.location.search).get('find')||'');
  const [typeFilter, setTypeFilter] = useState('');
  const [paymentFilter, setPayFil]  = useState('');
  const [accountFilter, setAccFil]  = useState('');
  const [categoryFilter, setCatFil] = useState('');
  const [dateFrom, setDateFrom]     = useState('');
  const [dateTo, setDateTo]         = useState('');
  const [modal, setModal]           = useState({ open:false, tx:null });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [loading, setLoading]       = useState(true);
  const [accounts, setAccounts]     = useState([]);
  const [sharedAccounts, setShared] = useState([]);
  const [categories, setCategories] = useState([]);
  const [totals, setTotals]         = useState(null);
  const requestScope = useRequestScope();
  const requestRef = useRef(null);
  const [error, setError] = useState('');
  const loaderRef = useRef(null);

  useEffect(() => {
    api.get('/accounts').then(r => setAccounts(r.data)).catch(err => { if (!isCanceled(err)) setError('No se pudieron cargar los filtros'); });
    api.get('/shared-accounts').then(r => setShared(r.data)).catch(err => { if (!isCanceled(err)) setError('No se pudieron cargar los filtros'); });
    api.get('/categories').then(r => setCategories(r.data)).catch(err => { if (!isCanceled(err)) setError('No se pudieron cargar los filtros'); });
  }, []);

  const hasFilters = !!(search || typeFilter || paymentFilter || accountFilter || categoryFilter || dateFrom || dateTo);

  const buildParams = useCallback((pg) => {
    const params = new URLSearchParams({ page: pg, limit: LIMIT, sortBy, sortOrder });
    if (search)         params.set('comment', search);
    if (typeFilter)     params.set('type', typeFilter);
    if (paymentFilter)  params.set('paymentType', paymentFilter);
    if (categoryFilter) params.set('categoryId', categoryFilter);
    if (dateFrom)       params.set('dateFrom', dateFrom);
    if (dateTo)         params.set('dateTo', dateTo);
    if (accountFilter) {
      const [kind, id] = accountFilter.split('::');
      if (kind === 'personal') params.set('accountId', id);
      else params.set('sharedAccountId', id);
    }
    return params;
  }, [search, typeFilter, paymentFilter, categoryFilter, dateFrom, dateTo, accountFilter, sortBy, sortOrder]);

  const fetchTxPage = useCallback(async (pg, reset = false, request = requestRef.current) => {
    try {
      const params = buildParams(pg);
      const { data } = await api.get(`/transactions?${params}`, { signal: request?.signal });
      request?.check();
      const incoming = data.data || [];
      setTxs(prev => reset ? incoming : [...prev, ...incoming]);
      setHasMore(pg < data.pagination.pages);
      setPage(pg);

      if (hasFilters && reset) {
        params.set('scope','calculator');
        const {data:{kpis:k}}=await api.get(`/dashboard/snapshot?${params}`,{signal:request?.signal});
        request?.check();
        setTotals({...k,count:k.count+k.countUSD});
      } else if (reset) {
        setTotals(null);
      }
    } catch(err) { if ((!request || request.current()) && !isCanceled(err)) setError(err.response?.data?.error || err.message || 'Error al cargar'); }
  }, [buildParams, hasFilters]);

  // Reset al cambiar filtros/sort
  useEffect(() => {
    const request = requestScope.start();
    requestRef.current = request;
    setError('');
    setLoading(true);
    setLoadingMore(false);
    setPage(1);setTxs([]);setTotals(null);
    setHasMore(false);
    fetchTxPage(1, true, request).finally(() => { if (request.current()) setLoading(false); });
    return () => requestScope.cancel();
  }, [search, typeFilter, paymentFilter, accountFilter, categoryFilter, dateFrom, dateTo, sortBy, sortOrder]);

  // IntersectionObserver scroll infinito
  useEffect(() => {
    if (!loaderRef.current) return;
    const observer = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting && hasMore && !loadingMore && !loading) {
        setLoadingMore(true);
        const request = requestRef.current;
        fetchTxPage(page + 1, false, request).finally(() => { if (request?.current()) setLoadingMore(false); });
      }
    }, { threshold: 0.1 });
    observer.observe(loaderRef.current);
    return () => observer.disconnect();
  }, [hasMore, loadingMore, loading, page, fetchTxPage]);

  const clearAll = () => {
    setSearch(''); setTypeFilter(''); setPayFil('');
    setAccFil(''); setCatFil(''); setDateFrom(''); setDateTo('');
  };

  const deleteMovement = async () => {
    setDeleting(true);
    setDeleteError('');
    try {
      await api.delete(`/transactions/${deleteTarget.id}`);
      refresh();
      setDeleteTarget(null);
      setTxs([]);
      fetchTxPage(1, true);
    } catch (err) {
      setDeleteError(err.response?.data?.error || 'No se pudo eliminar el movimiento.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="min-w-0 space-y-4 p-4 sm:p-6">
      {error && <div role="alert" className="text-red-500">{error}</div>}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-[var(--text)]">Transacciones</h1>
          <p className="text-[var(--muted)] text-sm mt-0.5">Historial completo de movimientos</p>
        </div>
        <button onClick={() => setModal({ open:true, tx:null })} className="btn-primary gap-2 text-sm py-2 px-4"><Icon name="plus" size={17} /> Nueva transacción</button>
      </div>

      <Quality expanded={window.location.search==='?quality=1'} edit={tx=>setModal({open:true,tx})} version={modal.open}/>
      <div className="flex gap-2 flex-wrap text-xs">
        {['Hoy','Esta semana','Este mes'].map(label=><button className="btn-secondary" key={label} onClick={()=>quickPeriod(label)}>{label}</button>)}
        <button className="btn-secondary" onClick={()=>{
          const name=prompt('Nombre del filtro en este dispositivo')?.trim();
          if(name)save({movements:[...presets.filter(p=>p.name!==name),{name,search,typeFilter,paymentFilter,accountFilter,categoryFilter,dateFrom,dateTo}]});
        }}>Guardar filtro</button>
        {presets.map(p=><span key={p.name}><button className="btn-secondary" onClick={()=>applyPreset(p)}>{p.name}</button><button className="px-2" aria-label={'Quitar '+p.name} onClick={()=>save({movements:presets.filter(f=>f!==p)})}>×</button></span>)}
      </div>
      {/* Filters */}
      <div className="card p-3 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2">
          <input type="text" className="input flex-1" placeholder="Buscar por comentario" aria-label="Buscar por comentario"
            value={search} onChange={e => setSearch(e.target.value)} />
          <select className="input sm:w-36" aria-label="Tipo" value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
            <option value="">Todo tipo</option>
            <option value="INCOME">Ingresos</option>
            <option value="EXPENSE">Gastos</option>
          </select>
          <select className="input sm:w-44" aria-label="Medio de pago" value={paymentFilter} onChange={e => setPayFil(e.target.value)}>
            <option value="">Todo medio pago</option>
            <option value="EFECTIVO"> Efectivo</option>
            <option value="DEBITO"> Débito</option>
            <option value="CREDITO"> Crédito</option>
            <option value="TRANSFERENCIA"> Transferencia</option>
          </select>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <select className="input sm:w-52" aria-label="Categoría" value={categoryFilter} onChange={e => setCatFil(e.target.value)}>
            <option value="">Todas las categorías</option>
            {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select className="input flex-1" aria-label="Cuenta" value={accountFilter} onChange={e => setAccFil(e.target.value)}>
            <option value="">Todas las cuentas</option>
            {accounts.length > 0 && (
              <optgroup label="Mis cuentas">
                {accounts.map(a => <option key={a.id} value={`personal::${a.id}`}>{a.name}</option>)}
              </optgroup>
            )}
            {sharedAccounts.length > 0 && (
              <optgroup label="Compartidas">
                {sharedAccounts.map(a => <option key={a.id} value={`shared::${a.id}`}>{a.name} </option>)}
              </optgroup>
            )}
          </select>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 items-center">
          <div className="grid grid-cols-1 min-[400px]:grid-cols-2 sm:flex gap-2 items-center flex-1 min-w-0 w-full">
            <input type="date" className="input flex-1 text-xs" aria-label="Fecha desde" value={dateFrom}
              onChange={e => setDateFrom(e.target.value)} />
            <span className="hidden" aria-hidden="true">—</span>
            <input type="date" className="input flex-1 text-xs" aria-label="Fecha hasta" value={dateTo}
              onChange={e => setDateTo(e.target.value)} />
          </div>
          {hasFilters && (
            <button className="btn-secondary text-sm whitespace-nowrap" onClick={clearAll}>
              ✕ Limpiar filtros
            </button>
          )}
        </div>
      </div>

      {/* Totales */}
      {totals && (
        <div className="card p-3 border-accent/20 bg-accent/5">
          <div className="text-xs font-display font-bold text-accent-light uppercase tracking-widest mb-2">
            Totales — {totals.count} transacciones
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {Object.entries({totalIncome:'Ingresos',totalExpense:'Gastos brutos',totalReimbursement:'Reembolsos',balance:'Balance'}).map(([k,label])=><div key={k} className="bg-surface3 rounded-xl p-2.5 text-center">
              <div className="text-xs text-[var(--subtle)] mb-0.5">{label}</div>
              <div className="font-mono font-bold text-sm">{fmtARS(totals[k])}</div>
              <div className="font-mono text-xs">{fmtUSD(totals[k+'USD'])}</div>
            </div>)}
          </div>
        </div>
      )}

      {loading ? (
        <LoadingIndicator variant="page" label="Cargando transacciones…" />
      ) : (
        <>
          <TransactionLedger
            data={transactions}
            onSort={(f,o) => { setSortBy(f); setSortOrder(o); }}
            sortBy={sortBy} sortOrder={sortOrder}
            onEdit={tx => setModal({ open:true, tx })}
            onDelete={tx => { setDeleteError(''); setDeleteTarget(tx); }}
          />
          {/* Sentinel scroll infinito */}
          <div ref={loaderRef} className="py-4 text-center text-xs text-[var(--subtle)]">
            {loadingMore && <LoadingIndicator variant="inline" label="Cargando más movimientos…" />}
            {!hasMore && transactions.length > 0 && 'No hay más transacciones'}
          </div>
        </>
      )}

      <TransactionModal ledgerLayout open={modal.open} transaction={modal.tx}
        onClose={() => setModal({ open:false, tx:null })}
        onSaved={() => { setTxs([]); fetchTxPage(1, true); }} />
      <Modal open={Boolean(deleteTarget)} onClose={() => { if (!deleting) setDeleteTarget(null); }}
        title="Eliminar movimiento" size="sm" flush footer={
          <div className="flex flex-wrap justify-end gap-2 px-4 py-3">
            <button type="button" className="btn-secondary" disabled={deleting} onClick={() => setDeleteTarget(null)}>Cancelar</button>
            <button type="button" className="btn-danger inline-flex items-center gap-2" disabled={deleting} onClick={deleteMovement}>
              <Icon name="trash" size={16} /> {deleting ? 'Eliminando…' : 'Eliminar movimiento'}
            </button>
          </div>
        }>
        <div className="space-y-2 p-4 text-sm">
          <p>¿Querés eliminar este movimiento?</p>
          {deleteTarget && <p className="font-semibold">{deleteTarget.category?.name || 'Sin categoría'} <span className="text-[var(--muted)]">({deleteTarget.currency === 'USD' ? fmtUSD(deleteTarget.amount) : fmtARS(deleteTarget.amount)})</span></p>}
          {deleteError && <p role="alert" className="text-expense">{deleteError}</p>}
        </div>
      </Modal>
    </div>
  );
}
