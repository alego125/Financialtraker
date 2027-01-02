import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import { reportingDay } from '../../utils/reporting';
import { formatCurrency } from '../../utils/format';
import { budgetNotices } from '../../utils/budgets';
import Icon from '../ui/Icon';
import Modal from '../ui/Modal';
import './alerts.css';

function useNotices() {
  const [state, setState] = useState({ loading: true, notices: [] });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let controller;
    const load = async () => {
      if (document.hidden) return;
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      const month = reportingDay().slice(0, 7);
      const read = async partnershipId => (await api.get('/planning', {
        params: { month, partnershipId }, signal, timeout: 12000,
      })).data;
      try {
        const first = await read();
        const others = first.partnerships.filter(link => link.id !== first.partnershipId);
        const plans = [first, ...await Promise.all(others.map(link => read(link.id)))];
        if (!signal.aborted) setState({
          notices: budgetNotices(plans, month),
          planned: plans.some(plan => plan.budgets.some(b => b.month === month && plan.categories.some(c => c.id === b.categoryId))),
          partner: first.partnerships.length === 1 ? first.partnerships[0].name : null,
          month,
        });
      } catch {
        if (!signal.aborted) setState({ notices: [], error: true, month });
      }
    };
    const interceptor = api.interceptors.response.use(response => {
      const { method, url } = response.config;
      if (method !== 'get' && /^\/(planning|transactions|categories|partnerships|shared-accounts)(\/|$)/.test(url)) load();
      return response;
    });
    load();
    const timer = setInterval(load, 60000);
    document.addEventListener('visibilitychange', load);
    return () => {
      controller?.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
      api.interceptors.response.eject(interceptor);
    };
  }, [revision]);
  return [state, () => setRevision(v => v + 1)];
}

function Notice({ row, onClick, showPartner }) {
  const { name, missing, partner, remaining, percent } = row;
  const tone = missing ? 'rate' : remaining > 0 ? 'near' : 'over';
  const status = missing ? 'Falta la cotización del dólar' : remaining < 0 ? 'Límite superado'
    : remaining === 0 ? 'Límite alcanzado' : 'Cerca del límite';
  const detail = missing ? missing.join(', ') : remaining < 0 ? 'Exceso de ' + formatCurrency(-remaining)
    : remaining === 0 ? 'Sin saldo disponible' : 'Quedan ' + formatCurrency(remaining);
  return <li>
    <button type="button" className="notice-row" data-tone={tone} onClick={onClick}>
      <span className="notice-meter">
        {missing ? <Icon name="calculator" /> : <>
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <circle cx="24" cy="24" r="21" />
            <circle cx="24" cy="24" r="21" pathLength="100" strokeDasharray={Math.min(100, percent) + ' 100'} />
          </svg>
          <span>{percent > 999 ? '>999' : percent > 100 && percent < 101 ? '>100' : Math.floor(percent)}%</span>
        </>}
      </span>
      <span className="notice-copy">
        <small>{status}</small>
        {!missing && <strong>{name}</strong>}
        <span>{detail}</span>
        {showPartner && partner && <span>Con {partner}</span>}
      </span>
      <Icon name="right" size={18} />
    </button>
  </li>;
}

export default function AlertCenter({ compact, invitations, linksError, refreshLinks }) {
  const [open, setOpen] = useState(false);
  const [state, reload] = useNotices();
  const navigate = useNavigate();
  const count = state.notices.length + invitations.length;
  const error = state.error || linksError;
  const refresh = () => { reload(); refreshLinks(); };
  const go = (path, budgetAlert) => {
    setOpen(false);
    navigate(path, { state: budgetAlert ? { budgetAlert } : null });
  };
  const label = 'Alertas' + (count ? ', ' + count + (count === 1 ? ' pendiente' : ' pendientes') : '') + (error ? ', actualización pendiente' : '');
  const month = new Date((state.month || reportingDay().slice(0, 7)) + '-01T12:00Z')
    .toLocaleDateString('es-AR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return <>
    <button type="button" className={'notice-trigger' + (compact ? ' is-compact' : '')}
      aria-label={label} title={label} aria-haspopup="dialog" onClick={() => { refresh(); setOpen(true); }}>
      <Icon name="bell" size={22} />
      {!compact && <span>Alertas</span>}
      {(count > 0 || error) && <strong>{count ? (count > 99 ? '99+' : count) : '!'}</strong>}
    </button>
    <Modal open={open} onClose={() => setOpen(false)} title="Alertas" bodyClassName="notice-body">
      <div className="notice-scroll">
        <div className="notice-heading"><h3>Presupuestos{state.partner && ' con ' + state.partner}</h3><span>{month}</span></div>
        {state.loading ? <p role="status">Consultando presupuestos…</p>
          : state.error ? <p role="alert">No se pudieron consultar los presupuestos.</p>
          : state.notices.length ? <ul>{state.notices.map(row =>
            <Notice showPartner={!state.partner} key={row.partnershipId + '/' + row.categoryId} row={row}
              onClick={() => go('/planning', { partnershipId: row.partnershipId, categoryId: row.categoryId })} />
          )}</ul> : <p>{state.planned ? 'Todos los presupuestos están por debajo del 80 %.' : 'Todavía no hay presupuestos para este mes.'}</p>}
        {(invitations.length > 0 || linksError) && <div className="notice-heading"><h3>Invitaciones</h3></div>}
        {linksError && <p role="alert">No se pudieron actualizar las invitaciones.</p>}
        {invitations.map(invite => <button type="button" key={invite.id} className="notice-row" onClick={() => go('/partnerships')}>
          <span className="notice-meter"><Icon name="users" size={23} /></span>
          <span className="notice-copy"><strong>{invite.partner?.name || invite.sender?.name}</strong><span>Te invitó a compartir finanzas</span></span>
          <Icon name="right" size={18} />
        </button>)}
      </div>
      <div className="notice-footer">
        {error && <button type="button" className="btn-secondary" onClick={refresh}>Reintentar</button>}
        <button type="button" className="btn-primary" onClick={() => go('/planning')}>Ver planificación</button>
      </div>
    </Modal>
  </>;
}
