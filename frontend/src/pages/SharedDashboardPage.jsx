import LoadingStatus from '../components/ui/LoadingStatus';
import { currentMonth } from '../components/ui/DashboardFilters';
import Icon from '../components/ui/Icon';
import useRequestScope from '../hooks/useRequestScope';
import { isCanceled } from '../utils/requestScope';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import api from '../services/api';
import { formatCurrency, formatDate } from '../utils/format';
import './joint.css';
import TransactionModal from '../components/ui/TransactionModal';
import SharedFinanceExportPanel from '../components/ui/SharedFinanceExportPanel';
import { generatePDF } from '../utils/pdfExport';
import { generateExcel } from '../utils/excelExport';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';

const INFINITE_LIMIT = 20;
const sharedUrl = (partnerId, filters) => {
  const params = new URLSearchParams(Object.entries(filters).filter(([,v]) => v));
  params.set('export', 'true');
  if (!filters.month && !filters.year && !filters.dateFrom && !filters.dateTo) params.set('range', 'all');
  return '/dashboard/shared/' + partnerId + '?' + params;
};
const fmtMonth = m => { if(!m)return''; const [y,mo]=m.split('-'); return new Date(parseInt(y),parseInt(mo)-1,1).toLocaleDateString('es-AR',{month:'short',year:'2-digit'}); };
const ttStyle  = { backgroundColor:'var(--surface2)', border:'1px solid var(--border)', borderRadius:'12px', color:'var(--text)', fontSize:'12px' };
const PT       = { EFECTIVO:' Ef.', DEBITO:' Déb.', CREDITO:' Cré.', TRANSFERENCIA:' Tr.' };
function Balances({ accounts }) {
  const total = key => accounts.reduce((sum, a) => sum + Math.round(Number(a[key] || 0) * 100), 0) / 100;
  return <span className="joint-money">
    <strong>{formatCurrency(total('currentBalance'))}</strong>
    <span>{formatCurrency(total('currentBalanceUSD'), 'USD')}</span>
  </span>;
}

function HouseholdAccounts({ groups }) {
  return <section className="joint-accounts card">
    <div className="joint-line">
      <div><h2>Saldos actuales</h2><p>Incluyen todas las cuentas, sin filtros de período.</p></div>
      <Balances accounts={groups.flatMap(group => group.accounts)} />
    </div>
    {groups.map(({ name, accounts }, i) => (
      <details key={i}>
        <summary>
          <Icon name="right" size={18} />
          <span>{name} <small>({accounts.length})</small></span>
          <Balances accounts={accounts} />
        </summary>
        {accounts.length ? accounts.map(a => <div key={a.id} className="joint-line joint-account">
          <span style={{borderColor: a.color}}>{a.name}
            {a.accountType === 'CREDIT' && ' (crédito)'}
            {a.accountType === 'INVESTMENT' && ' (inversión)'}
          </span>
          <Balances accounts={[a]} />
        </div>) : <p className="pb-4">Sin cuentas</p>}
      </details>
    ))}
  </section>;
}

export default function SharedDashboardPage() {
  const { partnerId } = useParams();

  const [data, setData]             = useState(null);
  const [partnerAccounts, setPartnerAccounts] = useState([]);
  const [chartCurrency, setChartCurrency] = useState('ARS');
  const suffix = chartCurrency === 'USD' ? 'USD' : '';
  const [page, setPage] = useState(1);
  const [loading, setLoading]       = useState(true);
  const requestScope = useRequestScope();
  const requestRef = useRef(null);
  const loaderRef = useRef(null);
  const [error, setError]           = useState('');
  const [txModal, setTxModal]       = useState({ open:false, tx:null });
  const [exportPanel, setExportPanel] = useState(false);
  const [viewMode, setView]         = useState('combined');
  const [filterMode, setFilterMode] = useState('month');
  const [filters, setFilters]       = useState({ month: currentMonth() });
  const [showMore, setShowMore]     = useState(false);
  const [generating, setGenerating] = useState(false);
  const [categories, setCats]       = useState([]);
  const [myAccounts, setMyAccounts] = useState([]);
  const fetchAll = useCallback(async (f) => {
    const request = requestScope.start();
    requestRef.current = request;
    setLoading(true);
    setGenerating(false);
    setError('');
    setPage(1);
    const config = { signal: request.signal };
    try {
      const [dash, accounts, theirs, cats, theirCats] = await Promise.all([
        api.get(sharedUrl(partnerId, f), config),
        api.get('/accounts', config),
        api.get('/partnerships/partner/' + partnerId + '/accounts', config),
        api.get('/categories', config),
        api.get('/partnerships/partner/' + partnerId + '/categories', config),
      ]);
      request.check();
      setData(dash.data);
      setMyAccounts(accounts.data);
      setPartnerAccounts(theirs.data);
      setCats([...cats.data.map(c => ({ ...c, name: c.name + ' – yo' })),
        ...theirCats.data.map(c => ({ ...c, name: c.name + ' – ' + dash.data.partner.name }))]);
    } catch (err) {
      if (request.current() && !isCanceled(err)) {
        setData(null);
        setError(err.response?.data?.error || 'No se pudo cargar el resumen conjunto.');
      }
    } finally { if (request.current()) setLoading(false); }
  }, [partnerId, requestScope]);

  useEffect(() => { fetchAll(filters); }, [filters, fetchAll]);

  async function deleteTransaction(tx) {
    if (!confirm('¿Eliminar este movimiento?')) return;
    try {
      await api.delete('/transactions/' + tx.id);
      await fetchAll(filters);
    } catch (err) { setError(err.response?.data?.error || 'No se pudo eliminar el movimiento.'); }
  }

  async function download(kind) {
    const request = requestRef.current;
    if (!request?.current() || generating || loading) return;
    setGenerating(kind);
    try {
      const result = await api.get(sharedUrl(partnerId, filters), { signal: request.signal });
      request.check();
      const generate = kind === 'pdf' ? generatePDF : generateExcel;
      generate({ ...result.data, filters });
    } catch (err) {
      if (request.current() && !isCanceled(err)) setError(err.response?.data?.error || 'No se pudo exportar.');
    } finally { if (request.current()) setGenerating(false); }
  }

  const applyFilters = setFilters;
  const clearAll = () => {
    setFilterMode('month');
    setFilters({ month: currentMonth() });
  };
  const handleModeChange = mode => {
    setFilterMode(mode);
    setFilters(mode === 'month' ? { month: currentMonth() }
      : mode === 'year' ? { year: currentMonth().slice(0, 4) } : {});
  };

  const transactions = data?.transactions || [];
  const selected = transactions.filter(tx => viewMode === 'combined' || tx._owner === (viewMode === 'mine' ? 'me' : 'partner'));
  const displayed = selected.slice(0, page * INFINITE_LIMIT);
  const hasMore = displayed.length < selected.length;
  useEffect(() => {
    if (loading || !hasMore || !loaderRef.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { observer.disconnect(); setPage(n => n + 1); }
    });
    observer.observe(loaderRef.current);
    return () => observer.disconnect();
  }, [hasMore, loading, page, viewMode]);

  // ── Loading ────────────────────────────────────────────────────────────────
  if (loading) return <LoadingStatus>Cargando resumen compartido…</LoadingStatus>;

  // ── Error ──────────────────────────────────────────────────────────────────
  if (error && !data) return (
    <div className="p-4 sm:p-8">
      <div className="card p-8 text-center max-w-sm mx-auto">
        <div className="text-4xl mb-3"><Icon name="lock" /></div>
        <div className="text-[var(--text)] font-display font-bold mb-1">No se pudo abrir el resumen</div>
        <div className="text-[var(--muted)] text-sm mb-5">{error}</div>
        <button type="button" className="btn-secondary text-sm" onClick={clearAll}>Volver al mes actual</button> <Link to="/partnerships" className="btn-primary text-sm">Ver vínculos</Link>
      </div>
    </div>
  );

  if (!data) return null;

  // ── Safe destructure with defaults ────────────────────────────────────────
  const me               = data.me            || {};
  const partner          = data.partner        || {};
  const myData           = data.my             || { kpis:{ totalIncome:0, totalExpense:0, balance:0, savingsRate:0 } };
  const partnerData      = data.partnerData    || { kpis:{ totalIncome:0, totalExpense:0, balance:0, savingsRate:0 } };
  const combined         = data.combined       || { totalIncome:0, totalExpense:0, balance:0 };
  const combinedMonthly  = data.combinedMonthly|| [];
  const sharedAccts = data.sharedAccounts || [];

  return (
    <div className="joint min-w-0 max-w-full [overflow-wrap:anywhere] p-4 sm:p-6 lg:p-8 space-y-6">
      {error && <div role="alert" className="text-red-500">{error}</div>}

      {/* Header */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <Link to="/" className="text-sm text-[var(--muted)]">Dashboard</Link>
          <span className="text-sm text-[var(--primary)]"> / Conjunto</span>
          <h1 className="text-2xl sm:text-3xl font-display font-bold">{me.name} y {partner.name}</h1>
        </div>
        <div className="joint-actions flex gap-2 flex-wrap">
          <button onClick={() => download('pdf')} disabled={!!generating || loading} className="btn-secondary text-xs py-2 px-3">
            {generating==='pdf'?'...':' PDF'}
          </button>
          <button onClick={() => download('excel')} disabled={!!generating || loading} className="btn-secondary text-xs py-2 px-3">
            {generating==='excel'?'...':'CSV'}
          </button>
          <button onClick={()=>setExportPanel(true)} aria-label="Exportar datos" title="Exportar datos" className="joint-export btn-secondary text-xs py-2 px-3"><Icon name="download" size={16} /><span>Exportar datos</span></button>
          <button onClick={()=>setTxModal({open:true,tx:null})} className="btn-primary text-xs py-2 px-3">+ Movimiento</button>
        </div>
      </div>

      {/* Period filters */}
      <div className="joint-period space-y-2">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex gap-1 bg-surface3 p-1 rounded-xl border border-[var(--border)]">
            {[['month','Mes'],['year','Año'],['range','Rango']].map(([v,l])=>(
              <button key={v} aria-pressed={filterMode===v} onClick={()=>handleModeChange(v)}
                className={`px-3 py-1.5 rounded-lg text-xs font-display font-semibold transition-colors ${filterMode===v?'bg-accent text-[var(--on-primary)]':'text-[var(--muted)] hover:text-[var(--text)]'}`}>{l}</button>
            ))}
          </div>

          {filterMode==='month' && (
            <input type="month" aria-label="Mes" className="input text-xs py-2 w-auto" value={filters.month || ''}
              onChange={e => e.target.value && applyFilters({ month: e.target.value })} />
          )}
          {filterMode==='year' && (
            <select aria-label="Año" className="input text-xs py-2 w-24" value={filters.year}
              onChange={e => applyFilters({ year: e.target.value })}>
              {Array.from({ length: 121 }, (_, i) => Number(currentMonth().slice(0, 4)) + 20 - i).map(y => <option key={y}>{y}</option>)}
            </select>
          )}
          {filterMode==='range' && (
            <div className="flex flex-wrap items-center gap-2">
              <input aria-label="Desde" type="date" className="input text-xs py-2 w-36" value={filters.dateFrom||''}
                onChange={e=>applyFilters({...filters, dateFrom:e.target.value, month:undefined, year:undefined})} />
              <span className="text-[var(--subtle)] text-xs">—</span>
              <input aria-label="Hasta" type="date" className="input text-xs py-2 w-36" value={filters.dateTo||''}
                onChange={e=>applyFilters({...filters, dateTo:e.target.value, month:undefined, year:undefined})} />
            </div>
          )}

          <button aria-expanded={showMore} onClick={()=>setShowMore(o=>!o)}
            className={`btn-secondary text-xs py-2 px-3 ${showMore?'border-accent/40 text-accent-light':''}`}>
             Más filtros
          </button>
          <button hidden={filterMode === 'month' && filters.month === currentMonth() && !filters.type && !filters.accountId && !filters.categoryId && !filters.sharedAccountId} onClick={clearAll} className="text-xs text-[var(--subtle)] hover:text-[var(--text2)] transition-colors">Limpiar</button>
        </div>

        {showMore && (
          <div className="card p-3 border-accent/20 grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="joint-filter-0" className="label">Tipo</label>
              <select id="joint-filter-0" className="input text-xs" value={filters.type||''} onChange={e=>applyFilters({...filters,type:e.target.value||undefined})}>
                <option value="">Todos</option><option value="INCOME">Ingresos</option><option value="EXPENSE">Gastos</option>
              </select>
            </div>
            <div>
              <label htmlFor="joint-filter-1" className="label">Categoría</label>
              <select id="joint-filter-1" className="input text-xs" value={filters.categoryId||''} onChange={e=>applyFilters({...filters,categoryId:e.target.value||undefined})}>
                <option value="">Todas</option>
                {categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="joint-filter-2" className="label">Cuenta</label>
              <select id="joint-filter-2" className="input text-xs"
                value={filters.accountId?`personal::${filters.accountId}`:filters.sharedAccountId?`shared::${filters.sharedAccountId}`:''}
                onChange={e=>{
                  const v=e.target.value;
                  if(!v){applyFilters({...filters,accountId:undefined,sharedAccountId:undefined});return;}
                  const [t,id]=v.split('::');
                  t==='personal'
                    ?applyFilters({...filters,accountId:id,sharedAccountId:undefined})
                    :applyFilters({...filters,sharedAccountId:id,accountId:undefined});
                }}>
                <option value="">Todas</option>
                {myAccounts.length>0&&<optgroup label="Mis cuentas">{myAccounts.map(a=><option key={a.id} value={`personal::${a.id}`}>{a.name}</option>)}</optgroup>}
                {partnerAccounts.length>0&&<optgroup label={partner.name}>{partnerAccounts.map(a=><option key={a.id} value={`personal::${a.id}`}>{a.name}</option>)}</optgroup>}
                {sharedAccts.length>0&&<optgroup label="Compartidas">{sharedAccts.map(a=><option key={a.id} value={`shared::${a.id}`}>{a.name}</option>)}</optgroup>}
              </select>
            </div>
          </div>
        )}
      </div>

      <section className="joint-overview card">
        <div className="joint-hero">
          <h2>Balance del período</h2>
          <strong>{formatCurrency(combined.balance)}</strong>
          <span>{formatCurrency(combined.balanceUSD, 'USD')}</span>
        </div>
        <div className="joint-flows">
          {[['Ingresos', 'totalIncome', 'down'], ['Gastos', 'totalExpense', 'up']].map(([label, key, icon]) =>
            <div key={key}>
              <h3><Icon name={icon} size={18} />{label}</h3>
              <strong>{formatCurrency(combined[key])}</strong>
              <span>{formatCurrency(combined[key + 'USD'], 'USD')}</span>
            </div>)}
        </div>
      </section>

      <section className="joint-comparison card">
        <div className="joint-line">
          <h2>Por persona</h2>
          <div className="period-tabs" role="group" aria-label="Moneda de la comparación y los gráficos">
            {['ARS', 'USD'].map(code => <button key={code} aria-pressed={chartCurrency === code}
              onClick={() => setChartCurrency(code)}>{code}</button>)}
          </div>
        </div>
        <table>
          <thead><tr><th scope="col">Concepto</th><th scope="col">{me.name} (yo)</th><th scope="col">{partner.name}</th></tr></thead>
          <tbody>
            {[['Ingresos','totalIncome'],['Gastos','totalExpense'],['Balance','balance'],['Tasa de ahorro','savingsRate']].map(([label, key]) =>
              <tr key={key}>
                <th scope="row">{label}</th>
                {[myData.kpis, partnerData.kpis].map((kpis, i) => {
                  const amount = kpis[key + suffix] ?? 0;
                  return <td key={i} data-negative={amount < 0}>
                    {key === 'savingsRate' ? (kpis['totalIncome' + suffix] > 0 ? amount.toLocaleString('es-AR') + ' %' : '—')
                      : formatCurrency(amount, chartCurrency)}
                  </td>;
                })}
              </tr>)}
          </tbody>
        </table>
      </section>
      <div className="joint-charts">
      {/* Comparación Mensual */}
      {combinedMonthly.length > 0 && (
        <div className="card p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-sm font-display font-bold text-[var(--text)]">Comparación mensual</h2>
            <span className="text-sm">{chartCurrency}</span>
          </div>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={combinedMonthly} margin={{top:5,right:10,left:0,bottom:5}}>
              <CartesianGrid stroke="var(--chart-rule)" vertical={false} />
              <XAxis dataKey="month" tickFormatter={fmtMonth} tick={{fill:'var(--muted)',fontSize:11}} />
              <YAxis tickFormatter={v=>v.toLocaleString('es-AR', {notation: 'compact'})} tick={{fill:'var(--muted)',fontSize:11}} width={40} />
              <Tooltip contentStyle={ttStyle} formatter={v=>formatCurrency(v, chartCurrency)} />
              <Legend formatter={v=><span style={{color:'var(--muted)',fontSize:'11px'}}>{v}</span>} />
              <Bar isAnimationActive={false} dataKey={'myExpense' + suffix}      name={`${me.name} – gastos`}      fill="var(--chart-red)" radius={[2,2,0,0]} maxBarSize={24} />
              <Bar isAnimationActive={false} dataKey={'partnerExpense' + suffix} name={`${partner.name} – gastos`} fill="var(--chart-partner)" radius={[2,2,0,0]} maxBarSize={24} />
              <Bar isAnimationActive={false} dataKey={'myIncome' + suffix}       name={`${me.name} – ingresos`}      fill="var(--chart-green)" radius={[2,2,0,0]} maxBarSize={24} />
              <Bar isAnimationActive={false} dataKey={'partnerIncome' + suffix}  name={`${partner.name} – ingresos`} fill="var(--chart-secondary)" radius={[2,2,0,0]} maxBarSize={24} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Gastos por Categoría — comparación entre ambos */}
      {(() => {
        const myCats     = myData.charts?.['categoryExpense' + suffix]     || [];
        const partnerCats = partnerData.charts?.['categoryExpense' + suffix] || [];
        if (myCats.length === 0 && partnerCats.length === 0) return null;
        const myMap   = new Map(myCats.map(c=>[c.name, c.value]));
        const partMap = new Map(partnerCats.map(c=>[c.name, c.value]));
        const allNames = [...new Set([...myCats.map(c=>c.name), ...partnerCats.map(c=>c.name)])];
        const chartData = allNames
          .map(name => ({ name, mine: myMap.get(name)||0, theirs: partMap.get(name)||0 }))
          .sort((a,b) => (b.mine + b.theirs) - (a.mine + a.theirs))
          .slice(0, 10);
        return (
          <div className="card p-4 sm:p-5">
            <h2 className="text-sm font-display font-bold text-[var(--text)] mb-4">Gastos por categoría en {chartCurrency}</h2>
            <ResponsiveContainer width="100%" height={Math.max(220, chartData.length * 44)}>
              <BarChart data={chartData} layout="vertical" margin={{top:5,right:10,left:0,bottom:5}}>
                <CartesianGrid stroke="var(--chart-rule)" horizontal={false} />
                <XAxis type="number" tickFormatter={v=>v.toLocaleString('es-AR', {notation: 'compact'})} tick={{fill:'var(--muted)',fontSize:11}} />
                <YAxis type="category" dataKey="name" tick={{fill:'var(--muted)',fontSize:11}} width={75} />
                <Tooltip contentStyle={ttStyle} formatter={v=>formatCurrency(v, chartCurrency)} />
                <Legend formatter={v=><span style={{color:'var(--muted)',fontSize:'11px'}}>{v}</span>} />
                <Bar isAnimationActive={false} dataKey="mine" name="Yo"      fill="var(--chart-green)" radius={[0,2,2,0]} maxBarSize={24} />
                <Bar isAnimationActive={false} dataKey="theirs" name={partner.name} fill="var(--chart-partner)" radius={[0,2,2,0]} maxBarSize={24} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        );
      })()}

      </div>
      <HouseholdAccounts groups={[
        { name: 'Mis cuentas', accounts: myAccounts },
        { name: partner.name, accounts: partnerAccounts },
        { name: 'Compartidas', accounts: sharedAccts },
      ]} />

      {/* Transactions */}
      <div>
        <div className="flex items-center justify-between mb-3 gap-3 flex-wrap">
          <h2 className="text-sm font-display font-bold text-[var(--text)]">Transacciones</h2>
          <div className="flex gap-1 bg-surface3 p-1 rounded-xl border border-[var(--border)]">
            {[['combined','Ambos'],['mine','Yo'],['partner',partner.name?.split(' ')[0]||'Partner']].map(([v,l])=>(
              <button key={v} onClick={()=>{ setView(v); setPage(1); }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-display font-semibold transition-colors ${viewMode===v?'bg-accent text-[var(--on-primary)]':'text-[var(--muted)] hover:text-[var(--text)]'}`}>{l}</button>
            ))}
          </div>
        </div>

        <div className="card overflow-hidden">
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-[var(--border)]">
                {['Fecha','Usuario','Tipo','Categoría','Cuenta','Pago','Comentario','Monto',''].map((h,i)=>(
                  <th key={i} className={`px-3 py-3 text-xs font-display font-semibold text-[var(--subtle)] ${i===7?'text-right':i===8?'text-center':'text-left'}`}>{h}</th>
                ))}
              </tr></thead>
              <tbody className="divide-y divide-[var(--border)]">
                {displayed.length===0 && <tr><td colSpan={9} className="text-center py-10 text-[var(--subtle)] text-sm">Sin transacciones</td></tr>}
                {displayed.map(tx=>{
                  const isMe=tx._owner==='me';
                  return (
                    <tr key={tx.id+tx._owner} className="hover:bg-surface3/50 transition-colors group">
                      <td className="px-3 py-3 font-mono text-[var(--muted)] text-xs whitespace-nowrap">{formatDate(tx.date)}</td>
                      <td className="px-3 py-3">
                        <span className={`text-xs font-display font-semibold px-2 py-0.5 rounded-full ${isMe?'bg-emerald-500/20 text-emerald-400':'bg-blue-500/20 text-accent-light'}`}>
                          {isMe?me.name:partner.name}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        {tx.isReimbursement
                          ? <span className="inline-flex items-center gap-1 text-xs font-display font-semibold px-2 py-0.5 rounded-full bg-blue-500/20 border border-blue-500/30 text-blue-300">↩ Reembolso</span>
                          : <span className={tx.type==='INCOME'?'badge-income':'badge-expense'}>{tx.type==='INCOME'?'↑ Ingreso':'↓ Gasto'}</span>
                        }
                      </td>
                      <td className="px-3 py-3">
                        <span className="flex items-center gap-1">
                          {tx.category?.color&&<span className="w-2 h-2 rounded-full flex-shrink-0" style={{backgroundColor:tx.category.color}}/>}
                          <span className="text-[var(--text2)] text-xs truncate max-w-20">{tx.category?.name||'—'}</span>
                        </span>
                      </td>
                      <td className="px-3 py-3 text-xs">
                        {tx.sharedAccount?<span className="text-violet-400 truncate max-w-20 block">{tx.sharedAccount.name} </span>
                        :tx.account?<span className="text-[var(--text2)] truncate max-w-20 block">{tx.account.name}</span>
                        :<span className="text-[var(--subtle)]">—</span>}
                      </td>
                      <td className="px-3 py-3 text-xs text-[var(--muted)] whitespace-nowrap">{tx.paymentType?PT[tx.paymentType]:'—'}</td>
                      <td className="px-3 py-3 text-[var(--muted)] text-xs truncate max-w-24">{tx.comment||'—'}</td>
                      <td className={`px-3 py-3 text-right font-mono font-semibold text-sm whitespace-nowrap ${tx.type==='INCOME'?'text-income':'text-expense'}`}>
                        {tx.type==='INCOME'?'+':'-'}{formatCurrency(tx.amount)}
                      </td>
                      <td className="px-3 py-3 text-center">
                        {isMe?(
                          <div className="flex items-center justify-center gap-1 opacity-100 transition-opacity">
                            <button aria-label="Editar movimiento" onClick={()=>setTxModal({open:true,tx})} className="w-7 h-7 rounded-lg bg-surface3 hover:bg-accent/20 text-[var(--muted)] hover:text-accent-light flex items-center justify-center text-xs"><Icon name="edit" size={17} /></button>
                            <button aria-label="Eliminar movimiento" onClick={()=>deleteTransaction(tx)} className="w-7 h-7 rounded-lg bg-surface3 hover:bg-rose-500/20 text-[var(--muted)] hover:text-rose-400 flex items-center justify-center text-xs"><Icon name="trash" size={17} /></button>
                          </div>
                        ):<span className="text-xs text-[var(--subtle)]">👁️</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="md:hidden divide-y divide-[var(--border)]">
            {displayed.length===0&&<div className="text-center py-10 text-[var(--subtle)] text-sm">Sin transacciones</div>}
            {displayed.map(tx=>{
              const isMe=tx._owner==='me';
              return (
                <div key={tx.id+tx._owner} className="p-4">
                  <div className="flex flex-col sm:flex-row items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-xs font-display font-semibold px-2 py-0.5 rounded-full ${isMe?'bg-emerald-500/20 text-emerald-400':'bg-blue-500/20 text-accent-light'}`}>{isMe?me.name:partner.name}</span>
                      {tx.isReimbursement
                        ? <span className="inline-flex items-center gap-1 text-xs font-display font-semibold px-2 py-0.5 rounded-full bg-blue-500/20 border border-blue-500/30 text-blue-300">↩ Reimb.</span>
                        : <span className={tx.type==='INCOME'?'badge-income':'badge-expense'}>{tx.type==='INCOME'?'↑ Ing':'↓ Gst'}</span>
                      }
                    </div>
                    <span className={`font-mono font-bold text-sm min-w-0 max-w-full [overflow-wrap:anywhere] ${tx.type==='INCOME'?'text-income':'text-expense'}`}>{tx.type==='INCOME'?'+':'-'}{formatCurrency(tx.amount)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs text-[var(--subtle)] space-y-0.5">
                      <div className="font-mono">{formatDate(tx.date)}</div>
                      {tx.category&&<div className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full" style={{backgroundColor:tx.category.color}}/>{tx.category.name}</div>}
                      {(tx.account||tx.sharedAccount)&&<div>{(tx.account||tx.sharedAccount)?.name}{tx.sharedAccount&&' '}</div>}
                    </div>
                    {isMe&&(
                      <div className="flex gap-2 flex-shrink-0">
                        <button aria-label="Editar movimiento" onClick={()=>setTxModal({open:true,tx})} className="w-8 h-8 rounded-lg bg-surface3 hover:bg-accent/20 text-[var(--muted)] hover:text-accent-light flex items-center justify-center text-xs"><Icon name="edit" size={17} /></button>
                        <button aria-label="Eliminar movimiento" onClick={()=>deleteTransaction(tx)} className="w-8 h-8 rounded-lg bg-surface3 hover:bg-rose-500/20 text-[var(--muted)] hover:text-rose-400 flex items-center justify-center text-xs"><Icon name="trash" size={17} /></button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

        </div>
        {/* Sentinel scroll infinito — fuera del card para que el IntersectionObserver detecte el viewport */}
        <div ref={loaderRef} className="py-4 text-center text-xs text-[var(--subtle)]">
          {hasMore && <LoadingStatus variant="compact">Cargando más…</LoadingStatus>}
          {!hasMore && selected.length > 0 && 'No hay más transacciones'}
        </div>
      </div>

      <TransactionModal open={txModal.open} transaction={txModal.tx}
        onClose={()=>setTxModal({open:false,tx:null})}
        onSaved={()=>fetchAll(filters)} />
      <SharedFinanceExportPanel
        open={exportPanel}
        onClose={()=>setExportPanel(false)}
        me={me}
        partner={partner}
        filters={filters}
        partnerId={partnerId}
        reportUrl={sharedUrl(partnerId, filters)}
      />
    </div>
  );
}
