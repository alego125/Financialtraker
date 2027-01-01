import LoadingStatus from '../components/ui/LoadingStatus';
import { currentMonth } from '../components/ui/DashboardFilters';
import useRequestScope from '../hooks/useRequestScope';
import { isCanceled } from '../utils/requestScope';
import { getCompleteResponse } from '../utils/pagination';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import api from '../services/api';
import { formatCurrency, formatDate } from '../utils/format';
import KpiCard from '../components/ui/KpiCard';
import { MonthlyLineChart, CategoryBarChart, ExpensePieChart, StackedBarChart } from '../components/charts/Charts';

const INFINITE_LIMIT = 20;

const fmtARS = v => new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(v||0);
const fmtUSD = v => new Intl.NumberFormat('es-AR',{style:'currency',currency:'USD'}).format(v||0);

const fmtMonthLabel = (val) => { const [y,m] = val.split('-'); return new Date(parseInt(y),parseInt(m)-1,1).toLocaleDateString('es-AR',{month:'long',year:'numeric'}); };

export default function PartnerViewPage() {
  const { partnerId } = useParams();
  const [dashData, setDashData]           = useState(null);
  const [transactions, setTxs]            = useState([]);
  const [txPage, setTxPage]               = useState(1);
  const [hasMore, setHasMore]             = useState(true);
  const [loadingMore, setLoadingMore]     = useState(false);
  const [partnerAccounts, setPartnerAcc]  = useState([]);
  const [loading, setLoading]             = useState(true);
  const [txLoading, setTxLoading]         = useState(false);
  const [error, setError]                 = useState('');
  const requestScope = useRequestScope();
  const requestRef = useRef(null);
  const loaderRef = useRef(null);

  // Filter state
  const [filterMode, setFilterMode]   = useState('month');
  const [filters, setFilters]         = useState({ month: currentMonth() });
  const [showMore, setShowMore]       = useState(false);
  const [availMonths, setAvailMonths] = useState([]);
  const [availYears, setAvailYears]   = useState([]);
  const [categories, setCategories]   = useState([]);

  // Cargar meses/años/categorías disponibles
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    getCompleteResponse(api, `/partnerships/partner/${partnerId}/transactions?page=1&limit=500`, { signal: controller.signal })
      .then(r => {
        if (!active) return;
        const txs = r.data.data || [];
        const months = new Set([currentMonth()]), years = new Set([currentMonth().slice(0, 4)]);
        const cats = new Map();
        txs.forEach(tx => {
          const d = new Date(tx.date);
          const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}`;
          months.add(key);
          years.add(String(d.getUTCFullYear()));
          if (tx.category) cats.set(tx.category.id, tx.category);
        });
        setAvailMonths([...months].sort((a,b)=>b.localeCompare(a)));
        setAvailYears([...years].sort((a,b)=>b.localeCompare(a)));
        setCategories([...cats.values()]);
      }).catch(err => { if (active && !isCanceled(err)) setError('No se pudieron cargar los filtros'); });
    return () => { active = false; controller.abort(); };
  }, [partnerId]);

  const buildFilterParams = useCallback((f) => {
    const params = new URLSearchParams();
    if (f.month)      params.set('month', f.month);
    else if (f.year)  params.set('year', f.year);
    else {
      if (f.dateFrom) params.set('dateFrom', f.dateFrom);
      if (f.dateTo)   params.set('dateTo', f.dateTo);
    }
    if (f.type)       params.set('type', f.type);
    if (f.categoryId) params.set('categoryId', f.categoryId);
    if (f.currency)   params.set('currency', f.currency);
    return params;
  }, []);

  const buildTxParams = useCallback((page, f) => {
    const params = buildFilterParams(f);
    params.set('page', page);
    params.set('limit', INFINITE_LIMIT);
    return params;
  }, [buildFilterParams]);

  const fetchTx = useCallback(async (page = 1, f = filters, request = requestRef.current) => {
    if (!request) return;
    if (page === 1) setTxLoading(true);
    try {
      const { data } = await api.get(`/partnerships/partner/${partnerId}/transactions?${buildTxParams(page, f)}`, { signal: request.signal });
      request.check();
      const incoming = data.data || [];
      setTxs(prev => page === 1 ? incoming : [...prev, ...incoming]);
      setHasMore(page < (data.pagination?.pages || 1));
      setTxPage(page);
    } catch (err) { if ((!request || request.current()) && !isCanceled(err)) setError(err.response?.data?.error || 'No se pudieron cargar los movimientos'); }
    finally { if (page === 1 && request.current()) setTxLoading(false); }
  }, [partnerId, filters, buildTxParams]);

  useEffect(() => {
    const request = requestScope.start();
    requestRef.current = request;
    setLoading(true); setError(''); setHasMore(false);
    Promise.all([
      api.get(`/partnerships/partner/${partnerId}/solo?${buildFilterParams(filters)}`, { signal: request.signal }),
      api.get(`/partnerships/partner/${partnerId}/accounts`, { signal: request.signal }),
      fetchTx(1, filters, request),
    ]).then(([dashRes, accRes]) => {
      request.check(); setDashData(dashRes.data); setPartnerAcc(accRes.data || []);
    }).catch(err => { if ((!request || request.current()) && !isCanceled(err)) setError(err.response?.data?.error || 'No se pudo cargar'); })
      .finally(() => { if (request.current()) setLoading(false); });
    return () => requestScope.cancel();
  }, [partnerId, filters]);

  // IntersectionObserver — scroll infinito
  useEffect(() => {
    if (!loaderRef.current) return;
    const observer = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting && hasMore && !loadingMore && !txLoading) {
        setLoadingMore(true);
        const request = requestRef.current;
        fetchTx(txPage + 1, filters, request).finally(() => { if (request?.current()) setLoadingMore(false); });
      }
    }, { threshold: 0.1 });
    observer.observe(loaderRef.current);
    return () => observer.disconnect();
  }, [hasMore, loadingMore, txLoading, txPage, fetchTx]);

  const applyFilters = (newFilters) => { setFilters(newFilters); };
  const clearFilters = () => {
    setFilterMode('month'); setShowMore(false); setFilters({ month: currentMonth() });
  };

  const handleModeChange = (v) => {
    setFilterMode(v);
    if (v === 'month') {
      const m = filters.month || availMonths[0] || currentMonth();
      applyFilters({ month: m });
    } else if (v === 'year') {
      const y = filters.year || availYears[0] || currentMonth().slice(0, 4);
      applyFilters({ year: y });
    } else {
      applyFilters({ ...filters, month: undefined, year: undefined });
    }
  };

  const hasExtra = Object.entries(filters).some(([k,v]) => v && !['month','year','dateFrom','dateTo'].includes(k));

  if (loading) return <LoadingStatus>Cargando finanzas compartidas…</LoadingStatus>;
  if (error) return (
    <div className="p-4 sm:p-8">
      <div className="card p-8 text-center max-w-sm mx-auto">
        <div className="text-4xl mb-3">🔒</div>
        <div className="text-[var(--text)] font-display font-bold mb-1">Sin acceso</div>
        <div className="text-[var(--muted)] text-sm mb-5">{error}</div>
        <Link to="/partnerships" className="btn-primary text-sm">Ver vínculos</Link>
      </div>
    </div>
  );

  if (!dashData) return null;

  const partner   = dashData.partner || {};
  const kpis      = dashData.kpis    || { totalIncome:0, totalExpense:0, balance:0, savingsRate:0 };
  const chartsRaw = dashData.charts  || { monthly:[], categoryExpense:[], pie:[] };
  const charts = {
    ...chartsRaw,
    categoryExpense: ((filters.currency === 'USD' ? chartsRaw.categoryExpenseUSD : chartsRaw.categoryExpense)||[]).map(c => ({
      ...c,
      value: c.value ?? c.amount ?? 0,
    })),
  };
  const PT        = { EFECTIVO:' Ef.', DEBITO:' Déb.', CREDITO:' Cré.', TRANSFERENCIA:' Tr.' };
  const typeBadge = { INVESTMENT:'', CREDIT:'' };

  return (
    <div className="min-w-0 max-w-full [overflow-wrap:anywhere] p-4 sm:p-6 lg:p-8 space-y-6">

      {/* Header */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-2 text-xs flex-wrap">
            <Link to="/" className="text-[var(--subtle)] hover:text-[var(--text2)]">← Dashboard</Link>
            <span className="text-[var(--subtle)]">/</span>
            <span className="text-violet-400 font-display font-medium truncate">Solo sus finanzas</span>
          </div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-violet-500/20 border border-violet-500/30 flex items-center justify-center text-violet-400 font-display font-bold text-lg flex-shrink-0">
              {(partner.name||'?').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl sm:text-3xl font-display font-bold text-[var(--text)]">Finanzas de {partner.name}</h1>
              <p className="text-[var(--muted)] text-xs font-mono truncate">{partner.email}</p>
            </div>
          </div>
        </div>
        <span className="bg-violet-500/10 border border-violet-500/20 rounded-xl px-3 py-1.5 text-xs text-violet-400 font-mono flex-shrink-0">👁️ Solo lectura</span>
      </div>

      {/* Filtros globales */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex gap-1 bg-surface3 p-1 rounded-xl border border-[var(--border)]">
            {[['month','📅 Mes'],['year','📆 Año'],['range','🗓️ Rango']].map(([v,l]) => (
              <button key={v} onClick={() => handleModeChange(v)}
                className={`px-3 py-1.5 rounded-lg text-xs font-display font-semibold transition-all ${filterMode===v?'bg-accent text-[var(--on-primary)]':'text-[var(--muted)] hover:text-[var(--text)]'}`}>{l}</button>
            ))}
          </div>

          {filterMode === 'month' && (
            <select className="input text-xs py-2 max-w-[200px]" value={filters.month || currentMonth()}
              onChange={e => applyFilters({ month: e.target.value })}>
              {availMonths.length === 0 && <option value={currentMonth()}>{fmtMonthLabel(currentMonth())}</option>}
              {availMonths.map(m => <option key={m} value={m}>{fmtMonthLabel(m)}</option>)}
            </select>
          )}

          {filterMode === 'year' && (
            <select className="input text-xs py-2 w-24" value={filters.year || currentMonth().slice(0, 4)}
              onChange={e => applyFilters({ year: e.target.value })}>
              {availYears.length === 0 && <option value={currentMonth().slice(0, 4)}>{new Date().getFullYear()}</option>}
              {availYears.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          )}

          {filterMode === 'range' && (
            <div className="flex items-center gap-2">
              <input type="date" className="input text-xs py-2 w-36" value={filters.dateFrom||''}
                onChange={e => applyFilters({...filters, dateFrom:e.target.value, month:undefined, year:undefined})} />
              <span className="text-[var(--subtle)] text-xs">—</span>
              <input type="date" className="input text-xs py-2 w-36" value={filters.dateTo||''}
                onChange={e => applyFilters({...filters, dateTo:e.target.value, month:undefined, year:undefined})} />
            </div>
          )}

          <button onClick={() => setShowMore(o => !o)}
            className={`btn-secondary text-xs py-2 px-3 ${showMore||hasExtra ? 'border-accent/40 text-accent-light' : ''}`}>
             Más{hasExtra ? ` (${Object.entries(filters).filter(([k,v])=>v&&!['month','year','dateFrom','dateTo'].includes(k)).length})` : ''}
          </button>
          <button onClick={clearFilters} className="text-xs text-[var(--subtle)] hover:text-[var(--text2)] transition-colors">✕ Limpiar</button>
        </div>

        {showMore && (
          <div className="card p-3 border-accent/20 grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="label">Tipo</label>
              <select className="input text-xs" value={filters.type||''}
                onChange={e => applyFilters({...filters, type: e.target.value||undefined})}>
                <option value="">Todos</option>
                <option value="INCOME">Ingresos</option>
                <option value="EXPENSE">Gastos</option>
              </select>
            </div>
            <div>
              <label className="label">Categoría</label>
              <select className="input text-xs" value={filters.categoryId||''}
                onChange={e => applyFilters({...filters, categoryId: e.target.value||undefined})}>
                <option value="">Todas</option>
                {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Moneda</label>
              <select className="input text-xs" value={filters.currency||''}
                onChange={e => applyFilters({...filters, currency: e.target.value||undefined})}>
                <option value="">Todas</option>
                <option value="ARS">$ ARS</option>
                <option value="USD">U$D USD</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Ingresos ARS" sub={formatCurrency(kpis.totalIncomeUSD, 'USD')} value={formatCurrency(kpis.totalIncome)}  color="income"  icon="↑" />
        <KpiCard label="Gastos ARS" sub={formatCurrency(kpis.totalExpenseUSD, 'USD')} value={formatCurrency(kpis.totalExpense)} color="expense" icon="↓" />
        <KpiCard label="Balance ARS" sub={formatCurrency(kpis.balanceUSD, 'USD')} value={formatCurrency(kpis.balance)}      color={kpis.balance>=0?'income':'expense'} icon="" />
        <KpiCard label="Tasa Ahorro ARS" sub={`USD: ${kpis.savingsRateUSD ?? 0}%`} value={`${kpis.savingsRate}%`}            color="accent"  icon="" />
      </div>

      {/* Cuentas del partner */}
      {partnerAccounts.length > 0 && (
        <div>
          <h2 className="text-sm font-display font-bold text-[var(--text)] mb-3">Cuentas de {partner.name}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {partnerAccounts.map(a => (
              <div key={a.id} className="card p-4 border-[var(--border)]">
                <div className="flex items-start justify-between mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-xl flex items-center justify-center font-bold text-sm flex-shrink-0"
                      style={{backgroundColor:a.color+'33',border:`1px solid ${a.color}88`,color:a.color}}>
                      {a.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-display font-semibold text-[var(--text)] truncate">{a.name}</div>
                      {a.accountType && a.accountType !== 'REGULAR' && (
                        <div className="text-xs text-[var(--subtle)]">{typeBadge[a.accountType]} {a.accountType==='INVESTMENT'?'Inversión':'Crédito'}</div>
                      )}
                    </div>
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span className="text-[var(--muted)] text-xs">ARS</span>
                    <span className={`font-mono font-bold text-sm ${(a.currentBalance||0)>=0?'text-income':'text-expense'}`}>{fmtARS(a.currentBalance)}</span>
                  </div>
                  {(a.currentBalanceUSD||0) !== 0 && (
                    <div className="flex justify-between">
                      <span className="text-[var(--muted)] text-xs">USD</span>
                      <span className={`font-mono font-bold text-sm ${(a.currentBalanceUSD||0)>=0?'text-accent-light':'text-expense'}`}>{fmtUSD(a.currentBalanceUSD)}</span>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-2 card p-3 bg-surface3 border-[var(--border2)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-display font-semibold text-[var(--muted)]">Total ARS</span>
              <span className="font-mono font-bold text-sm text-accent-light">{fmtARS(partnerAccounts.reduce((s,a)=>s+(a.currentBalance||0),0))}</span>
            </div>
          </div>
        </div>
      )}

      {/* Charts */}
      {charts.monthly?.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="card p-4 sm:p-5"><h2 className="text-sm font-display font-bold text-[var(--text)] mb-4">Evolución Mensual</h2><MonthlyLineChart currency={filters.currency || 'ARS'} data={charts.monthly} /></div>
          <div className="card p-4 sm:p-5"><h2 className="text-sm font-display font-bold text-[var(--text)] mb-4">Apilado</h2><StackedBarChart currency={filters.currency || 'ARS'} data={charts.monthly} /></div>
        </div>
      )}
      {charts.categoryExpense?.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="card p-4 sm:p-5"><h2 className="text-sm font-display font-bold text-[var(--text)] mb-4">Por Categoría</h2><CategoryBarChart currency={filters.currency || 'ARS'} data={charts.categoryExpense} /></div>
          <div className="card p-4 sm:p-5"><h2 className="text-sm font-display font-bold text-[var(--text)] mb-4">Distribución</h2><ExpensePieChart currency={filters.currency || 'ARS'} data={charts.categoryExpense} /></div>
        </div>
      )}

      {/* Transacciones con scroll infinito */}
      <div>
        <h2 className="text-sm font-display font-bold text-[var(--text)] mb-3">Transacciones de {partner.name}</h2>

        {txLoading && transactions.length === 0 ? (
          <LoadingStatus variant="compact">Cargando movimientos…</LoadingStatus>
        ) : transactions.length === 0 ? (
          <div className="card p-8 text-center">
            <div className="text-3xl mb-2">📭</div>
            <div className="text-[var(--muted)] text-sm">Sin transacciones para el período seleccionado</div>
          </div>
        ) : (
          <div className="card overflow-hidden">
            {/* Desktop */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-[var(--border)]">
                  {['Fecha','Tipo','Categoría','Cuenta','Pago','Comentario','Monto'].map((h,i)=>(
                    <th key={i} className={`px-3 py-3 text-xs font-display font-semibold text-[var(--subtle)] uppercase ${i===6?'text-right':'text-left'}`}>{h}</th>
                  ))}
                </tr></thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {transactions.map(tx=>(
                    <tr key={tx.id} className="hover:bg-surface3/50 transition-colors">
                      <td className="px-3 py-3 font-mono text-[var(--muted)] text-xs whitespace-nowrap">{formatDate(tx.date)}</td>
                      <td className="px-3 py-3">
                        {tx.isReimbursement
                          ? <span className="inline-flex items-center gap-1 text-xs font-display font-semibold px-2 py-0.5 rounded-full bg-blue-500/20 border border-blue-500/30 text-blue-300">↩ Reembolso</span>
                          : <span className={tx.type==='INCOME'?'badge-income':'badge-expense'}>{tx.type==='INCOME'?'↑ Ingreso':'↓ Gasto'}</span>
                        }
                      </td>
                      <td className="px-3 py-3">
                        <span className="flex items-center gap-1">
                          {tx.category?.color&&<span className="w-2 h-2 rounded-full flex-shrink-0" style={{backgroundColor:tx.category.color}}/>}
                          <span className="text-[var(--text2)] text-xs truncate max-w-24">{tx.category?.name||'—'}</span>
                        </span>
                      </td>
                      <td className="px-3 py-3 text-xs">
                        {tx.sharedAccount ? <span className="text-violet-400 truncate max-w-20 block">{tx.sharedAccount.name} </span>
                        : tx.account ? <span className="text-[var(--text2)] truncate max-w-20 block">{tx.account.name}</span>
                        : <span className="text-[var(--subtle)]">—</span>}
                      </td>
                      <td className="px-3 py-3 text-xs text-[var(--muted)] whitespace-nowrap">{tx.paymentType?PT[tx.paymentType]:'—'}</td>
                      <td className="px-3 py-3 text-[var(--muted)] text-xs truncate max-w-28">{tx.comment||'—'}</td>
                      <td className={`px-3 py-3 text-right font-mono font-semibold text-sm whitespace-nowrap ${tx.type==='INCOME'?'text-income':'text-expense'}`}>
                        {tx.type==='INCOME'?'+':'-'}{formatCurrency(tx.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Mobile */}
            <div className="md:hidden divide-y divide-[var(--border)]">
              {transactions.map(tx=>(
                <div key={tx.id} className="p-4">
                  <div className="flex flex-col sm:flex-row items-start justify-between gap-2 mb-1">
                    {tx.isReimbursement
                      ? <span className="inline-flex items-center gap-1 text-xs font-display font-semibold px-2 py-0.5 rounded-full bg-blue-500/20 border border-blue-500/30 text-blue-300">↩ Reimb.</span>
                      : <span className={tx.type==='INCOME'?'badge-income':'badge-expense'}>{tx.type==='INCOME'?'↑ Ing':'↓ Gst'}</span>
                    }
                    <span className={`font-mono font-bold text-sm min-w-0 max-w-full [overflow-wrap:anywhere] ${tx.isReimbursement?'text-blue-300':tx.type==='INCOME'?'text-income':'text-expense'}`}>
                      {tx.type==='INCOME'?'+':'-'}{formatCurrency(tx.amount)}
                    </span>
                  </div>
                  <div className="text-xs text-[var(--subtle)] space-y-0.5">
                    <div className="font-mono">{formatDate(tx.date)}</div>
                    {tx.category&&<div className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full" style={{backgroundColor:tx.category.color}}/>{tx.category.name}</div>}
                    {(tx.account||tx.sharedAccount)&&<div>{(tx.account||tx.sharedAccount)?.name}{tx.sharedAccount&&' '}</div>}
                    {tx.comment&&<div>{tx.comment}</div>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Sentinel scroll infinito — fuera del card */}
        <div ref={loaderRef} className="py-4 text-center text-xs text-[var(--subtle)]">
          {loadingMore && <LoadingStatus variant="compact">Cargando más…</LoadingStatus>}
          {!hasMore && transactions.length > 0 && 'No hay más transacciones'}
        </div>
      </div>
    </div>
  );
}
