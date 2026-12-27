import LoadingIndicator from '../components/ui/LoadingIndicator';
import Indicators from '../components/ui/Indicators';
import {reportSnapshot} from '../utils/reportSnapshot';
import DashboardPosition from '../components/charts/DashboardPosition';
import useLiquidity from '../hooks/useLiquidity';
import LiquidityPanel from '../components/charts/LiquidityPanel';
import Icon from '../components/ui/Icon';
import useRequestScope from '../hooks/useRequestScope';
import { isCanceled } from '../utils/requestScope';
import { getCompleteResponse } from '../utils/pagination';
import { useState, useEffect, useCallback, useRef } from 'react';
import api from '../services/api';
import { formatCurrency } from '../utils/format';
import { sumAccountBalances } from '../utils/accountTotals';
import { generatePDF } from '../utils/pdfExport';
import { generateExcel } from '../utils/excelExport';
import KpiCard from '../components/ui/KpiCard';
import DashboardFilters from '../components/ui/DashboardFilters';
import TransactionLedger from '../components/ui/TransactionLedger';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import TransactionModal from '../components/ui/TransactionModal';
import FinanceExportPanel from '../components/ui/FinanceExportPanel';
import { OverviewCharts, OverviewSpending } from '../components/charts/OverviewCharts';
import { CategoryChartSelector } from '../components/charts/Charts';
import './overview-dashboard.css';

const defaultFilters = () => {
  const now = new Date();
  const m = String(now.getMonth()+1).padStart(2,'0');
  return { month: `${now.getFullYear()}-${m}` };
};

const INFINITE_LIMIT = 20;

export default function DashboardPage() {
  const [dashData, setDashData]     = useState(null);
  const liquidity = useLiquidity(dashData);
  const serverAccountTotals = liquidity.data?.accountTotals;
  const [fallbackAccountTotals, setFallbackAccountTotals] = useState(null);
  const needsAccountTotals = !serverAccountTotals && (Boolean(liquidity.data) || liquidity.error);
  const accountTotals = serverAccountTotals ?? fallbackAccountTotals;
  const [transactions, setTxs]      = useState([]);
  const [page, setPage]             = useState(1);
  const [hasMore, setHasMore]       = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [filters, setFilters]       = useState(defaultFilters());
  const [sortBy, setSortBy]         = useState('date');
  const [sortOrder, setSortOrder]   = useState('desc');
  const [loading, setLoading]       = useState(true);
  const [txModal, setTxModal]       = useState({ open:false, tx:null });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [exportPanel, setExportPanel] = useState(false);
  const [generating, setGenerating] = useState(false);
  const requestScope = useRequestScope();
  const requestRef = useRef(null);
  const [error, setError] = useState('');
  const loaderRef = useRef(null);

  useEffect(() => {
    if (!needsAccountTotals) return;
    const controller = new AbortController();
    const config = { signal: controller.signal };
    Promise.all([api.get('/accounts', config), api.get('/shared-accounts', config)])
      .then(([{ data: own }, { data: shared }]) => {
        if (controller.signal.aborted) return;
        setFallbackAccountTotals(sumAccountBalances([...own, ...shared]));
      }).catch(() => {
        if (!controller.signal.aborted) setFallbackAccountTotals(null);
      });
    return () => controller.abort();
  }, [dashData, needsAccountTotals]);

  const buildParams = useCallback(() => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([k,v]) => { if(v) params.set(k,v); });
    if(!filters.month&&!filters.year&&!filters.dateFrom&&!filters.dateTo)params.set('month',defaultFilters().month);
    return params;
  }, [filters]);

  const fetchDashboard = useCallback(async(request = requestRef.current) => {
    try {
      const { data } = await api.get(`/dashboard?${buildParams()}`, { signal: request?.signal });
      request?.check();
      setDashData(data);
    } catch(err){ if ((!request || request.current()) && !isCanceled(err)) setError(err.response?.data?.error || err.message || 'Error al cargar'); }
  }, [buildParams]);

  const fetchTxPage = useCallback(async(pg, reset = false, request = requestRef.current) => {
    try {
      const params = buildParams();
      params.set('page', pg);
      params.set('limit', INFINITE_LIMIT);
      params.set('sortBy', sortBy);
      params.set('sortOrder', sortOrder);
      const { data } = await api.get(`/transactions?${params}`, { signal: request?.signal });
      request?.check();
      const incoming = data.data || [];
      setTxs(prev => reset ? incoming : [...prev, ...incoming]);
      setHasMore(pg < data.pagination.pages);
      setPage(pg);
    } catch(err){ if ((!request || request.current()) && !isCanceled(err)) setError(err.response?.data?.error || err.message || 'Error al cargar'); }
  }, [buildParams, sortBy, sortOrder]);

  // Reset al cambiar filtros o sort
  useEffect(() => {
    const request = requestScope.start();
    requestRef.current = request;
    setError('');
    setGenerating(false);
    setLoading(true);
    setLoadingMore(false);
    setPage(1); setDashData(null); setTxs([]);
    setHasMore(false);
    Promise.all([fetchDashboard(request), fetchTxPage(1, true, request)]).finally(() => { if (request.current()) setLoading(false); });
    return () => requestScope.cancel();
  }, [filters, sortBy, sortOrder]);

  // IntersectionObserver para scroll infinito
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

  const handleGeneratePDF = async() => {
    const request = requestRef.current;
    if (!request?.current() || loading) return;
    setGenerating('pdf');
    try {
      const snapshot=await reportSnapshot(filters,dashData.kpis,request.signal);
              request.check();
              generatePDF(snapshot);
    } catch(err){ if (!isCanceled(err)) setError(err.response?.data?.error || err.message || 'Error al cargar'); }
    finally { if (request.current()) setGenerating(false); }
  };

  const handleGenerateExcel = async(legacy=false) => {
    const request = requestRef.current;
    if (!request?.current() || loading) return;
    setGenerating('excel');
    try {
      const snapshot=await reportSnapshot(filters,dashData.kpis,request.signal);
              request.check();
              generateExcel({...snapshot,legacy});
    } catch(err){ if (!isCanceled(err)) setError(err.response?.data?.error || err.message || 'Error al cargar'); }
    finally { if (request.current()) setGenerating(false); }
  };

  if (loading && !dashData) return <LoadingIndicator variant="page" label="Cargando resumen…" />;
  const kpis = dashData?.kpis;
  const charts = dashData?.charts;

  return (
    <div className="overview-page overview-dashboard p-4 sm:p-6 lg:p-8 space-y-6">
      {error && <div role="alert" className="text-red-500">{error}</div>}
      <div className="dashboard-heading">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-[var(--text)]">Resumen</h1>
          <p className="text-[var(--muted)] text-sm mt-0.5">Tus cuentas, ingresos y gastos en un solo lugar.</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button onClick={handleGeneratePDF} disabled={!!generating || loading} className="btn-secondary text-sm py-2 px-3">
            <Icon name="download" size={16} />{generating==='pdf'?'Generando...':'PDF'}
          </button>
          <button onClick={()=>handleGenerateExcel()} disabled={!!generating || loading} className="btn-secondary text-sm py-2 px-3">
            <Icon name="download" size={16} />{generating==='excel'?'Generando...':'CSV'}
          </button>
          <button disabled={loading||!!generating} className="btn-secondary text-sm" onClick={()=>handleGenerateExcel(true)}>CSV histórico</button>
          <button onClick={()=>setExportPanel(true)} className="btn-secondary text-sm py-2 px-3 border-accent/40 text-accent-light hover:bg-accent/10"><Icon name="download" size={16} />Exportar datos</button>
          <button onClick={()=>setTxModal({open:true,tx:null})} className="btn-primary text-sm py-2 px-4"><Icon name="plus" size={16} />Nuevo movimiento</button>
        </div>
      </div>

      <DashboardFilters filters={filters} onChange={setFilters} showAccountFilter={true} />
      {loading && <LoadingIndicator variant="inline" label="Actualizando resumen…" />}

      <div className="dashboard-brief">
        <div className="overview-position">
          <DashboardPosition liquidity={liquidity} refreshKey={dashData} />
          {kpis && (
            <section className="dashboard-stats" aria-label="Indicadores financieros">
              <h2>Indicadores del período</h2>
              <div className="dashboard-balance"><KpiCard label={accountTotals ? "Saldo de cuentas propias y compartidas" : "Flujo neto del período"} sub={formatCurrency(accountTotals?.usd ?? kpis.balanceUSD, 'USD')} value={formatCurrency(accountTotals?.ars ?? kpis.balance)} color="accent" icon="" /></div>
              <KpiCard label="Ingresos ARS" sub={formatCurrency(kpis.totalIncomeUSD, 'USD')} value={formatCurrency(kpis.totalIncome)} color="income" icon="trend" trend={kpis.incomeVariation} />
              <KpiCard label="Gastos ARS" sub={formatCurrency(kpis.totalExpenseUSD, 'USD')} value={formatCurrency(kpis.totalExpense)} color="expense" icon="chart" trend={kpis.expenseVariation} />
              <KpiCard label="Ahorro neto ARS" sub={formatCurrency(kpis.netSavingsUSD, 'USD')} value={formatCurrency(kpis.netSavings)} color="neutral" icon="target" />
            </section>
          )}
        </div>
        {kpis && <OverviewSpending categories={charts?.categoryExpense} />}
      </div>

      {kpis && <Indicators filters={filters} report={dashData}/>}
      {kpis && <OverviewCharts filters={filters} charts={charts} kpis={kpis} />}

      <LiquidityPanel liquidity={liquidity} />

      {charts?.pieUSD?.length > 0 && (
        <CategoryChartSelector
          data={charts.categoryExpenseUSD}
          dataPie={charts.pieUSD}
          currency="USD"
        />
      )}

      <div>
        <TransactionLedger title="Transacciones" data={transactions}
          onSort={(f,o) => { setSortBy(f); setSortOrder(o); }}
          sortBy={sortBy} sortOrder={sortOrder}
          onEdit={tx => setTxModal({open:true,tx})}
          onDelete={setDeleteTarget}
        />
        {/* Sentinel scroll infinito */}
        <div ref={loaderRef} className="py-4 text-center text-xs text-[var(--subtle)]">
          {loadingMore && <LoadingIndicator variant="inline" label="Cargando más movimientos…" />}
          {!hasMore && transactions.length > 0 && 'No hay más transacciones'}
        </div>
      </div>

      {deleteTarget && <ConfirmDialog title="Eliminar movimiento" onClose={() => setDeleteTarget(null)} onConfirm={async () => {
        await api.delete(`/transactions/${deleteTarget.id}`);
        fetchDashboard();
        setTxs([]);
        fetchTxPage(1, true);
      }}>¿Querés eliminar este movimiento?</ConfirmDialog>}
      <TransactionModal ledgerLayout open={txModal.open} transaction={txModal.tx}
        onClose={()=>setTxModal({open:false,tx:null})} onSaved={()=>{ fetchDashboard(); setTxs([]); fetchTxPage(1, true); }} />
      <FinanceExportPanel
        open={exportPanel}
        onClose={()=>setExportPanel(false)}
        dashData={dashData}
        filters={filters}
      />
    </div>
  );
}
