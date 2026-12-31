import { useState, useEffect } from 'react';
import { useAuth } from '../hooks/useAuth';
import api from '../services/api';

export default function ProfilePage() {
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
    } catch (err) { setError(err.response?.data?.error || err.response?.data?.errors?.[0]?.msg || 'Error al actualizar'); }
    finally { setLoading(false); }
  };

  const handlePassword = async (e) => {
    e.preventDefault(); clearMessages();
    if (passForm.newPassword !== passForm.confirm) return setError('Las contraseñas no coinciden');
    if (new TextEncoder().encode(passForm.newPassword).length > 72) return setError('La contraseña supera el máximo de 72 bytes.');
    if (passForm.newPassword.length < 10) return setError('Mínimo 10 caracteres');
    setLoading(true);
    try {
      const { data } = await api.put('/auth/profile', { currentPassword: passForm.currentPassword, newPassword: passForm.newPassword });
      updateUser(data.user);
      setSuccess('Contraseña cambiada. Las demás sesiones fueron cerradas.');
      setPassForm({ currentPassword: '', newPassword: '', confirm: '' });

    } catch (err) { setError(err.response?.data?.error || err.response?.data?.errors?.[0]?.msg || 'Error al cambiar contraseña'); }
    finally { setLoading(false); }
  };

  return (
    <div className="min-w-0 [overflow-wrap:anywhere] p-4 sm:p-6 lg:p-8 max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-display font-bold text-[var(--text)]">Mi Cuenta</h1>
        <p className="text-[var(--muted)] text-sm mt-0.5">Gestioná tu información personal</p>
      </div>

      {/* Avatar card */}
      <div className="card p-5 flex items-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-accent/20 border border-accent/30 flex items-center justify-center text-accent-light font-display font-bold text-2xl flex-shrink-0">
          {form.name?.charAt(0).toUpperCase() || '?'}
        </div>
        <div className="min-w-0">
          <div className="font-display font-bold text-[var(--text)] text-base truncate">{form.name}</div>
          <div className="text-[var(--muted)] text-sm font-mono truncate">{form.email}</div>
          <div className="text-xs text-[var(--subtle)] mt-0.5">Miembro de FinancialTracker</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-surface3 p-1 rounded-xl border border-[var(--border)]">
        {[['profile', ' Perfil'], ['password', ' Contraseña']].map(([v, l]) => (
          <button key={v} onClick={() => { setTab(v); clearMessages(); }}
            className={`flex-1 py-2 rounded-lg text-sm font-display font-semibold transition-all ${tab === v ? 'bg-accent text-[var(--on-primary)]' : 'text-[var(--muted)] hover:text-[var(--text)]'}`}>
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
              <label className="label" htmlFor="profile-name">Nombre</label>
              <input id="profile-name" type="text" className="input" value={form.name}
                onChange={e => setForm(p => ({ ...p, name: e.target.value }))} required />
            </div>
            <div>
              <label className="label" htmlFor="profile-email">Email</label>
              <input id="profile-email" type="email" className="input" value={form.email}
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
              <label className="label" htmlFor="profile-current">Contraseña actual</label>
              <input id="profile-current" type="password" className="input" placeholder="••••••••"
                value={passForm.currentPassword}
                onChange={e => setPassForm(p => ({ ...p, currentPassword: e.target.value }))} required />
            </div>
            <div>
              <label className="label" htmlFor="profile-new">Nueva contraseña</label>
              <input id="profile-new" type="password" className="input" placeholder="Mínimo 10 caracteres"
                value={passForm.newPassword}
                onChange={e => setPassForm(p => ({ ...p, newPassword: e.target.value }))} required />
            </div>
            <div>
              <label className="label" htmlFor="profile-confirm">Confirmar nueva contraseña</label>
              <input id="profile-confirm" type="password" className="input" placeholder="Repetir contraseña"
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
        <h2 className="text-sm font-display font-bold text-rose-400 mb-3">Zona de peligro</h2>
        <button onClick={async () => { try { await logout(); } catch { setError('No se pudo cerrar la sesión. Intentá nuevamente.'); } }}
          className="btn-danger w-full text-sm py-2.5">
          Cerrar sesión en todos los dispositivos
        </button>
      </div>
    </div>
  );
}
