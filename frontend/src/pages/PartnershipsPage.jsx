import LoadingIndicator from '../components/ui/LoadingIndicator';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import RowActions from '../components/ui/RowActions';
import Icon from '../components/ui/Icon';
import { useState, useEffect } from 'react';
import api from '../services/api';
import { formatDate } from '../utils/format';
import { Link } from 'react-router-dom';

const badgeContent = {
  ACCEPTED: ['Vinculado', 'text-income'],
  REJECTED: ['Rechazado', 'text-expense'],
};

function Badge({ status, isSender }) {
  const [label, tone] = badgeContent[status] ?? [isSender ? 'Enviada' : 'Recibida', 'text-[var(--muted)]'];
  return <span className={`border border-[var(--border)] px-2 py-1 text-xs ${tone}`}>{label}</span>;
}

function removeLabel(partnership) {
  if (partnership.status === 'ACCEPTED') return 'Desvincular';
  return partnership.isSender ? 'Cancelar invitación' : 'Eliminar invitación';
}

const Card = ({ p, onRespond, onRemove }) => {
  const partner = p.partner;
  if (!partner) return null;
  return (
    <div className="card min-w-0 p-4">
      <div className="flex items-start gap-3 mb-3">
        <div aria-hidden="true" className="grid size-10 shrink-0 place-items-center bg-surface3 font-semibold">
          {partner.name?.charAt(0).toUpperCase()||'?'}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-display font-semibold text-[var(--text)] [overflow-wrap:anywhere]">{partner.name}</div>
          <div className="text-xs text-[var(--subtle)] [overflow-wrap:anywhere]">{partner.email}</div>
          {p.updatedAt && p.status==='ACCEPTED' && <div className="text-xs text-[var(--subtle)] mt-0.5">Desde {formatDate(p.updatedAt)}</div>}
        </div>
        <Badge status={p.status} isSender={p.isSender} />
      </div>

      {p.status==='ACCEPTED' && (
        <div className="flex gap-2 flex-wrap mb-3">
          <Link to={`/shared/${partner.id}`} className="btn-secondary text-xs py-1.5 px-3 flex-1 text-center"><Icon name="users" size={16} /> Conjunto</Link>
          <Link to={`/partner/${partner.id}`} className="btn-secondary text-xs py-1.5 px-3 flex-1 text-center"><Icon name="eye" size={16} /> Sus finanzas</Link>
        </div>
      )}
      {p.status==='PENDING' && !p.isSender && (
        <div className="flex gap-2 mb-3">
          <button onClick={()=>onRespond(p.id,'accept')} className="btn-primary py-1.5 px-3 text-xs flex-1">Aceptar</button>
          <button onClick={()=>onRespond(p.id,'reject')} className="btn-danger py-1.5 px-3 text-xs flex-1">Rechazar</button>
        </div>
      )}
      <RowActions name="partnership-actions" actions={[
        { label: removeLabel(p), icon: 'trash', danger: true, action: () => onRemove(p) },
      ]} />
    </div>
  );
};

export default function PartnershipsPage() {
  const [partnerships, setPartnerships] = useState([]);
  const [removeTarget, setRemoveTarget] = useState(null);
  const [email, setEmail]               = useState('');
  const [loading, setLoading]           = useState(true);
  const [sending, setSending]           = useState(false);
  const [error, setError]               = useState('');
  const [success, setSuccess]           = useState('');

  const fetch = async () => {
    try { const { data } = await api.get('/partnerships'); setPartnerships(data); }
    catch(err) { setError(err.response?.data?.error || 'No se pudieron cargar los vínculos'); }
    finally { setLoading(false); }
  };
  useEffect(() => { fetch(); }, []);

  const sendInvite = async (e) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSending(true); setError(''); setSuccess('');
    try {
      await api.post('/partnerships', { email: email.trim() });
      setSuccess(`Invitación enviada a ${email}`); setEmail(''); fetch();
    } catch(err) { setError(err.response?.data?.error||'Error al enviar'); }
    finally { setSending(false); }
  };

  const respond = async (id, action) => {
    try { await api.patch(`/partnerships/${id}/respond`, { action }); fetch(); }
    catch(err) { setError(err.response?.data?.error||'Error'); }
  };
  const active   = partnerships.filter(p => p.status==='ACCEPTED');
  const pending  = partnerships.filter(p => p.status==='PENDING');
  const rejected = partnerships.filter(p => p.status==='REJECTED');
  const received = pending.filter(p => !p.isSender);

  return (
    <div className="min-w-0 max-w-full [overflow-wrap:anywhere] p-4 sm:p-6 lg:p-8 space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-display font-bold text-[var(--text)]">Vínculos</h1>
        <p className="text-[var(--muted)] text-sm mt-0.5">Conectá con otra persona para compartir finanzas</p>
      </div>

      {/* Invite form */}
      <div className="card p-4 sm:p-5">
        <h2 className="text-sm font-display font-bold text-[var(--text)] mb-3">Invitar por email</h2>
        {error   && <div className="bg-rose-500/10 border border-rose-500/30 text-rose-400 rounded-xl px-4 py-2.5 text-sm mb-3">{error}</div>}
        {success && <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 rounded-xl px-4 py-2.5 text-sm mb-3">{success}</div>}
        <form onSubmit={sendInvite} className="flex flex-col sm:flex-row gap-3">
          <input type="email" aria-label="Email para invitar" className="input flex-1" placeholder="email@ejemplo.com"
            value={email} onChange={e=>setEmail(e.target.value)} required />
          <button type="submit" disabled={sending} className="btn-primary text-sm py-2 px-5 sm:flex-shrink-0">
            {sending?'Enviando...':'Enviar invitación'}
          </button>
        </form>
      </div>

      {loading ? <LoadingIndicator variant="page" label="Cargando vínculos…" /> : (
        <>
          {received.length > 0 && (
            <div>
              <h2 className="text-sm font-display font-bold text-[var(--text)] mb-3 flex items-center gap-2">
                Invitaciones recibidas
                <span className="bg-violet-500 text-[var(--text)] text-xs font-bold w-5 h-5 rounded-full flex items-center justify-center">{received.length}</span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {received.map(p=><Card key={p.id} p={p} onRespond={respond} onRemove={setRemoveTarget}/>)}
              </div>
            </div>
          )}
          {pending.filter(p=>p.isSender).length > 0 && (
            <div>
              <h2 className="text-sm font-display font-bold text-[var(--text)] mb-3">Pendientes enviadas</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {pending.filter(p=>p.isSender).map(p=><Card key={p.id} p={p} onRespond={respond} onRemove={setRemoveTarget}/>)}
              </div>
            </div>
          )}
          {active.length > 0 && (
            <div>
              <h2 className="text-sm font-display font-bold text-[var(--text)] mb-3">Vínculos activos</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {active.map(p=><Card key={p.id} p={p} onRespond={respond} onRemove={setRemoveTarget}/>)}
              </div>
            </div>
          )}
          {rejected.length > 0 && (
            <div>
              <h2 className="text-sm font-display font-bold text-[var(--text)] mb-3">Historial</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {rejected.map(p=><Card key={p.id} p={p} onRespond={respond} onRemove={setRemoveTarget}/>)}
              </div>
            </div>
          )}
          {partnerships.length === 0 && (
            <div className="card p-10 text-center">
              <div className="text-4xl mb-3"><Icon name="users" size={30} /></div>
              <div className="text-[var(--text)] font-display font-bold mb-1">Sin vínculos</div>
              <div className="text-[var(--muted)] text-sm">Invitá a alguien con su email</div>
            </div>
          )}
        </>
      )}
      {removeTarget && <ConfirmDialog title={removeLabel(removeTarget)} onClose={() => setRemoveTarget(null)} onConfirm={async () => {
        await api.delete(`/partnerships/${removeTarget.id}`);
        fetch();
      }}>¿Querés continuar con el vínculo de <strong>{removeTarget.partner?.name}</strong>?</ConfirmDialog>}
    </div>
  );
}