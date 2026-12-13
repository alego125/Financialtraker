import LoadingIndicator from '../components/ui/LoadingIndicator';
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
  const [transactions, setTxs]      = useState([]);
  const [page, setPage]             = useState(1);
  const [hasMore, setHasMore]       = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [sortBy, setSortBy]         = useState('date');
  const [sortOrder, setSortOrder]   = useState('desc');
  const [search, setSearch]         = useState('');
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
        const allParams = buildParams(1);
        allParams.set('limit', 500);
        const { data: all } = await getCompleteResponse(api, `/transactions?${allParams}`, { signal: request?.signal });
        request?.check();
        let incARS=0, expARS=0, incUSD=0, expUSD=0;
        for (const tx of (all.data||[])) {
          const amt = parseFloat(tx.amount||0);
          const isUSD = tx.currency === 'USD';
          if (tx.type==='INCOME') { isUSD ? (incUSD+=amt) : (incARS+=amt); }
          else                    { isUSD ? (expUSD+=amt) : (expARS+=amt); }
        }
        setTotals({ incARS, expARS, incUSD, expUSD, count: all.pagination?.total||0 });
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
    setPage(1);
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
        <section className="border border-[var(--summary-line)] bg-[var(--summary-bg)] p-3 text-[var(--summary-ink)] sm:p-4">
          <h2 className="mb-3 text-base">Totales del filtro <span className="ml-1 text-xs text-[var(--summary-muted)]">({totals.count})</span></h2>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ['Ingresos ARS', fmtARS(totals.incARS)],
              ['Gastos ARS', fmtARS(totals.expARS)],
              ['Balance ARS', fmtARS(totals.incARS - totals.expARS)],
              ...((totals.incUSD > 0 || totals.expUSD > 0) ? [['Gastos USD', fmtUSD(totals.expUSD)]] : []),
            ].map(([label, value]) => <div key={label} className="min-w-0">
              <dt className="text-xs text-[var(--summary-muted)]">{label}</dt>
              <dd className="text-sm font-semibold tabular-nums [overflow-wrap:anywhere]">{value}</dd>
            </div>)}
          </dl>
        </section>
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
