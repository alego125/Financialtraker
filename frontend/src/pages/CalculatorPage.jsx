import LoadingStatus from '../components/ui/LoadingStatus';
import Icon from '../components/ui/Icon';
import useRequestScope from '../hooks/useRequestScope';
import { isCanceled } from '../utils/requestScope';
import { getCompleteResponse } from '../utils/pagination';
import { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import CategoryMultiSelect from '../components/ui/CategoryMultiSelect';

const fmtARS  = v => new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(v||0);
const fmtUSD  = v => new Intl.NumberFormat('es-AR',{style:'currency',currency:'USD'}).format(v||0);
const fmtDate = d => { if(!d)return'—'; const dt=new Date(d); return dt.toLocaleDateString('es-AR',{day:'2-digit',month:'2-digit',year:'numeric'}); };

const sourceType  = src => src.includes(':') ? src.split(':')[0] : src;
const getPartnerId = src => src.includes(':') ? src.split(':')[1] : null;

export default function CalculatorPage() {
  const requestScope = useRequestScope();
  const [error, setError] = useState('');
  const [categories, setCategories]             = useState([]);       // categorías del usuario
  const [partnerships, setPartnerships]         = useState([]);       // partnerships activos
  const [partnerCatsByPid, setPartnerCatsByPid] = useState({});       // { [partnerId]: [...cats] }
  const [loadingPartnerCats, setLoadingPartnerCats] = useState(false);
  const [selectedCats, setSelectedCats]         = useState([]);
  const [source, setSource]                     = useState('mine');   // 'mine' | 'partner:<id>' | 'both:<id>'
  const [dateFrom, setDateFrom]                 = useState('');
  const [dateTo, setDateTo]                     = useState('');
  const [keyword, setKeyword]                   = useState('');
  const [typeFilter, setTypeFilter]             = useState('EXPENSE');
  const [result, setResult]                     = useState(null);
  const [loading, setLoading]                   = useState(false);
  const [expandedCat, setExpandedCat]           = useState(null);

  // Cargar categorías del usuario y partnerships al montar
  useEffect(() => {
    api.get('/categories').then(r => setCategories(r.data)).catch(err => { if (!isCanceled(err)) setError('No se pudieron cargar los filtros'); });
    api.get('/partnerships').then(r => {
      const active = (r.data || []).filter(p => p.status === 'ACCEPTED');
      setPartnerships(active);
    }).catch(err => { if (!isCanceled(err)) setError('No se pudieron cargar los filtros'); });
  }, []);

  // Cargar categorías del partner al cambiar de fuente
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoadingPartnerCats(false);
    const pid   = getPartnerId(source);
    const stype = sourceType(source);
    if ((stype === 'partner' || stype === 'both') && pid && !partnerCatsByPid[pid]) {
      setLoadingPartnerCats(true);
      getCompleteResponse(api, `/partnerships/partner/${pid}/transactions?page=1&limit=500`, { signal: controller.signal })
        .then(r => {
          if (!active) return;
          const txs = r.data.data || [];
          const cats = new Map();
          txs.forEach(tx => { if (tx.category) cats.set(tx.category.id, tx.category); });
          setPartnerCatsByPid(prev => ({ ...prev, [pid]: [...cats.values()] }));
        })
        .catch(err => { if (active && !isCanceled(err)) setError('No se pudieron cargar las categorías del socio'); })
        .finally(() => { if (active) setLoadingPartnerCats(false); });
    }
    return () => { active = false; controller.abort(); };
  }, [source]);  // eslint-disable-line

  const toggleCat = id =>
    setSelectedCats(prev => prev.includes(id) ? prev.filter(c => c !== id) : [...prev, id]);

  const changeSource = (newSource) => {
    setSource(newSource);
    setSelectedCats([]);
    setResult(null);
  };

  // Categorías del partner activo
  const pid          = getPartnerId(source);
  const stype        = sourceType(source);
  const partnerCats  = pid ? (partnerCatsByPid[pid] || []) : [];
  const activePartner = partnerships.find(p => p.partner?.id === pid);

  // Conjuntos de IDs por dueño (para enrutar categorías en modo 'both')
  const myCatIdSet       = new Set(categories.map(c => c.id));
  const partnerCatIdSet  = new Set(partnerCats.map(c => c.id));

  // Lista de chips a mostrar según fuente
  const displayCats = stype === 'mine'
    ? categories.map(c => ({ ...c, owner: 'mine' }))
    : stype === 'partner'
    ? partnerCats.map(c => ({ ...c, owner: 'partner' }))
    : [
        ...categories.map(c => ({ ...c, owner: 'mine' })),
        ...partnerCats.filter(c => !myCatIdSet.has(c.id)).map(c => ({ ...c, owner: 'partner' })),
      ];

  const calculate = useCallback(async () => {
    if (!dateFrom || !dateTo) return;
    const request = requestScope.start();
    setError('');
    setLoading(true);
    setResult(null);
    setExpandedCat(null);

    const includesMine    = stype === 'mine'    || stype === 'both';
    const includesPartner = (stype === 'partner' || stype === 'both') && pid;

    // Qué IDs de categoría van a cada endpoint
    const mineCatFilter    = stype === 'mine'    ? selectedCats
                           : stype === 'both'    ? selectedCats.filter(id => myCatIdSet.has(id))
                           : [];
    const partnerCatFilter = stype === 'partner' ? selectedCats
                           : stype === 'both'    ? selectedCats.filter(id => partnerCatIdSet.has(id))
                           : [];

    try {
      const baseParams = new URLSearchParams({ page: 1, limit: 500, sortBy: 'date', sortOrder: 'desc' });
      baseParams.set('dateFrom', dateFrom);
      baseParams.set('dateTo', dateTo);
      if (keyword)    baseParams.set('comment', keyword);
      if (typeFilter) baseParams.set('type', typeFilter);

      /* ── Fetch mis transacciones ── */
      const fetchMine = async () => {
        if (!includesMine) return [];
        if (mineCatFilter.length > 0) {
          const batches = await Promise.all(mineCatFilter.map(catId => {
            const p = new URLSearchParams(baseParams); p.set('categoryId', catId);
            return getCompleteResponse(api, `/transactions?${p}`, { signal: request.signal }).then(r => r.data.data || []);
          }));
          const seen = new Set(); const out = [];
          for (const batch of batches) for (const tx of batch)
            if (!seen.has(tx.id)) { seen.add(tx.id); out.push(tx); }
          return out;
        }
        const { data } = await getCompleteResponse(api, `/transactions?${baseParams}`, { signal: request.signal });
        return data.data || [];
      };

      /* ── Fetch transacciones del partner ── */
      const fetchPartner = async () => {
        if (!includesPartner) return [];
        const base = `/partnerships/partner/${pid}/transactions`;
        if (partnerCatFilter.length > 0) {
          const batches = await Promise.all(partnerCatFilter.map(catId => {
            const p = new URLSearchParams(baseParams); p.set('categoryId', catId);
            return getCompleteResponse(api, `${base}?${p}`, { signal: request.signal }).then(r => r.data.data || []);
          }));
          const seen = new Set(); const out = [];
          for (const batch of batches) for (const tx of batch)
            if (!seen.has(tx.id)) { seen.add(tx.id); out.push({ ...tx, _fromPartner: true }); }
          return out;
        }
        const { data } = await getCompleteResponse(api, `${base}?${baseParams}`, { signal: request.signal });
        return (data.data || []).map(tx => ({ ...tx, _fromPartner: true }));
      };

      const [myTxs, partnerTxs] = await Promise.all([fetchMine(), fetchPartner()]);
      request.check();
      const allTxs = [...myTxs, ...partnerTxs];

      /* ── Totales y breakdown ── */
      let sumARS = 0, sumUSD = 0;
      const byCategory = {};
      for (const tx of allTxs) {
        const amt   = parseFloat(tx.amount || 0);
        const name  = tx.category?.name  || 'Sin categoría';
        const color = tx.category?.color || '#8A8478';
        if (tx.currency === 'USD') sumUSD += amt; else sumARS += amt;
        if (!byCategory[name]) byCategory[name] = { name, color, ARS: 0, USD: 0, count: 0, transactions: [] };
        if (tx.currency === 'USD') byCategory[name].USD += amt; else byCategory[name].ARS += amt;
        byCategory[name].count++;
        byCategory[name].transactions.push(tx);
      }

      setResult({
        sumARS, sumUSD,
        count: allTxs.length,
        byCategory: Object.values(byCategory).sort((a,b) => b.ARS - a.ARS || b.USD - a.USD),
      });
    } catch(err) {
      if (request.current() && !isCanceled(err)) setError(err.response?.data?.error || err.message || 'No se pudo calcular');
    } finally {
      if (request.current()) setLoading(false);
    }
  }, [dateFrom, dateTo, keyword, typeFilter, selectedCats, source, pid, stype, myCatIdSet, partnerCatIdSet]);

  useEffect(() => { requestScope.cancel(); setLoading(false); setResult(null); }, [dateFrom, dateTo, keyword, typeFilter, selectedCats, source]);

  const canCalculate = !!(dateFrom && dateTo);

  return (
    <div className="min-w-0 max-w-full [overflow-wrap:anywhere] p-4 sm:p-6 lg:p-8 space-y-6">
      {error && <div role="alert" className="text-red-500">{error}</div>}
      <div>
        <h1 className="text-2xl sm:text-3xl font-display font-bold text-[var(--text)]">Calculadora</h1>
        <p className="text-[var(--muted)] text-sm mt-0.5">Sumá gastos con filtros combinados</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* ── Panel filtros ── */}
        <div className="card p-4 sm:p-5 space-y-4">
          <h2 className="text-sm font-display font-bold text-[var(--text)] uppercase tracking-widest"><Icon name="filter" size={16} className="inline-block mr-2 align-text-bottom" />Filtros</h2>

          {/* Fuente de datos */}
          {partnerships.length > 0 && (
            <div>
              <label className="label">Fuente de transacciones</label>
              <div className="mt-2 flex flex-wrap gap-2">
                <button onClick={() => changeSource('mine')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                    source === 'mine'
                      ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-400'
                      : 'border-[var(--border)] text-[var(--muted)] hover:border-emerald-500/30'}`}>
                   Mis transacciones
                </button>
                {partnerships.map(p => (
                  <button key={p.partner.id} onClick={() => changeSource(`partner:${p.partner.id}`)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                      source === `partner:${p.partner.id}`
                        ? 'bg-blue-500/20 border-blue-500/50 text-accent-light'
                        : 'border-[var(--border)] text-[var(--muted)] hover:border-blue-500/30'}`}>
                     {p.partner.name}
                  </button>
                ))}
                {partnerships.map(p => (
                  <button key={`both-${p.partner.id}`} onClick={() => changeSource(`both:${p.partner.id}`)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                      source === `both:${p.partner.id}`
                        ? 'bg-violet-500/20 border-violet-500/50 text-violet-400'
                        : 'border-[var(--border)] text-[var(--muted)] hover:border-violet-500/30'}`}>
                     Ambos con {p.partner.name}
                  </button>
                ))}
              </div>
              {stype !== 'mine' && (
                <p className="text-xs text-[var(--subtle)] mt-2">
                  {stype === 'partner'
                    ? `Calculando sobre transacciones de ${activePartner?.partner?.name || 'tu partner'}`
                    : `Calculando sobre tus transacciones + las de ${activePartner?.partner?.name || 'tu partner'} en conjunto`}
                </p>
              )}
            </div>
          )}

          {/* Tipo */}
          <div>
            <label className="label">Tipo de transacción</label>
            <div className="flex gap-2 mt-1">
              {[['','Todos'],['EXPENSE','Gastos'],['INCOME','Ingresos']].map(([v,l]) => (
                <button key={v} onClick={() => setTypeFilter(v)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                    typeFilter === v
                      ? 'bg-accent border-accent text-[var(--on-primary)]'
                      : 'border-[var(--border)] text-[var(--muted)] hover:border-accent/50'}`}>
                  {l}
                </button>
              ))}
            </div>
          </div>

          {/* Rango de fechas */}
          <div>
            <label className="label">
              Período
              <span className="ml-2 text-[var(--subtle)] text-xs font-normal">Rango de fechas</span>
              <span className="ml-1 text-expense text-xs">*</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
              <div className="flex-1">
                <span className="text-xs text-[var(--subtle)] mb-1 block">Desde</span>
                <input type="date" aria-label="Desde" className="input text-xs w-full" value={dateFrom} onChange={e => setDateFrom(e.target.value)} />
              </div>
              <span className="text-[var(--subtle)] text-xs mt-4">—</span>
              <div className="flex-1">
                <span className="text-xs text-[var(--subtle)] mb-1 block">Hasta</span>
                <input type="date" aria-label="Hasta" className="input text-xs w-full" value={dateTo} onChange={e => setDateTo(e.target.value)} />
              </div>
            </div>
            {!canCalculate && (
              <p className="text-xs text-[var(--subtle)] mt-2 flex items-center gap-1">
                <span className="text-expense">*</span> Seleccioná fecha inicio y fin para calcular
              </p>
            )}
          </div>

          {/* Categorías */}
          <div>
            <label className="label">Categorías</label>

            {loadingPartnerCats && stype !== 'mine' ? (
              <LoadingStatus variant="compact">Cargando categorías…</LoadingStatus>
            ) : (
              <div className="mt-1">
                <CategoryMultiSelect
                  categories={displayCats}
                  selected={selectedCats}
                  onChange={setSelectedCats}
                  showOwner={stype === 'both'}
                  partnerName={activePartner?.partner?.name}
                />
                {selectedCats.length > 0 && (
                  <button onClick={() => setSelectedCats([])} className="text-xs text-[var(--subtle)] hover:text-[var(--text2)] mt-1.5">
                    ✕ limpiar selección
                  </button>
                )}
                <p className="text-xs text-[var(--subtle)] mt-1.5">
                  {displayCats.length === 0
                    ? (stype !== 'mine' ? 'Sin categorías disponibles para este período' : 'Sin selección = todas las categorías')
                    : selectedCats.length === 0
                    ? 'Sin selección = todas las categorías'
                    : null}
                </p>
              </div>
            )}
          </div>

          {/* Keyword */}
          <div>
            <label className="label">Buscar en comentarios</label>
            <input type="text" className="input text-xs mt-1"
              aria-label="Buscar por comentario" placeholder="Ej: vacaciones, supermercado..."
              value={keyword} onChange={e => setKeyword(e.target.value)} />
          </div>

          <button onClick={calculate} disabled={loading || !canCalculate}
            className="btn-primary w-full justify-center disabled:opacity-50 disabled:cursor-not-allowed">
            {loading ? 'Calculando...' : ' Calcular'}
          </button>
        </div>

        {/* ── Panel resultado ── */}
        <div className="space-y-4">
          {!result && !loading && (
            <div className="card p-8 flex flex-col items-center justify-center text-center gap-3 h-full min-h-48">
              <span className="text-4xl"><Icon name="wallet" size={30} /></span>
              <p className="text-[var(--subtle)] text-sm">Seleccioná un rango de fechas y presioná Calcular</p>
            </div>
          )}
          {loading && (
            <div className="card p-8 flex items-center justify-center h-full min-h-48">
              <LoadingStatus>Calculando…</LoadingStatus>
            </div>
          )}
          {result && (
            <>
              {/* Totales */}
              <div className="card p-4 sm:p-5">
                <h2 className="text-sm font-display font-bold text-[var(--text)] mb-3 uppercase tracking-widest">
                  <Icon name="chart" size={16} className="inline-block mr-2 align-text-bottom" />Resultado — {result.count} transacciones
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="bg-surface3 rounded-xl p-3 text-center">
                    <div className="text-xs text-[var(--subtle)] mb-1">Total ARS</div>
                    <div className={`font-mono font-bold text-lg ${typeFilter === 'INCOME' ? 'text-income' : typeFilter === '' ? 'text-[var(--text)]' : 'text-expense'}`}>
                      {fmtARS(result.sumARS)}
                    </div>
                  </div>
                  {result.sumUSD > 0 && (
                    <div className="bg-surface3 rounded-xl p-3 text-center">
                      <div className="text-xs text-[var(--subtle)] mb-1">Total USD</div>
                      <div className="font-mono font-bold text-lg text-accent-light">{fmtUSD(result.sumUSD)}</div>
                    </div>
                  )}
                </div>
              </div>

              {/* Breakdown por categoría — clickeable */}
              {result.byCategory.length > 0 && (
                <div className="card p-4 sm:p-5">
                  <h2 className="text-sm font-display font-bold text-[var(--text)] mb-1 uppercase tracking-widest">
                    Desglose por categoría
                  </h2>
                  <p className="text-xs text-[var(--subtle)] mb-3">Hacé clic en una categoría para ver el detalle de transacciones</p>
                  <div className="space-y-1">
                    {result.byCategory.map(cat => (
                      <div key={cat.name}>
                        <button
                          onClick={() => setExpandedCat(expandedCat === cat.name ? null : cat.name)}
                          className="w-full flex flex-wrap items-center gap-3 py-2.5 px-2 rounded-lg hover:bg-surface3 transition-colors border border-transparent hover:border-[var(--border)] text-left cursor-pointer"
                        >
                          <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: cat.color }} />
                          <span className="min-w-0 flex-1 text-sm text-[var(--text2)] break-words">{cat.name}</span>
                          <span className="text-xs text-[var(--subtle)] font-mono">{cat.count} tx</span>
                          <div className="text-right min-w-0 max-w-full [overflow-wrap:anywhere]">
                            {cat.ARS > 0 && (
                              <div className={`font-mono font-semibold text-sm ${typeFilter === 'INCOME' ? 'text-income' : typeFilter === '' ? 'text-[var(--text)]' : 'text-expense'}`}>
                                {fmtARS(cat.ARS)}
                              </div>
                            )}
                            {cat.USD > 0 && (
                              <div className="font-mono font-semibold text-sm text-accent-light">{fmtUSD(cat.USD)}</div>
                            )}
                          </div>
                          <span className="text-[var(--subtle)] text-xs flex-shrink-0 w-4 text-center">
                            {expandedCat === cat.name ? '▲' : '▼'}
                          </span>
                        </button>

                        {expandedCat === cat.name && (
                          <div className="min-w-0 max-w-full mb-2 mt-1 rounded-lg border border-[var(--border)] overflow-x-auto">
                            <table className="w-full text-xs">
                              <thead>
                                <tr className="bg-surface3 border-b border-[var(--border)]">
                                  <th className="text-left px-3 py-2 text-[var(--subtle)] font-semibold uppercase tracking-wide">Fecha</th>
                                  <th className="text-left px-3 py-2 text-[var(--subtle)] font-semibold uppercase tracking-wide">De</th>
                                  <th className="text-right px-3 py-2 text-[var(--subtle)] font-semibold uppercase tracking-wide">Monto</th>
                                  <th className="text-left px-3 py-2 text-[var(--subtle)] font-semibold uppercase tracking-wide">Comentario</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[var(--border)]">
                                {cat.transactions.map(tx => {
                                  const isFromPartner = stype === 'partner' ? true : stype === 'mine' ? false : !!tx._fromPartner;
                                  return (
                                    <tr key={tx.id + (tx._fromPartner ? '-p' : '-m')} className="hover:bg-surface3/50 transition-colors">
                                      <td className="px-3 py-2 font-mono text-[var(--muted)] whitespace-nowrap">{fmtDate(tx.date)}</td>
                                      <td className="px-3 py-2">
                                        <span className={`text-xs font-semibold px-1.5 py-0.5 rounded-full ${isFromPartner ? 'bg-blue-500/20 text-accent-light' : 'bg-emerald-500/20 text-emerald-400'}`}>
                                          {isFromPartner ? (activePartner?.partner?.name?.split(' ')[0] || 'Partner') : 'Yo'}
                                        </span>
                                      </td>
                                      <td className={`px-3 py-2 text-right font-mono font-semibold whitespace-nowrap ${tx.type === 'INCOME' ? 'text-income' : 'text-expense'}`}>
                                        {tx.currency === 'USD' ? fmtUSD(tx.amount) : fmtARS(tx.amount)}
                                      </td>
                                      <td className="px-3 py-2 text-[var(--muted)] break-words min-w-0">
                                        {tx.comment || <span className="text-[var(--subtle)] italic">sin comentario</span>}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
