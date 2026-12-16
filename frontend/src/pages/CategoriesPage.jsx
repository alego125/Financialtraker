import LoadingIndicator from '../components/ui/LoadingIndicator';
import Icon from '../components/ui/Icon';
import RowActions from '../components/ui/RowActions';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { useState, useEffect } from 'react';
import api from '../services/api';
import CategoryModal from '../components/ui/CategoryModal';

export default function CategoriesPage() {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading]       = useState(true);
  const [modal, setModal]           = useState({ open:false, cat:null });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState('');

  const fetch = async () => {
    setLoading(true);
    try { const { data } = await api.get('/categories'); setCategories(data); }
    catch(err) { setDeleteError(err.response?.data?.error || 'No se pudieron cargar las categorías'); }
    finally { setLoading(false); }
  };
  useEffect(() => { fetch(); }, []);

  const income  = categories.filter(c => c.type === 'INCOME');
  const expense = categories.filter(c => c.type === 'EXPENSE');

  const renderGroup = (title, items) => (
    <section className="card min-w-0" aria-label={title}>
      <header className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3">
        <h2 className="text-lg">{title}</h2><span className="text-xs text-[var(--muted)]">{items.length}</span>
      </header>
      {items.length ? <ul className="divide-y divide-[var(--border)]">
        {items.map(cat => <li key={cat.id} className="flex items-start justify-between gap-2 px-3 py-2 sm:px-4">
          <div className="flex min-w-0 gap-2 pt-1">
            <span className="mt-1.5 size-3 shrink-0 border border-[var(--border)]" style={{ backgroundColor: cat.color }} aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-sm font-semibold">{cat.name}</div>
              <div className="text-xs text-[var(--muted)]">{cat._count?.transactions ?? 0} movimientos{cat.hasBudget && ' · Con presupuesto'}</div>
            </div>
          </div>
          <RowActions name="category-actions" actions={[
            { label: 'Editar categoría', icon: 'edit', action: () => setModal({ open: true, cat }) },
            ...(cat._count?.transactions || cat.hasBudget ? [] : [
              { label: 'Eliminar categoría', icon: 'trash', danger: true, action: () => setDeleteTarget(cat) },
            ]),
          ]} />
        </li>)}
      </ul> : <p className="p-4 text-sm text-[var(--muted)]">Sin categorías</p>}
    </section>
  );

  return (
    <div className="min-w-0 max-w-full [overflow-wrap:anywhere] p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-[var(--text)]">Categorías</h1>
          <p className="text-[var(--muted)] text-sm mt-0.5">{categories.some(c => c.shared) ? 'Compartís estas categorías con tu pareja. Los cambios y el conteo de movimientos incluyen a ambos.' : 'Organizá tus ingresos y gastos'}</p>
        </div>
        <button onClick={() => setModal({ open:true, cat:null })} className="btn-primary text-sm py-2 px-4"><Icon name="plus" size={16} /> Nueva categoría</button>
      </div>
      {categories.some(c => c._count?.transactions || c.hasBudget) && (
        <p className="text-xs text-[var(--muted)]">Solo se pueden eliminar categorías sin movimientos ni presupuestos.</p>
      )}
      {deleteError && <div className="bg-rose-500/10 border border-rose-500/30 text-rose-400 rounded-xl px-4 py-3 text-sm">{deleteError}</div>}
      {loading ? <LoadingIndicator variant="page" label="Cargando categorías…" /> : (
        <>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            {renderGroup('Ingresos', income)}
            {renderGroup('Gastos', expense)}
          </div>
        </>
      )}
      {deleteTarget && <ConfirmDialog title="Eliminar categoría" onClose={() => setDeleteTarget(null)} onConfirm={async () => {
        await api.delete(`/categories/${deleteTarget.id}`);
        fetch();
      }}>¿Querés eliminar la categoría <strong>{deleteTarget.name}</strong>{deleteTarget.shared && ' para ambos'}?</ConfirmDialog>}
      <CategoryModal open={modal.open} category={modal.cat}
        onClose={() => setModal({ open:false, cat:null })} onSaved={fetch} />
    </div>
  );
}