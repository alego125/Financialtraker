import LoadingStatus from '../components/ui/LoadingStatus';
import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import DashboardPosition from '../components/charts/DashboardPosition';
import useLiquidity from '../hooks/useLiquidity';
import LiquidityPanel from '../components/charts/LiquidityPanel';
import Icon from '../components/ui/Icon';
import useRequestScope from '../hooks/useRequestScope';
import { isCanceled } from '../utils/requestScope';
import api from '../services/api';
import { generateExcel } from '../utils/excelExport';
import DashboardFilters, { currentMonth } from '../components/ui/DashboardFilters';
import TransactionTable from '../components/ui/TransactionTable';
import TransactionModal from '../components/ui/TransactionModal';
import FinanceExportPanel from '../components/ui/FinanceExportPanel';
import { OverviewCharts } from '../components/charts/OverviewCharts';
import PeriodSummary from '../components/charts/PeriodSummary';
import { CategoryChartSelector } from '../components/charts/Charts';
import Modal from '../components/ui/Modal';
import { formatCurrency } from '../utils/format';

const paramsFor = filters => new URLSearchParams(Object.entries(filters).filter(([,v]) => v));

export default function DashboardPage() {
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision(value => value + 1);
  const liquidity = useLiquidity(revision);
  const [currency, setCurrency] = useState('ARS');
  const [accounts, setAccounts] = useState(null);
  const [filters, setFilters] = useState(() => ({ month: currentMonth() }));
  const [sort, setSort] = useState({ sortBy: 'date', sortOrder: 'desc' });
  const [result, setResult] = useState(null);
  const [page, setPage] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [txModal, setTxModal] = useState({ open:false, tx:null });
  const [deleting, setDeleting] = useState(null);
  const [saving, setSaving] = useState(false);
  const [exportPanel, setExportPanel] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const scope = useRequestScope();
  const requestRef = useRef(null);
  const loaderRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    api.get('/accounts', { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setAccounts(data); })
      .catch(() => { if (!controller.signal.aborted) setAccounts(false); });
    return () => controller.abort();
  }, [revision]);

  const invalid = !filters.month && !filters.year && !filters.dateFrom && !filters.dateTo
    ? 'Elegí al menos una fecha para consultar el rango.'
    : filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo
      ? 'La fecha inicial debe ser anterior o igual a la final.'
      : filters.amountMin && filters.amountMax && Number(filters.amountMin) > Number(filters.amountMax)
        ? 'El mínimo no puede superar al máximo.' : '';

  useEffect(() => {
    const request = scope.start();
    requestRef.current = request;
    setError('');
    setGenerating(false);
    setLoadingMore(false);
    setPage(null);
    if (invalid) return;
    const config = { signal: request.signal };
    const params = paramsFor(filters);
    const timer = setTimeout(async () => {
      try {
        const [report, movements] = await Promise.all([
          api.get('/dashboard?' + params, config),
          api.get('/transactions?' + new URLSearchParams({ ...Object.fromEntries(params), ...sort, limit: 20, page: 1 }), config),
        ]);
        request.check();
        setResult({ filters, revision, report: report.data });
        setPage(movements.data);
      } catch (err) {
        if (request.current() && !isCanceled(err)) setError(err.response?.data?.error || 'No se pudo cargar el resumen.');
      }
    }, filters.comment || filters.amountMin || filters.amountMax ? 250 : 0);
    return () => { clearTimeout(timer); scope.cancel(); };
  }, [filters, revision, sort, invalid, scope]);

  const dashData = result?.filters === filters && result.revision === revision && !invalid ? result.report : null;
  const hasMore = page && page.pagination.page < page.pagination.pages;

  useEffect(() => {
    if (!loaderRef.current || !hasMore || loadingMore || error) return;
    const request = requestRef.current;
    const observer = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting || !request.current()) return;
      observer.disconnect();
      setLoadingMore(true);
      try {
        const params = new URLSearchParams({ ...Object.fromEntries(paramsFor(filters)), ...sort, page: page.pagination.page + 1, limit: 20 });
        const { data } = await api.get('/transactions?' + params, { signal: request.signal });
        request.check();
        setPage({ ...data, data: [...page.data, ...data.data] });
      } catch (err) {
        if (request.current() && !isCanceled(err)) setError('No se pudieron cargar más movimientos.');
      } finally { if (request.current()) setLoadingMore(false); }
    });
    observer.observe(loaderRef.current);
    return () => observer.disconnect();
  }, [filters, sort, page, hasMore, loadingMore, error]);

  const generate = async kind => {
    const request = requestRef.current;
    if (!request?.current() || !dashData || generating) return;
    setGenerating(kind);
    setActionError('');
    try {
      const params = new URLSearchParams({ ...Object.fromEntries(paramsFor(filters)), ...sort, export: 'true' });
      const exporter = kind === 'pdf' ? (await import('../utils/pdfExport')).generatePDF : generateExcel;
      request.check();
      const { data } = await api.get('/dashboard?' + params, { signal: request.signal });
      request.check();
      await exporter({ ...data, filters });
      setExportPanel(false);
    } catch (err) {
      if (request.current() && !isCanceled(err)) setActionError('No se pudo exportar el período. Volvé a intentarlo.');
    } finally { if (request.current()) setGenerating(false); }
  };

  const deleteMovement = async () => {
    setSaving(true);
    try {
      await api.delete('/transactions/' + deleting.id);
      setDeleting(null);
      refresh();
    } catch (err) { setActionError(err.response?.data?.error || 'No se pudo eliminar el movimiento.'); }
    finally { setSaving(false); }
  };

  const charts = dashData?.charts;
  const secondary = currency === 'ARS' ? 'USD' : '';
  const changeCurrency = code => {
    setCurrency(code);
    if (filters.currency) setFilters({ ...filters, currency: code });
  };
  return <div className="overview-page p-4 sm:p-6 lg:p-8">
    <header className="summary-head">
      <h1>Resumen</h1>
      <div className="summary-actions">
        <button disabled={!dashData} className="btn-secondary" onClick={() => { setActionError(''); setExportPanel('formats'); }}>
          <Icon name="download" size={17} />Exportar
        </button>
        <button onClick={() => setTxModal({ open:true, tx:null })} className="btn-primary"><Icon name="plus" size={18} />Nuevo movimiento</button>
      </div>
    </header>
    {accounts === false && <p role="alert">No se pudieron consultar tus cuentas. <button onClick={refresh} className="text-accent-light">Reintentar</button></p>}
    {accounts && !accounts.length && <div className="first-account">
      <div><h2>Agregá tu primera cuenta</h2><p>Registrá tu saldo inicial para empezar a seguir tus movimientos.</p></div>
      <Link to="/accounts" className="btn-primary">Ir a cuentas<Icon name="arrow" size={16} /></Link>
    </div>}
    <DashboardPosition liquidity={liquidity} currency={currency} onChange={changeCurrency} />
    <DashboardFilters filters={filters} onChange={next => {
      if (next.currency) setCurrency(next.currency);
      setFilters(next);
    }} accounts={accounts || []} />
    {(invalid || error) && <p className="text-expense" role="alert">{invalid || error} {!invalid && <button className="underline" onClick={refresh}>Reintentar</button>}</p>}
    {!dashData && !invalid && !error && <LoadingStatus variant="card">Cargando resumen…</LoadingStatus>}
    {dashData && <>
      <PeriodSummary kpis={dashData.kpis} currency={filters.currency} preferred={currency} />
      <OverviewCharts filters={filters} charts={charts} currency={filters.currency || currency} />
      {!filters.currency && charts?.['pie' + secondary]?.length > 0 &&
        <CategoryChartSelector data={charts['categoryExpense' + secondary]} dataPie={charts['pie' + secondary]} currency={secondary || 'ARS'} />}
    </>}
    <LiquidityPanel liquidity={liquidity} currency={currency} setCurrency={changeCurrency} />
    {dashData &&
      <section>
        <h2 className="mb-3">Transacciones {page && <span className="text-sm text-[var(--muted)]">({page.pagination.total})</span>}</h2>
        {page && <TransactionTable data={page.data} {...sort} onSort={(sortBy, sortOrder) => setSort({ sortBy, sortOrder })}
          onEdit={tx => setTxModal({ open:true, tx })} onDelete={tx => { setActionError(''); setDeleting(tx); }} />}
        <div ref={loaderRef} className="py-2 text-center text-sm">{loadingMore && <LoadingStatus variant="compact">Cargando más…</LoadingStatus>}</div>
      </section>
    }
    <TransactionModal initialCurrency={currency || 'ARS'} open={txModal.open} transaction={txModal.tx} onClose={() => setTxModal({ open:false, tx:null })} onSaved={refresh} />
    <Modal open={!!deleting} title="Eliminar movimiento" onClose={() => { if (!saving) setDeleting(null); }}>
      {deleting && <p>¿Querés eliminar el movimiento de {formatCurrency(deleting.amount, deleting.currency)} en {deleting.category?.name}? Esta acción no se puede deshacer.</p>}
      {actionError && <p className="text-expense" role="alert">{actionError}</p>}
      <div className="summary-actions mt-5">
        <button className="btn-secondary" disabled={saving} onClick={() => setDeleting(null)}>Cancelar</button>
        <button className="btn-danger" disabled={saving} onClick={deleteMovement}>Eliminar</button>
      </div>
    </Modal>
    <Modal open={exportPanel === 'formats'} title="Exportar período" onClose={() => { if (!generating) setExportPanel(false); }}>
      <div className="grid gap-3">
        {actionError && <p className="text-expense" role="alert">{actionError}</p>}
        {['pdf','csv','text'].map((kind,i) => <button className="btn-secondary" disabled={!!generating} key={kind}
          onClick={() => kind === 'text' ? setExportPanel('text') : generate(kind)}>
          <Icon name="file" size={17} />{generating === kind ? 'Generando…' : ['Informe PDF','Movimientos CSV','Texto para copiar o descargar'][i]}
        </button>)}
      </div>
    </Modal>
    <FinanceExportPanel open={exportPanel === 'text'} onClose={() => setExportPanel(false)} dashData={dashData} filters={filters} />
  </div>;
}
