import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Daily, copyFields, today, nextDue } from './daily';
import Icon from '../ui/Icon';
import Modal from '../ui/Modal';
import TransactionModal from '../ui/TransactionModal';
import api from '../../services/api';
import { formatCurrency as money, formatDate } from '../../utils/format';
import './shortcuts.css';

const menu = [
  ['income', 'plus', 'Ingreso'],
  ['expense', 'transactions', 'Gasto'],
  ['transfer', 'arrow', 'Transferencia'],
  ['invest', 'trend', 'Inversión'],
  ['exchange', 'wallet', 'Cambio de moneda'],
  ['pay', 'layers', 'Pagar tarjeta'],
  ['refund', 'undo', 'Reembolso'],
];
const destinations = [
  ['/', 'Inicio'],
  ['/transactions', 'Movimientos'],
  ['/accounts?tab=transfers', 'Transferencias'],
  ['/categories', 'Categorías'],
  ['/accounts', 'Cuentas'],
  ['/investments', 'Inversiones'],
  ['/investments/dashboard', 'Cartera'],
  ['/planning', 'Presupuestos'],
  ['/planning?tab=goals', 'Metas de ahorro'],
  ['/planning?tab=dues', 'Cuotas'],
  ['/planning?tab=simulate', 'Simulador'],
  ['/analysis', 'Análisis'],
  ['/calculator', 'Calculadora'],
  ['/reports', 'Informes'],
  ['/partnerships', 'Vínculos'],
  ['/profile', 'Perfil'],
];
function Finder({ go }) {
  const [term, set] = useState(''),
    [rows, results] = useState([]),
    [error, fail] = useState('');
  useEffect(() => {
    const c = new AbortController();
    results([]);
    fail('');
    if (!term.trim()) return;
    const id = setTimeout(async () => {
      try {
        const config = { signal: c.signal };
        const [a, s, i, t] = await Promise.all([
          api.get('/accounts', config),
          api.get('/shared-accounts', config),
          api.get('/investments/assets', config),
          api.get('/transactions', { ...config, params: { comment: term, page: 1, limit: 15 } }),
        ]);
        if (c.signal.aborted) return;
        const found = [...a.data, ...s.data].map((x) => ['/accounts?open=' + x.id, x.name]);
        results(
          [...found, ...i.data.map((x) => ['/investments', x.name])]
            .filter(([, name]) => name.toLowerCase().includes(term.toLowerCase()))
            .concat(
              t.data.data.map((x) => [
                '/transactions?find=' + encodeURIComponent(x.comment),
                x.comment + ' · ' + formatDate(x.date),
              ]),
            ),
        );
      } catch {
        if (!c.signal.aborted) fail('No se pudo completar la búsqueda.');
      }
    }, 300);
    return () => {
      c.abort();
      clearTimeout(id);
    };
  }, [term]);
  return (
    <>
      <input
        autoFocus
        type="search"
        className="input"
        aria-label="Buscar"
        placeholder="Sección, cuenta, activo o comentario"
        value={term}
        onChange={(e) => set(e.target.value)}
      />
      {error && <p role="alert">{error}</p>}
      {[...destinations.filter(([, n]) => n.toLowerCase().includes(term.toLowerCase())), ...rows].map(
        ([url, label], i) => (
          <button key={i} className="daily-line" onClick={() => go(url)}>
            {label}
            <Icon name="arrow" />
          </button>
        ),
      )}
    </>
  );
}

export default function Shortcuts({ user, partners, children }) {
  const navigate = useNavigate(),
    loc = useLocation(),
    key = 'ft:daily:' + user.id;
  const [prefs, store] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(key)) || {};
    } catch {
      return {};
    }
  });
  const [panel, open] = useState(''),
    [draft, edit] = useState(null),
    [daily, setDaily] = useState(null),
    [error, fail] = useState(''),
    [tick, refresh] = useState(0),
    [hidden, hide] = useState(false),
    [undo, revert] = useState(null);
  const [revision, remount] = useState(0);
  useEffect(() => {
    if (!hidden) return;
    const root = document.querySelector('.daily-mask');
    const mark = () => {
      for (const el of root.querySelectorAll('*')) {
        if (
          Array.from(el.childNodes).some((n) => n.nodeType === 3 && /[$%]|[0-9] (ARS|USD)/.test(n.nodeValue))
        )
          el.classList.add('money-hidden');
      }
    };
    mark();
    const observer = new MutationObserver(mark);
    observer.observe(root, { subtree: true, childList: true, characterData: true });
    return () => {
      observer.disconnect();
      root.querySelectorAll('.money-hidden').forEach((el) => el.classList.remove('money-hidden'));
    };
  }, [hidden]);
  const [scope, setScope] = useState('mine');
  const direct = loc.pathname.match(/^\/(partner|shared)\/(.+)$/);
  const source = direct ? (direct[1] === 'shared' ? 'both' : 'partner') + ':' + direct[2] : scope;
  const scoped = ['/analysis', '/calculator'].includes(loc.pathname);
  const save = (change) => store((old) => ({ ...old, ...change }));
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(prefs));
    } catch {
      fail('No se pudieron guardar las preferencias del dispositivo.');
    }
  }, [prefs, key]);
  useEffect(() => {
    if (direct) setScope(source);
    else if (!scoped) setScope('mine');
  }, [loc.pathname]);
  useEffect(() => {
    const c = new AbortController();
    api
      .get('/planning/daily', { signal: c.signal })
      .then((r) => setDaily(r.data))
      .catch(() => {
        if (!c.signal.aborted) setDaily(null);
      });
    return () => c.abort();
  }, [loc.key, tick]);
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => revert(null), 10000);
    return () => clearTimeout(t);
  }, [undo]);
  const go = (url) => {
    open('');
    navigate(url);
  };
  function changeScope(s) {
    setScope(s);
    if (scoped) remount((n) => n + 1);
    else {
      const [type, id] = s.split(':');
      go(id ? '/' + (type === 'both' ? 'shared' : 'partner') + '/' + id : '/');
    }
  }
  const [insights, setInsights] = useState([]);
  const [quality, setQuality] = useState('');
  useEffect(() => {
    if (panel !== 'Avisos') return;
    const c = new AbortController();
    setQuality('Revisando movimientos…');
    api
      .get('/transactions/quality', { params: { summary: 1 }, signal: c.signal })
      .then(({ data }) => {
        const n = data.duplicates;
        setQuality(n ? n + ' posibles duplicados para revisar' : 'Sin indicios de movimientos duplicados.');
      })
      .catch(() => {
        if (!c.signal.aborted) setQuality('No se pudieron revisar los duplicados.');
      });
    return () => c.abort();
  }, [panel, tick]);
  const favorites = prefs.favorites || [];
  const due = favorites.filter((f) => f.day && nextDue(f.day) <= today() && f.last !== today().slice(0, 7));
  const alerts = insights.concat(due.map((f) => 'Revisá ' + f.label));
  if (daily) {
    const nextWeek = new Date(Date.parse(daily.today) + 7 * 86400000).toISOString().slice(0, 10);
    for (const d of daily.dues.filter((d) => d.date <= nextWeek))
      alerts.push(d.name + ' · ' + formatDate(d.date) + ' · ' + money(d.amount, d.currency));
    for (const b of daily.budget.items)
      if (b.spent >= Number(b.limit) * 0.9)
        alerts.push(
          (b.name || 'Presupuesto') +
            ' al ' +
            Math.round((100 * b.spent) / b.limit) +
            ' % · ' +
            money(b.limit),
        );
    for (const g of daily.goals)
      if (Number(g.saved) >= Number(g.target)) alerts.push('Meta alcanzada · ' + g.name);
    if (daily.fx && daily.fx.date < today())
      alerts.push('Última cotización del ' + formatDate(daily.fx.date));
  }
  const action = (id, tx) => {
    open('');
    if (id === 'transfer' || id === 'exchange' || id === 'pay') return navigate('/accounts?action=' + id);
    if (id === 'invest') return navigate('/investments?action=new');
    edit(
      tx
        ? copyFields(tx)
        : { type: id === 'expense' ? 'EXPENSE' : 'INCOME', isReimbursement: id === 'refund' },
    );
  };
  const repeat = async (f) => {
    try {
      const { data } = await api.get('/transactions/' + f.id);
      if (data.isReimbursement || data.transferId) throw new Error();
      open('');
      edit({ ...copyFields(data), template: f.id });
    } catch {
      open('');
      fail('El movimiento original no está disponible.');
    }
  };
  function favorite(tx, day = 0) {
    const item = { id: tx.id, label: tx.category?.name || 'Movimiento', day, last: tx.date.slice(0, 7) };
    save({ favorites: [item, ...favorites.filter((f) => f.id !== tx.id)] });
    open('Nuevo movimiento');
  }
  const notify = (created, template) => {
    if (template)
      save({
        favorites: favorites.map((f) => (f.id === template ? { ...f, last: today().slice(0, 7) } : f)),
      });
    if (created?.id)
      revert({ id: created.id, template, before: favorites.find((f) => f.id === template)?.last });
    refresh((n) => n + 1);
  };
  async function undoLast() {
    if (!window.confirm('¿Eliminar el movimiento que acabás de crear?')) return;
    try {
      await api.delete('/transactions/' + undo.id);
      if (undo.template)
        save({ favorites: favorites.map((f) => (f.id === undo.template ? { ...f, last: undo.before } : f)) });
      revert(null);
      refresh((n) => n + 1);
      remount((n) => n + 1);
    } catch {
      fail('No se pudo deshacer. Revisá el movimiento.');
    }
  }
  const transferTab = loc.pathname === '/accounts' && loc.search === '?tab=transfers';
  const tabs =
    transferTab || loc.pathname === '/transactions' || loc.pathname === '/categories'
      ? [
          ['/transactions', 'Movimientos'],
          ['/accounts?tab=transfers', 'Transferencias'],
          ['/categories', 'Categorías'],
        ]
      : ['/accounts', '/investments', '/investments/dashboard'].includes(loc.pathname)
        ? [
            ['/accounts', 'Cuentas'],
            ['/investments', 'Inversiones'],
            ['/investments/dashboard', 'Cartera'],
          ]
        : ['/analysis', '/calculator', '/reports'].includes(loc.pathname)
          ? [
              ['/analysis', 'Análisis'],
              ['/calculator', 'Calculadora'],
              ['/reports', 'Informe PDF'],
            ]
          : [];
  return (
    <Daily.Provider
      value={{
        setInsights,
        prefs,
        save,
        action,
        favorite,
        notify,
        daily,
        source,
        setScope,
        open,
        alerts,
        refresh: () => refresh((n) => n + 1),
      }}
    >
      <div className="daily-bar">
        {partners.length ? (
          <select
            className="input"
            aria-label="Vista financiera"
            value={direct || scoped ? source : 'mine'}
            onChange={(e) => changeScope(e.target.value)}
          >
            <option value="mine">Mis finanzas</option>
            {partners.map(({ partner: p }) => (
              <optgroup key={p.id} label={p.name}>
                <option value={'partner:' + p.id}>Solo {p.name}</option>
                <option value={'both:' + p.id}>Familia · {p.name}</option>
              </optgroup>
            ))}
          </select>
        ) : (
          <strong>Hola, {user.name?.split(' ')[0]}</strong>
        )}
        <div>
          {[
            ['Buscar', 'search'],
            ['Avisos', 'bell'],
            [hidden ? 'Mostrar importes' : 'Ocultar importes', hidden ? 'eye-off' : 'eye'],
            ['Personalizar', 'settings'],
          ].map(([label, icon]) => (
            <button
              key={label}
              title={label}
              aria-label={label}
              onClick={() => (icon.startsWith('eye') ? hide(!hidden) : open(label))}
            >
              <Icon name={icon} size={19} />
              {icon === 'bell' && alerts.length > 0 && <b>{alerts.length}</b>}
            </button>
          ))}
        </div>
      </div>
      {tabs.length > 0 && (
        <nav className="daily-tabs">
          {tabs.map(([url, label]) => (
            <Link
              key={url}
              aria-current={
                url === (transferTab ? loc.pathname + loc.search : loc.pathname) ? 'page' : undefined
              }
              to={url}
            >
              {label}
            </Link>
          ))}
        </nav>
      )}
      {error && (
        <button role="alert" onClick={() => fail('')}>
          {error} ×
        </button>
      )}
      <div className={hidden ? 'daily-mask' : ''}>
        <div key={loc.pathname === '/transactions' ? revision + loc.search : revision}>{children}</div>
      </div>
      {undo && (
        <div className="daily-toast" role="status">
          Movimiento guardado <button onClick={undoLast}>Deshacer</button>
          <button aria-label="Cerrar aviso" onClick={() => revert(null)}>
            ×
          </button>
        </div>
      )}
      <button aria-label="Acciones rápidas" className="daily-fab" onClick={() => open('Nuevo movimiento')}>
        <Icon name="plus" size={26} />
      </button>
      <Modal open={!!panel} title={panel} onClose={() => open('')}>
        {panel === 'Nuevo movimiento' && (
          <>
            <div className="daily-grid">
              {menu.map(([id, icon, label]) => (
                <button key={id} className="btn-secondary" onClick={() => action(id)}>
                  <Icon name={icon} size={18} />
                  {label}
                </button>
              ))}
            </div>
            {favorites.length > 0 && <h3 className="mt-5">Favoritos de este dispositivo</h3>}
            {favorites.map((f) => (
              <div key={f.id} className="daily-line">
                <button onClick={() => repeat(f)}>
                  {f.label} {f.day ? '· Cada mes, día ' + f.day : ''}
                </button>
                <button
                  aria-label={'Quitar ' + f.label}
                  onClick={() => save({ favorites: favorites.filter((x) => x.id !== f.id) })}
                >
                  Quitar
                </button>
              </div>
            ))}
          </>
        )}
        {panel === 'Buscar' && <Finder go={go} />}
        {panel === 'Avisos' && (
          <>
            <p>{quality}</p>
            {!daily && <p>No se pudo consultar el calendario.</p>}
            {hidden ? (
              <p>Importes ocultos. Volvé a mostrarlos para leer los avisos.</p>
            ) : (
              alerts.map((a, i) => (
                <p className="daily-line" key={i}>
                  {a}
                </p>
              ))
            )}
            {daily && !alerts.length && <p>Sin avisos de cuotas, metas ni presupuestos.</p>}
            <button className="daily-line" onClick={() => go('/transactions?quality=1')}>
              Revisar posibles duplicados e inconsistencias →
            </button>
            <button className="daily-line" onClick={() => go('/planning?tab=dues')}>
              Ver calendario →
            </button>
            {due.length > 0 && (
              <button className="btn-primary" onClick={() => open('Nuevo movimiento')}>
                Revisar recurrentes
              </button>
            )}
          </>
        )}
        {panel === 'Personalizar' && (
          <>
            <p className="text-muted text-sm">Preferencias de este dispositivo</p>
            {[
              ['advanced', 'Modo avanzado'],
              ['noGoals', 'Ocultar metas en Inicio'],
              ['noDues', 'Ocultar vencimientos en Inicio'],
              ['noCharts', 'Ocultar gráficos en Inicio'],
            ].map(([k, label]) => (
              <label className="daily-line" key={k}>
                {label}
                <input
                  type="checkbox"
                  checked={!!prefs[k]}
                  onChange={(e) => save({ [k]: e.target.checked })}
                />
              </label>
            ))}
            <button className="daily-line" onClick={() => go('/profile')}>
              Mi perfil →
            </button>
            <button className="daily-line" onClick={() => go('/partnerships')}>
              Gestionar vínculos →
            </button>
          </>
        )}
      </Modal>
      {draft && (
        <TransactionModal
          open
          ledgerLayout
          initial={draft}
          onClose={() => edit(null)}
          onSaved={() => remount((n) => n + 1)}
        />
      )}
    </Daily.Provider>
  );
}
