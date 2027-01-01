import LoadingStatus from '../components/ui/LoadingStatus';
import useRequestScope from '../hooks/useRequestScope';
import { isCanceled } from '../utils/requestScope';
import { formatCurrency } from '../utils/format';
import { useState, useEffect, useCallback, useRef } from 'react';
import api from '../services/api';
import TransactionTable from '../components/ui/TransactionTable';
import TransactionModal from '../components/ui/TransactionModal';

const LIMIT = 20;

export default function TransactionsPage() {
  const [transactions, setTxs]      = useState([]);
  const [page, setPage]             = useState(1);
  const [hasMore, setHasMore]       = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [sortBy, setSortBy]         = useState('date');
  const [sortOrder, setSortOrder]   = useState('desc');
  const [revision, setRevision] = useState(0);
  const [currency, setCurrency] = useState('');
  const [search, setSearch]         = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [paymentFilter, setPayFil]  = useState('');
  const [accountFilter, setAccFil]  = useState('');
  const [categoryFilter, setCatFil] = useState('');
  const [dateFrom, setDateFrom]     = useState('');
  const [dateTo, setDateTo]         = useState('');
  const [modal, setModal]           = useState({ open:false, tx:null });
  const [loading, setLoading]       = useState(true);
  const [accounts, setAccounts]     = useState([]);
  const [sharedAccounts, setShared] = useState([]);
  const [categories, setCategories] = useState([]);
  const [totals, setTotals]         = useState(null);
  const requestScope = useRequestScope();
  const requestRef = useRef(null);
  const [error, setError] = useState('');
  const [filterError, setFilterError] = useState(false);
  const [filterRetry, setFilterRetry] = useState(0);
  const invalidDates = dateFrom && dateTo && dateFrom > dateTo;
  const loaderRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    const config = { signal: controller.signal };
    setFilterError(false);
    Promise.all([api.get('/accounts', config), api.get('/shared-accounts', config), api.get('/categories', config)])
      .then(([personal, shared, cats]) => {
        if (controller.signal.aborted) return;
        setAccounts(personal.data);
        setShared(shared.data);
        setCategories(cats.data);
      }).catch(() => { if (!controller.signal.aborted) setFilterError(true); });
    return () => controller.abort();
  }, [filterRetry]);

  const hasFilters = !!(currency || search || typeFilter || paymentFilter || accountFilter || categoryFilter || dateFrom || dateTo);

  const buildParams = useCallback((pg) => {
    const params = new URLSearchParams({ page: pg, limit: LIMIT, sortBy, sortOrder });
    if (currency) params.set('currency', currency);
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
  }, [currency, search, typeFilter, paymentFilter, categoryFilter, dateFrom, dateTo, accountFilter, sortBy, sortOrder]);

  const fetchTxPage = useCallback(async (pg, reset = false, request = requestRef.current) => {
    try {
      const params = buildParams(pg);
      if (hasFilters && reset) params.set('summary', 'true');
      const { data } = await api.get(`/transactions?${params}`, { signal: request?.signal });
      request?.check();
      const incoming = data.data || [];
      setTxs(prev => reset ? incoming : [...prev, ...incoming]);
      setHasMore(pg < data.pagination.pages);
      setPage(pg);

      if (reset) setTotals(data.summary ? { ...data.summary, count: data.pagination.total } : null);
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
    setTxs([]);
    setTotals(null);
    if (invalidDates) {
      setLoading(false);
      return () => requestScope.cancel();
    }
    const timer = setTimeout(() => {
      fetchTxPage(1, true, request).finally(() => { if (request.current()) setLoading(false); });
    }, search ? 250 : 0);
    return () => { clearTimeout(timer); requestScope.cancel(); };
  }, [revision, fetchTxPage, requestScope, search, invalidDates]);

  // IntersectionObserver scroll infinito
  useEffect(() => {
    if (!loaderRef.current || error) return;
    const observer = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting && hasMore && !loadingMore && !loading) {
        observer.disconnect();
        setLoadingMore(true);
        const request = requestRef.current;
        fetchTxPage(page + 1, false, request).finally(() => { if (request?.current()) setLoadingMore(false); });
      }
    }, { threshold: 0.1 });
    observer.observe(loaderRef.current);
    return () => observer.disconnect();
  }, [hasMore, loadingMore, loading, page, fetchTxPage, error]);

  const clearAll = () => {
    setCurrency(''); setSearch(''); setTypeFilter(''); setPayFil('');
    setAccFil(''); setCatFil(''); setDateFrom(''); setDateTo('');
  };

  return (
    <div className="p-4 sm:p-6 space-y-4">
      {filterError && <div role="alert" className="text-red-500">No se pudieron cargar los filtros. <button className="underline" onClick={() => setFilterRetry(v => v + 1)}>Reintentar</button></div>}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-[var(--text)]">Transacciones</h1>
          <p className="text-[var(--muted)] text-sm mt-0.5">Historial completo de movimientos</p>
        </div>
        <button onClick={() => setModal({ open:true, tx:null })} className="btn-primary text-sm py-2 px-4">+ Nueva</button>
      </div>

      {/* Filters */}
      <div className="card p-3 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2">
          <input type="text" className="input flex-1" aria-label="Comentario" placeholder="Buscar por comentario…"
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
          <select className="input sm:w-44" value={currency} aria-label="Moneda" onChange={e => setCurrency(e.target.value)}>
            <option value="">Ambas monedas</option><option>ARS</option><option>USD</option>
          </select>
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
            <input type="date" className="input flex-1 text-xs" aria-label="Desde" value={dateFrom}
              onChange={e => setDateFrom(e.target.value)} />
            <span className="hidden" aria-hidden="true">—</span>
            <input type="date" className="input flex-1 text-xs" aria-label="Hasta" value={dateTo}
              onChange={e => setDateTo(e.target.value)} />
          </div>
          {hasFilters && (
            <button className="btn-secondary text-sm whitespace-nowrap" onClick={clearAll}>
              ✕ Limpiar filtros
            </button>
          )}
        </div>
      </div>

      {totals && <section className="card p-4">
        <h2 className="font-semibold text-sm">Totales de {totals.count} {totals.count === 1 ? 'movimiento' : 'movimientos'}</h2>
        {(currency ? [currency] : ['ARS','USD']).map(code =>
          <dl key={code} className="grid grid-cols-2 md:grid-cols-4 gap-3 border-t border-[var(--border)] mt-3 pt-3">
            {[['income','Ingresos'],['expense','Gastos'],['reimbursement','Reembolsos'],['balance','Balance']].map(([field,label]) =>
              <div key={field}>
                <dt className="text-xs text-[var(--muted)]">{label} {code}</dt>
                <dd className="font-semibold text-sm">{formatCurrency(totals[code][field], code)}</dd>
              </div>)}
          </dl>)}
      </section>}

      {invalidDates && <p role="alert" className="text-expense">La fecha inicial debe ser anterior o igual a la final.</p>}
      {error && <div role="alert" className="text-red-500">{error} <button className="underline" onClick={() => setRevision(v => v + 1)}>Volver a cargar</button></div>}
      {invalidDates || (error && !transactions.length) ? null : loading ? (
        <LoadingStatus>Cargando transacciones…</LoadingStatus>
      ) : (
        <>
          <TransactionTable
            data={transactions}
            onSort={(f,o) => { setSortBy(f); setSortOrder(o); }}
            sortBy={sortBy} sortOrder={sortOrder}
            onEdit={tx => setModal({ open:true, tx })}
            onDelete={async tx => {
              if (confirm(`¿Eliminar el movimiento de ${formatCurrency(tx.amount, tx.currency)} en ${tx.category?.name || 'esta categoría'}? Esta acción no se puede deshacer.`)) {
                try {
                  await api.delete(`/transactions/${tx.id}`);
                  setRevision(n => n + 1);
                } catch (err) { setError(err.response?.data?.error || 'No se pudo eliminar el movimiento.'); }
              }
            }}
          />
          {/* Sentinel scroll infinito */}
          <div ref={loaderRef} className="py-4 text-center text-xs text-[var(--subtle)]">
            {loadingMore && <LoadingStatus variant="compact">Cargando más…</LoadingStatus>}
            {!hasMore && transactions.length > 0 && 'No hay más transacciones'}
          </div>
        </>
      )}

      <TransactionModal initialCurrency={currency || 'ARS'} open={modal.open} transaction={modal.tx}
        onClose={() => setModal({ open:false, tx:null })}
        onSaved={() => setRevision(n => n + 1)} />
    </div>
  );
}
