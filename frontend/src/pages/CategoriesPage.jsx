import LoadingStatus from '../components/ui/LoadingStatus';
import { useState, useEffect } from 'react';
import api from '../services/api';
import CategoryModal from '../components/ui/CategoryModal';

export default function CategoriesPage() {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading]       = useState(true);
  const [modal, setModal]           = useState({ open:false, cat:null });
  const [deleteError, setDeleteError] = useState('');

  const fetch = async () => {
    setLoading(true);
    try { const { data } = await api.get('/categories'); setCategories(data); }
    catch(err) { setDeleteError(err.response?.data?.error || 'No se pudieron cargar las categorías'); }
    finally { setLoading(false); }
  };
  useEffect(() => { fetch(); }, []);

  const handleDelete = async (cat) => {
    setDeleteError('');
    if (!confirm(`¿Eliminar "${cat.name}"?`)) return;
    try { await api.delete(`/categories/${cat.id}`); fetch(); }
    catch(err) { setDeleteError(err.response?.data?.error || 'Error al eliminar'); }
  };

  const income  = categories.filter(c => c.type === 'INCOME');
  const expense = categories.filter(c => c.type === 'EXPENSE');

  const Group = ({ title, items, dot }) => (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <div className={`w-2 h-5 rounded-full ${dot}`} />
        <h2 className="text-sm font-display font-bold text-[var(--text)]">{title}</h2>
        <span className="text-xs font-mono text-[var(--subtle)] bg-surface3 px-2 py-0.5 rounded-full">{items.length}</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
        {items.map(cat => (
          <div key={cat.id} className="card p-3 border-[var(--border)] hover:border-[var(--border2)] transition-all group">
            <div className="flex items-center gap-2 mb-3">
              <div className="w-8 h-8 rounded-xl flex items-center justify-center text-sm font-bold flex-shrink-0"
                style={{ backgroundColor: cat.color+'33', border:`1px solid ${cat.color}66`, color: cat.color }}>
                {cat.name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-display font-semibold text-[var(--text)] truncate">{cat.name}</div>
                <div className="text-xs text-[var(--subtle)] font-mono">{cat._count?.transactions || 0} tx</div>
              </div>
            </div>
            <div className="flex gap-1.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
              <button onClick={() => setModal({ open:true, cat })} className="flex-1 py-1 text-xs btn-secondary">Editar</button>
              <button onClick={() => handleDelete(cat)} className="flex-1 py-1 text-xs btn-danger">Eliminar</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="min-w-0 max-w-full [overflow-wrap:anywhere] p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-[var(--text)]">Categorías</h1>
          <p className="text-[var(--muted)] text-sm mt-0.5">Organizá tus ingresos y gastos</p>
        </div>
        <button onClick={() => setModal({ open:true, cat:null })} className="btn-primary text-sm py-2 px-4">+ Nueva</button>
      </div>
      {deleteError && <div className="bg-rose-500/10 border border-rose-500/30 text-rose-400 rounded-xl px-4 py-3 text-sm">{deleteError}</div>}
      {loading ? <LoadingStatus>Cargando categorías…</LoadingStatus> : (
        <>
          <Group title="Ingresos"  items={income}  dot="bg-income" />
          <Group title="Gastos"    items={expense} dot="bg-expense" />
        </>
      )}
      <CategoryModal open={modal.open} category={modal.cat}
        onClose={() => setModal({ open:false, cat:null })} onSaved={fetch} />
    </div>
  );
}