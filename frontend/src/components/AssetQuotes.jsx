import { useEffect, useState } from 'react';
import api from '../services/api';

const markets = { cedears: 'CEDEAR', stocks: 'Acciones locales', bonds: 'Bonos' };
const funds = { rentaFija: 'Renta fija', rentaVariable: 'Renta variable', rentaMixta: 'Renta mixta', mercadoDinero: 'Mercado de dinero', retornoTotal: 'Retorno total' };
const format = value => value.toLocaleString('es-AR', { maximumFractionDigits: 4 });
const time = date => new Date(date).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });
const clean = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function QuoteStatus({ paused = false, onRefresh }) {
  const [status, setStatus] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (paused) return;
    const controller = new AbortController();
    const { signal } = controller;
    let pending = false;
    async function sync() {
      if (document.hidden || pending) return;
      pending = true;
      setBusy(true);
      try {
        const { data } = await api.post('/investments/quotes/sync', {}, { signal, timeout: 15000 });
        if (signal.aborted) return;
        setStatus(data);
        if (data.updated) onRefresh(n => n + 1);
      } catch {
        if (!signal.aborted) setStatus({ error: true });
      } finally {
        pending = false;
        if (!signal.aborted) setBusy(false);
      }
    }
    sync();
    const timer = setInterval(sync, 900000);
    document.addEventListener('visibilitychange', sync);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [paused, attempt, onRefresh]);
  if (!status?.linked && !status?.error) return null;
  return <div className="flex gap-3 flex-wrap items-center text-xs text-[var(--muted)]" role="status">
    {status.error ? 'No se pudo consultar el mercado.' : <span>{status.linked} con cotización automática · Los precios pueden tener demora.</span>}
    {!!status.failed?.length && <span className="text-expense">Sin actualizar por falta de datos válidos o variación mayor al 35 %. Revisá en Activos — {status.failed.join(', ')}.</span>}
    <button disabled={busy} className="btn-secondary text-xs" onClick={() => setAttempt(v => v + 1)}>{busy ? 'Consultando…' : 'Actualizar precios'}</button>
  </div>;
}

export function QuoteLink({ asset, onChanged }) {
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState('');
  const [data, setData] = useState(null);
  const [query, setQuery] = useState('');
  const [key, setKey] = useState('');
  const [unit, setUnit] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const fund = !!funds[source];
  const item = data?.items.find(i => i.key === key);
  const price = item?.prices[unit];
  useEffect(() => {
    if (!source) return;
    const controller = new AbortController();
    api.get('/investments/quotes', { params: { source }, signal: controller.signal })
      .then(res => { if (!controller.signal.aborted) setData(res.data); })
      .catch(err => { if (!controller.signal.aborted) setError(err.response?.data?.error || 'No se pudo consultar el panel.'); });
    return () => controller.abort();
  }, [source]);

  function reset(value) {
    setSource(value);
    setData(null);
    setQuery('');
    setKey('');
    setConfirmed(false);
    setError('');
    setUnit(funds[value] ? '1000' : value === 'bonds' ? '' : '1');
  }
  async function save() {
    setSaving(true);
    setError('');
    try {
      await api.post('/investments/assets/' + asset.id + '/quote', {
        updatedAt: asset.updatedAt, source: asset.quoteSource ? null : source,
        key, divisor: Number(unit), price, confirmed,
      });
      onChanged();
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudo guardar el vínculo.');
    } finally { setSaving(false); }
  }
  const options = data?.items.filter(i => (!i.currency || i.currency === asset.currency) && clean(i.key).includes(clean(query.trim()) === 'bmactaa' ? 'bm active renta fija argentina - clase a' : clean(query.trim())));
  return <div className="w-full min-w-0 text-xs space-y-2 text-[var(--muted)]">
    {asset.quoteSource ? <>
      <p>{markets[asset.quoteSource] || funds[asset.quoteSource]} · {asset.quoteKey} · ÷ {asset.quoteDivisor}</p>
      <p>Datos consultados o recopilados el {time(asset.quoteCheckedAt)} · {asset.quoteDate || 'Sin fecha de mercado'}</p>
      <button className="underline" disabled={saving} onClick={save}>Pasar a manual y conservar precio</button>
    </> : <>
      <button className="underline" onClick={() => { reset(''); setOpen(!open); }}>{open ? 'Cancelar vínculo' : 'Vincular cotización automática'}</button>
      {open && <fieldset disabled={saving} className="grid min-w-0 gap-2">
        <select className="input min-w-0" aria-label="Panel de cotizaciones" value={source} onChange={e => reset(e.target.value)}>
          <option value="">Elegí el mercado o tipo de fondo</option>
          <optgroup label="Data912 · Argentina">{Object.entries(markets).map(([id,label]) => <option key={id} value={id}>{label}</option>)}</optgroup>
          <optgroup label="ArgentinaDatos · FCI">{Object.entries(funds).map(([id,label]) => <option key={id} value={id}>{label}</option>)}</optgroup>
        </select>
        {source && !data && !error && <span role="status">Consultando precios…</span>}
        {data && <>
          <input className="input min-w-0" placeholder={fund ? 'Buscar fondo por nombre' : 'Buscar símbolo local'} value={query} onChange={e => { setQuery(e.target.value); setKey(''); setConfirmed(false); }} />
          <select className="input min-w-0" aria-label="Instrumento" value={key} onChange={e => { setKey(e.target.value); setConfirmed(false); }}>
            <option value="">{options.length ? 'Elegí la especie o clase exacta' : 'Sin coincidencias'}</option>
            {options.map(i => <option key={i.key}>{i.key}</option>)}
          </select>
          {item && <>
            <p>{key} · {item.raw} {item.currency || '(moneda sin informar)'} · {item.date || 'Sin fecha de mercado'} · Datos consultados o recopilados el {time(data.checkedAt)}</p>
            {data.backup && <p>Fuente de respaldo · {fund ? 'Archivo de ArgentinaDatos' : 'Panel diferido de Data912 recopilado por Tablero Inversiones'}</p>}
            {fund && <p>Valor publicado por 1.000 cuotapartes. FinTrack lo divide por 1.000.</p>}
            {source === 'bonds' && <select className="input min-w-0" aria-label="Unidad publicada" value={unit} onChange={e => { setUnit(e.target.value); setConfirmed(false); }}>
              <option value="">¿Por cuántas unidades se publica el precio?</option>
              <option value="1">Por unidad</option>
              <option value="100">Por 100 nominales</option>
            </select>}
            {unit && !price && <p>El precio excede la precisión admitida.</p>}
            {price && <>
              <strong className="text-sm text-[var(--text)]">{asset.currency} {format(price)} por unidad</strong>
              <label><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} /> Verifiqué en mi broker la especie{fund ? ' y clase' : ''}, la moneda {asset.currency} y el precio por unidad.</label>
              <button className="btn-primary" disabled={!confirmed} onClick={save}>Aplicar precio y activar</button>
            </>}
          </>}
        </>}
      </fieldset>}
    </>}
    {error && <p role="alert" className="text-expense">{error}</p>}
  </div>;
}
