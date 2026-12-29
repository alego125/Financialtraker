import {useDaily} from '../components/layout/daily';
import {Link} from 'react-router-dom';
import { useState, useEffect } from 'react';
import { useAuth } from '../hooks/useAuth';
import api from '../services/api';

export default function ProfilePage() {
  const {open}=useDaily();
  const { user, logout, updateUser } = useAuth();
  const [tab, setTab] = useState('profile'); // 'profile' | 'password'
  const [form, setForm] = useState({ name: '', email: '', currentPassword: '' });
  const [passForm, setPassForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setForm({ name: user.name, email: user.email, currentPassword: '' });
  }, [user]);

  const clearMessages = () => { setSuccess(''); setError(''); };

  const handleProfile = async (e) => {
    e.preventDefault(); clearMessages(); setLoading(true);
    try {
      const { data } = await api.put('/auth/profile', { name: form.name, email: form.email, ...(form.email !== user.email ? { currentPassword: form.currentPassword } : {}) });
      updateUser(data.user);
      setSuccess('Perfil actualizado correctamente');
    } catch (err) { setError(err.response?.data?.error || 'Error al actualizar'); }
    finally { setLoading(false); }
  };

  const handlePassword = async (e) => {
    e.preventDefault(); clearMessages();
    if (passForm.newPassword !== passForm.confirm) return setError('Las contraseñas no coinciden');
    if (passForm.newPassword.length < 10) return setError('Mínimo 10 caracteres');
    setLoading(true);
    try {
      const { data } = await api.put('/auth/profile', { currentPassword: passForm.currentPassword, newPassword: passForm.newPassword });
      updateUser(data.user);
      setSuccess('Contraseña cambiada. Las demás sesiones fueron cerradas.');
      setPassForm({ currentPassword: '', newPassword: '', confirm: '' });

    } catch (err) { setError(err.response?.data?.error || 'Error al cambiar contraseña'); }
    finally { setLoading(false); }
  };

  return (
    <div className="min-w-0 [overflow-wrap:anywhere] p-4 sm:p-6 lg:p-8 max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-display font-bold text-[var(--text)]">Mi Cuenta</h1>
        <p className="text-[var(--muted)] text-sm mt-0.5">Gestioná tu información personal</p>
      </div>

      {/* Avatar card */}
      <div className="card section-summary flex items-center gap-4 p-4 sm:p-5">
        <div className="grid size-12 shrink-0 place-items-center border border-[var(--summary-line)] font-semibold text-xl">
          {form.name?.charAt(0).toUpperCase() || '?'}
        </div>
        <div className="min-w-0">
          <div className="font-display font-bold text-base break-words">{form.name}</div>
          <div className="text-sm text-[var(--summary-muted)] [overflow-wrap:anywhere]">{form.email}</div>
        </div>
      </div>

      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Herramientas de la cuenta">
        <Link className="btn-secondary" to="/partnerships">Vínculos</Link>
        <button className="btn-secondary" onClick={()=>open('Personalizar')}>Personalizar inicio</button>
        <Link className="btn-secondary" to="/transactions?quality=1">Calidad de datos</Link>
        <Link className="btn-secondary" to="/?export=1">Exportar datos</Link>
      </nav>
      {/* Tabs */}
      <div className="inline-flex border border-[var(--border2)]">
        {[['profile', ' Perfil'], ['password', ' Contraseña']].map(([v, l]) => (
          <button key={v} onClick={() => { setTab(v); clearMessages(); }}
            type="button" aria-pressed={tab === v} className={`min-h-11 px-4 text-sm font-semibold ${tab === v ? 'bg-[var(--rail-active)] text-[var(--rail-accent)]' : 'text-[var(--muted)] hover:text-[var(--text)]'}`}>
            {l}
          </button>
        ))}
      </div>

      {/* Alerts */}
      {error   && <div role="alert" className="bg-rose-500/10 border border-rose-500/30 text-rose-400 rounded-xl px-4 py-3 text-sm">{error}</div>}
      {success && <div role="status" className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 rounded-xl px-4 py-3 text-sm">{success}</div>}

      {/* Profile tab */}
      {tab === 'profile' && (
        <div className="card p-5">
          <h2 className="text-sm font-display font-bold text-[var(--text)] mb-4">Información Personal</h2>
          <form onSubmit={handleProfile} className="space-y-4">
            <div>
              <label className="label">Nombre</label>
              <input type="text" className="input" value={form.name}
                onChange={e => setForm(p => ({ ...p, name: e.target.value }))} required />
            </div>
            <div>
              <label className="label">Email</label>
              <input type="email" className="input" value={form.email}
                onChange={e => setForm(p => ({ ...p, email: e.target.value }))} required />
            </div>
            {form.email !== user.email && tab === 'profile' && <div><label className="label" htmlFor="confirm-email-password">Contraseña actual para cambiar el email</label><input id="confirm-email-password" type="password" autoComplete="current-password" className="input" value={form.currentPassword} onChange={e => setForm(p => ({ ...p, currentPassword: e.target.value }))} required /></div>}
            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? 'Guardando...' : 'Guardar cambios'}
            </button>
          </form>
        </div>
      )}

      {/* Password tab */}
      {tab === 'password' && (
        <div className="card p-5">
          <h2 className="text-sm font-display font-bold text-[var(--text)] mb-1">Cambiar Contraseña</h2>
          <p className="text-xs text-[var(--subtle)] mb-4">Se cerrarán las sesiones de los demás dispositivos.</p>
          <form onSubmit={handlePassword} className="space-y-4">
            <div>
              <label className="label">Contraseña actual</label>
              <input type="password" className="input" placeholder="••••••••"
                value={passForm.currentPassword}
                onChange={e => setPassForm(p => ({ ...p, currentPassword: e.target.value }))} required />
            </div>
            <div>
              <label className="label">Nueva contraseña</label>
              <input type="password" className="input" placeholder="Mínimo 10 caracteres"
                value={passForm.newPassword}
                onChange={e => setPassForm(p => ({ ...p, newPassword: e.target.value }))} required />
            </div>
            <div>
              <label className="label">Confirmar nueva contraseña</label>
              <input type="password" className="input" placeholder="Repetir contraseña"
                value={passForm.confirm}
                onChange={e => setPassForm(p => ({ ...p, confirm: e.target.value }))} required />
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? 'Cambiando...' : 'Cambiar contraseña'}
            </button>
          </form>
        </div>
      )}

      {/* Danger zone */}
      <div className="card p-5 border-rose-500/20">
        <h2 className="text-sm font-display font-bold text-expense mb-3">Zona de peligro</h2>
        <button onClick={async () => { try { await logout(); } catch { setError('No se pudo cerrar la sesión. Intentá nuevamente.'); } }}
          className="btn-danger w-full text-sm py-2.5">
          Cerrar sesión en todos los dispositivos
        </button>
      </div>
    </div>
  );
}
