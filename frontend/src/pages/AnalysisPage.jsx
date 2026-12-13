import LoadingIndicator from '../components/ui/LoadingIndicator';
import { isCanceled } from '../utils/requestScope';
import { getCompleteResponse } from '../utils/pagination';
import { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import { formatCurrency } from '../utils/format';
import { sumAccountBalances } from '../utils/accountTotals';
import KpiCard from '../components/ui/KpiCard';
import AccountMultiSelect from '../components/ui/AccountMultiSelect';
import CategoryMultiSelect from '../components/ui/CategoryMultiSelect';
import { MonthlyChartSelector, AccountBalanceLineChart, CurrencyComparisonChart } from '../components/charts/Charts';

const sourceType = src => src.includes(':') ? src.split(':')[0] : src;
const getPartnerId = src => src.includes(':') ? src.split(':')[1] : null;

const currentMonth = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};
const currentYear = () => String(new Date().getFullYear());

const defaultFilters = () => ({ month: currentMonth() });

export default function AnalysisPage() {
  const [partnerships, setPartnerships] = useState([]);
  const [source, setSource] = useState('mine'); // 'mine' | 'partner:<id>' | 'both:<id>'
  const [filters, setFilters] = useState(defaultFilters());
  const [accounts, setAccounts] = useState(null);
  const [sharedAccounts, setSharedAccounts] = useState(null);
  const [categories, setCategories] = useState([]);
  const [selectedAccounts, setSelectedAccounts] = useState([]);
  const [selectedCats, setSelectedCats] = useState([]);
  const [currency, setCurrency] = useState('');
  const [error, setError] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState('month'); // 'month' | 'year' | 'range'
  const [partnerBalanceData, setPartnerBalanceData] = useState(null);
  const [partnerCats, setPartnerCats] = useState([]);

  useEffect(() => {
    api.get('/partnerships').then(r => setPartnerships((r.data || []).filter(p => p.status === 'ACCEPTED'))).catch(err => { if (!isCanceled(err)) setError('No se pudieron cargar los filtros'); });
    api.get('/accounts').then(r => setAccounts(r.data)).catch(err => { if (!isCanceled(err)) setError('No se pudieron cargar los filtros'); });
    api.get('/shared-accounts').then(r => setSharedAccounts(r.data || [])).catch(err => { if (!isCanceled(err)) setError('No se pudieron cargar las cuentas compartidas para el filtro'); });
    api.get('/categories').then(r => setCategories(r.data)).catch(err => { if (!isCanceled(err)) setError('No se pudieron cargar los filtros'); });
  }, []);

  const stype = sourceType(source);
  const pid = getPartnerId(source);

  // Al cambiar de fuente (Mío/Partner/Ambos), las cuentas/categorías seleccionadas
  // podrían pertenecer al dueño equivocado — se resetean para no filtrar con IDs ajenos.
  const changeSource = (newSource) => {
    setSource(newSource);
    setSelectedAccounts([]);
    setSelectedCats([]);
  };

  // Cuando se mira partner/both, las cuentas y categorías propias no alcanzan:
  // hay que traer también las del partner para no mandar IDs que solo matchean las propias.
  useEffect(() => {
    if (stype === 'mine' || !pid) { setPartnerBalanceData(null); setPartnerCats([]); return; }
    const controller = new AbortController();
    let active = true;
    api.get(`/partnerships/partner/${pid}/accounts`, { signal: controller.signal })
      .then(r => { if (active) setPartnerBalanceData({ id: pid, accounts: r.data || [] }); })
      .catch(err => { if (active && !isCanceled(err)) setError('No se pudieron cargar los filtros del socio'); });
    getCompleteResponse(api, `/partnerships/partner/${pid}/transactions?page=1&limit=500`, { signal: controller.signal })
      .then(r => {
        if (!active) return;
        const txs = r.data.data || [];
        const cats = new Map();
        txs.forEach(tx => { if (tx.category) cats.set(tx.category.id, tx.category); });
        setPartnerCats([...cats.values()]);
      })
      .catch(err => { if (active && !isCanceled(err)) setError('No se pudieron cargar los filtros del socio'); });
    return () => { active = false; controller.abort(); };
  }, [pid, stype]);

  const partnerAccounts = partnerBalanceData?.id === pid ? partnerBalanceData?.accounts : null;
  const relevantSharedAccounts = stype === 'mine' ? sharedAccounts
    : sharedAccounts?.filter(account => account.partner?.id === pid);
  const ownOptions = accounts ?? [];
  const partnerOptions = partnerAccounts ?? [];
  const sharedOptions = (relevantSharedAccounts ?? []).map(account => ({ ...account, name: `${account.name} (compartida)` }));
  const accountOptions = stype === 'mine' ? [...ownOptions, ...sharedOptions]
    : stype === 'both' ? [...ownOptions, ...partnerOptions, ...sharedOptions] : partnerOptions;
  const categoryOptions = stype === 'mine'
    ? categories.map(c => ({ ...c, owner: 'mine' }))
    : [...categories.map(c => ({ ...c, owner: 'mine' })), ...partnerCats.map(c => ({ ...c, owner: 'partner' }))];
  const activePartnerName = pid ? partnerships.find(p => p.partner?.id === pid)?.partner?.name : null;

  const monthOptions = [];
  {
    const now = new Date();
    for (let i = 0; i < 24; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const val = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
      monthOptions.push({ val, label });
    }
  }
  const yearOptions = [2023, 2024, 2025, 2026].map(y => String(y));

  const setMonthFilter = (m) => {
    setFilters(f => ({ ...f, month: m, year: undefined, dateFrom: undefined, dateTo: undefined }));
    setMode('month');
  };
  const setYearFilter = (y) => {
    setFilters(f => ({ ...f, year: y, month: undefined, dateFrom: undefined, dateTo: undefined }));
    setMode('year');
  };
  const setRangeFilter = (key, val) => {
    setFilters(f => ({ ...f, [key]: val, month: undefined, year: undefined }));
    setMode('range');
  };
  const handleModeChange = (v) => {
    setMode(v);
    if (v === 'year') {
      const y = filters.year || currentYear();
      setFilters(f => ({ ...f, year: y, month: undefined, dateFrom: undefined, dateTo: undefined }));
    } else if (v === 'month') {
      const m = filters.month || currentMonth();
      setFilters(f => ({ ...f, month: m, year: undefined, dateFrom: undefined, dateTo: undefined }));
    } else if (v === 'range') {
      setFilters(f => ({ ...f, month: undefined, year: undefined }));
    }
  };

  const buildParams = useCallback(() => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => { if (v) params.set(k, v); });
    params.set('source', stype);
    if (pid) params.set('partnerId', pid);
    if (selectedAccounts.length) params.set('accountIds', selectedAccounts.join(','));
    if (selectedCats.length) params.set('categoryIds', selectedCats.join(','));
    if (currency) params.set('currency', currency);
    return params;
  }, [filters, stype, pid, selectedAccounts, selectedCats, currency]);

  useEffect(() => {
    setLoading(true);
    const controller = new AbortController();
    let active = true;
    setError('');
    api.get(`/analysis?${buildParams()}`, { signal: controller.signal })
      .then(r => { if (active) setData(r.data); })
      .catch(err => { if (active && !isCanceled(err)) setError(err.response?.data?.error || 'No se pudo cargar el análisis'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [buildParams]);

  const view = stype === 'both' ? data?.combined : stype === 'partner' ? data?.partner : data?.mine;

  const addAccountFilter = (id) => setSelectedAccounts(prev => prev.includes(id) ? prev : [...prev, id]);
  const addCategoryFilter = (id) => setSelectedCats(prev => prev.includes(id) ? prev : [...prev, id]);

  if (loading && !data) return <LoadingIndicator variant="page" label="Cargando análisis…" />;
  const kpis = view?.kpis;
  const shared = stype === 'partner' ? null : data?.shared;
  const hasAccountBalances = stype === 'partner' ? partnerAccounts !== null
    : accounts !== null && sharedAccounts !== null && (stype !== 'both' || partnerAccounts !== null);
  const currentAccounts = [
    ...(stype === 'partner' ? [] : ownOptions.map(account => ({ ...account, owner: 'mine' }))),
    ...(stype === 'mine' ? [] : partnerOptions.map(account => ({ ...account, owner: 'partner' }))),
    ...(stype === 'partner' ? [] : (relevantSharedAccounts ?? []).map(account => ({ ...account, owner: 'shared' }))),
  ].filter(account => !selectedAccounts.length || selectedAccounts.includes(account.id));
  const currentTotals = hasAccountBalances ? sumAccountBalances(currentAccounts) : null;
  const balanceARS = currentTotals?.ars ?? ((kpis?.balance ?? 0) + (shared?.totalBalance ?? 0));
  const balanceUSD = currentTotals?.usd ?? ((kpis?.balanceUSD ?? 0) + (shared?.totalBalanceUSD ?? 0));
  const variationByAccount = new Map((view?.accounts ?? []).map(account => [account.id, account.variationPct]));
  const balanceAccounts = hasAccountBalances ? currentAccounts.map(account => ({
    ...account,
    balance: Number(account.currentBalance || 0),
    balanceUSD: Number(account.currentBalanceUSD || 0),
    variationPct: variationByAccount.get(account.id),
  })) : [
    ...(view?.accounts ?? []),
    ...(shared?.accounts ?? []).map(account => ({ ...account, owner: 'shared' })),
  ];
  const balanceScope = balanceAccounts.some(account => account.owner === 'shared') ? 'Incluye cuentas compartidas' : undefined;
  // Cuando se filtra solo por USD, la serie ARS queda vacía por diseño (el backend la filtra) —
  // mostramos el breakdown en USD en ese caso si está disponible (no aplica en modo 'both', que no lo trae combinado:
  // en ese caso caemos al categoryBreakdown combinado, que el backend ya filtra en ARS o USD según `currency`).
  const showingUSD = currency === 'USD' && !!view?.categoryBreakdownUSD;
  const catData = showingUSD ? view.categoryBreakdownUSD : view?.categoryBreakdown;

  return (
    <div className="min-w-0 max-w-full [overflow-wrap:anywhere] p-4 sm:p-6 lg:p-8 space-y-6">
      {error && <div role="alert" className="text-red-500">{error}</div>}
      {loading && <LoadingIndicator variant="inline" label="Actualizando análisis…" />}
      <div>
        <h1 className="text-2xl sm:text-3xl font-display font-bold text-[var(--text)]">Análisis</h1>
        <p className="text-[var(--muted)] text-sm mt-0.5">Patrimonio, saldos por cuenta y deuda a través del tiempo</p>
      </div>

      {partnerships.length > 0 && (
        <div className="flex gap-1 bg-surface3 p-1 rounded-xl border border-[var(--border)] w-fit">
          <button onClick={() => changeSource('mine')} className={`px-3 py-1.5 rounded-lg text-xs font-display font-semibold transition-all ${stype === 'mine' ? 'bg-accent text-[var(--on-primary)]' : 'text-[var(--muted)] hover:text-[var(--text)]'}`}>Mío</button>
          {partnerships.map(p => (
            <div key={p.partner.id} className="flex gap-1">
              <button onClick={() => changeSource(`partner:${p.partner.id}`)} className={`px-3 py-1.5 rounded-lg text-xs font-display font-semibold transition-all ${source === `partner:${p.partner.id}` ? 'bg-accent text-[var(--on-primary)]' : 'text-[var(--muted)] hover:text-[var(--text)]'}`}>{p.partner.name}</button>
              <button onClick={() => changeSource(`both:${p.partner.id}`)} className={`px-3 py-1.5 rounded-lg text-xs font-display font-semibold transition-all ${source === `both:${p.partner.id}` ? 'bg-accent text-[var(--on-primary)]' : 'text-[var(--muted)] hover:text-[var(--text)]'}`}>Ambos</button>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex gap-1 bg-surface3 p-1 rounded-xl border border-[var(--border)]">
          {[['month', 'Mes'], ['year', 'Año'], ['range', 'Rango']].map(([v, l]) => (
            <button key={v} onClick={() => handleModeChange(v)}
              className={`px-3 py-1.5 rounded-lg text-xs font-display font-semibold transition-all ${mode === v ? 'bg-accent text-[var(--on-primary)]' : 'text-[var(--muted)] hover:text-[var(--text)]'}`}>
              {l}
            </button>
          ))}
        </div>

        {mode === 'month' && (
          <select className="input max-w-xs text-xs py-2"
            value={filters.month || currentMonth()}
            onChange={e => setMonthFilter(e.target.value)}>
            {monthOptions.map(o => <option key={o.val} value={o.val}>{o.label}</option>)}
          </select>
        )}

        {mode === 'year' && (
          <select className="input w-28 text-xs py-2"
            value={filters.year || currentYear()}
            onChange={e => setYearFilter(e.target.value)}>
            {yearOptions.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        )}

        {mode === 'range' && (
          <div className="flex gap-2 items-center">
            <input type="date" className="input text-xs py-2 w-36"
              value={filters.dateFrom || ''}
              onChange={e => setRangeFilter('dateFrom', e.target.value)} />
            <span className="text-[var(--subtle)] text-xs">—</span>
            <input type="date" className="input text-xs py-2 w-36"
              value={filters.dateTo || ''}
              onChange={e => setRangeFilter('dateTo', e.target.value)} />
          </div>
        )}

        <div className="w-48"><AccountMultiSelect accounts={accountOptions} selected={selectedAccounts} onChange={setSelectedAccounts} /></div>
        <div className="w-56"><CategoryMultiSelect categories={categoryOptions} selected={selectedCats} onChange={setSelectedCats} showOwner={stype === 'both'} partnerName={activePartnerName} /></div>
        <select className="input text-xs w-auto" value={currency} onChange={e => setCurrency(e.target.value)}>
          <option value="">Todas las monedas</option>
          <option value="ARS">$ ARS</option>
          <option value="USD">U$D USD</option>
        </select>
        {(selectedAccounts.length > 0 || selectedCats.length > 0) && (
          <div className="flex gap-2 flex-wrap">
            {selectedAccounts.map(id => {
              const acc = accountOptions.find(a => a.id === id);
              return <span key={id} className="text-xs bg-surface3 border border-[var(--border)] rounded-full px-2.5 py-1 flex items-center gap-1.5">{acc?.name || id}<button onClick={() => setSelectedAccounts(p => p.filter(x => x !== id))} className="text-[var(--subtle)] hover:text-[var(--text)]">✕</button></span>;
            })}
            {selectedCats.map(id => {
              const cat = categoryOptions.find(c => c.id === id);
              return <span key={id} className="text-xs bg-surface3 border border-[var(--border)] rounded-full px-2.5 py-1 flex items-center gap-1.5">{cat?.name || id}<button onClick={() => setSelectedCats(p => p.filter(x => x !== id))} className="text-[var(--subtle)] hover:text-[var(--text)]">✕</button></span>;
            })}
          </div>
        )}
      </div>

      {kpis && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <section className="section-summary col-span-full grid grid-cols-2 gap-3 p-4" aria-label="Balance por moneda">
            <div className="min-w-0" role="region" aria-label="Balance Total ARS">
              <p className="text-xs">Balance Total ARS</p>
              <strong className="text-lg font-semibold tabular-nums [overflow-wrap:anywhere] sm:text-2xl">{formatCurrency(balanceARS)}</strong>
            </div>
            <div className="min-w-0 border-l border-[var(--summary-line)] pl-3" role="region" aria-label="Balance Total USD">
              <p className="text-xs">Balance Total USD</p>
              <strong className="text-lg font-semibold tabular-nums [overflow-wrap:anywhere] sm:text-2xl">{formatCurrency(balanceUSD, 'USD')}</strong>
            </div>
            {balanceScope && <p className="col-span-full text-xs">{balanceScope}</p>}
          </section>
          <KpiCard label="Ingresos" value={formatCurrency(kpis.income)} color="income" icon="↑" trend={kpis.variation?.income} />
          <KpiCard label="Ingresos USD" value={formatCurrency(kpis.incomeUSD, 'USD')} color="income" icon="↑" trend={kpis.variation?.incomeUSD} />
          <KpiCard label="Gastos ARS" value={formatCurrency(kpis.expense)} color="expense" icon="↓" trend={kpis.variation?.expense} />
          <KpiCard label="Gastos USD" value={formatCurrency(kpis.expenseUSD, 'USD')} color="expense" icon="↓" trend={kpis.variation?.expenseUSD} />
          <KpiCard label="Neto" value={formatCurrency(kpis.net)} color={kpis.net >= 0 ? 'income' : 'expense'} icon="" />
          <KpiCard label="Deuda Tarjetas" value={formatCurrency(kpis.creditDebt)} color={kpis.creditDebt > 0 ? 'expense' : 'neutral'} icon="" />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {view?.monthlySeries?.length > 0 && (
          <MonthlyChartSelector data={view.monthlySeries} />
        )}
        {view && (
          <div className="card p-4 sm:p-5">
            <h2 className="text-sm font-display font-bold text-[var(--text)] mb-4">Gastos por Categoría</h2>
            {catData?.length > 0 ? (
              <div className="flex flex-col gap-1">
                {catData.slice(0, 8).map(c => (
                  <button key={c.categoryId} onClick={() => addCategoryFilter(c.categoryId)}
                    className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-surface3 text-left text-xs">
                    <span className="min-w-0 flex flex-wrap items-center gap-2"><span className="w-2 h-2 rounded-full" style={{ backgroundColor: c.color }} />{c.name}</span>
                    <span className="font-mono">{formatCurrency(c.amount, showingUSD ? 'USD' : 'ARS')} · {c.percentage}%</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="text-xs text-[var(--subtle)] py-6 text-center">Sin datos</div>
            )}
          </div>
        )}
        {view?.accountBalanceSeries?.length > 0 && (
          <div className="card p-4 sm:p-5">
            <h2 className="text-sm font-display font-bold text-[var(--text)] mb-4">Historial de saldos de cuentas personales</h2>
            <AccountBalanceLineChart data={view.accountBalanceSeries} />
          </div>
        )}
        {view?.currencyComparison?.length > 0 && (
          <div className="card p-4 sm:p-5">
            <h2 className="text-sm font-display font-bold text-[var(--text)] mb-4">Gastos ARS vs USD</h2>
            <CurrencyComparisonChart data={view.currencyComparison} />
          </div>
        )}
      </div>

      {balanceAccounts.length > 0 && (
        <div className="card p-4 sm:p-5">
          <h2 className="text-sm font-display font-bold text-[var(--text)] mb-4">Detalle de Cuentas</h2>
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,30%)_minmax(0,30%)] gap-2 border-y border-[var(--border)] bg-surface3 px-2 py-2 text-xs text-[var(--muted)]">
            <span>Cuenta</span><span className="text-right">Saldo ARS</span><span className="text-right">Saldo USD</span>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {balanceAccounts.map(a => (
              <button key={a.id} onClick={() => addAccountFilter(a.id)}
                className="grid w-full grid-cols-[minmax(0,1fr)_minmax(0,30%)_minmax(0,30%)] items-center gap-2 px-2 py-2.5 text-left hover:bg-surface3/40">
                <span className="min-w-0 flex flex-wrap items-center gap-2 text-sm">
                  <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: a.color }} />
                  {a.name}
                  {a.owner === 'shared' && <span className="text-xs text-[var(--muted)]">Compartida</span>}
                  {stype === 'both' && a.owner !== 'shared' && (
                    <span className={`text-xs px-1.5 py-0.5 rounded-full ${a.owner === 'partner' ? 'bg-blue-500/20 text-accent-light' : 'bg-emerald-500/20 text-emerald-400'}`}>
                      {a.owner === 'partner' ? 'Partner' : 'Yo'}
                    </span>
                  )}
                </span>
                <span className="text-right text-xs tabular-nums [overflow-wrap:anywhere] sm:text-sm">
                  {formatCurrency(a.balance)}
                  {a.variationPct != null && (
                    <small className={`block ${a.variationPct >= 0 ? 'text-income' : 'text-expense'}`}>
                      {a.variationPct >= 0 ? '+' : '−'}{Math.abs(a.variationPct)}%
                    </small>
                  )}
                </span>
                <span className="text-right text-xs tabular-nums [overflow-wrap:anywhere] sm:text-sm">{formatCurrency(a.balanceUSD, 'USD')}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {view?.recentActivity?.length > 0 && (
        <div className="card p-4 sm:p-5">
          <h2 className="text-sm font-display font-bold text-[var(--text)] mb-4">Últimos Movimientos</h2>
          <div className="divide-y divide-[var(--border)]">
            {view.recentActivity.map(item => (
              <div key={item.id} className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 py-2.5 text-sm">
                <span className="min-w-0 flex flex-wrap items-center gap-2">
                  <span>{item.kind === 'transfer' ? '↔' : item.type === 'INCOME' ? '↑' : '↓'}</span>
                  <span className="text-[var(--muted)]">{new Date(item.date).toLocaleDateString('es-AR')}</span>
                  <span>{item.kind === 'transfer' ? `${item.fromName} → ${item.toName}` : (item.categoryName || item.comment || 'Sin categoría')}</span>
                </span>
                <span className="font-mono">{item.currency === 'USD' ? 'U$D' : '$'} {item.amount.toLocaleString('es-AR', { minimumFractionDigits: 2 })}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
