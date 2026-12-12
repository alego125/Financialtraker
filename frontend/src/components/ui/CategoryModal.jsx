import { useState, useEffect, useId } from 'react';
import api from '../../services/api';
import Modal from './Modal';

const PRESET_COLORS = [
  '#10b981', '#06b6d4', '#8b5cf6', '#f59e0b',
  '#ef4444', '#f97316', '#ec4899', '#14b8a6',
  '#3b82f6', '#a78bfa', '#f43f5e', '#84cc16',
];

const defaultForm = { name: '', type: 'EXPENSE', color: '#7c3aed' };

export default function CategoryModal({ open, onClose, onSaved, category }) {
  const formId = useId();
  const [form, setForm] = useState(defaultForm);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (category) {
      setForm({ name: category.name, type: category.type, color: category.color });
    } else {
      setForm(defaultForm);
    }
    setError('');
  }, [category, open]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return setError('Nombre requerido');
    setError('');
    setLoading(true);
    try {
      if (category) {
        await api.put(`/categories/${category.id}`, form);
      } else {
        await api.post('/categories', form);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || 'Error al guardar');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={category ? 'Editar Categoría' : 'Nueva Categoría'} size="sm" flush footer={<div className="flex flex-wrap justify-end gap-2 px-4 py-3">
        <button type="button" onClick={onClose} className="btn-secondary">Cancelar</button>
        <button type="submit" form={formId} disabled={loading} className="btn-primary">{loading ? 'Guardando...' : category ? 'Actualizar' : 'Crear'}</button>
      </div>}>
      <form id={formId} onSubmit={handleSubmit} className="space-y-4 p-4">
        {error && <p role="alert" className="text-sm text-expense">{error}</p>}
        <div>
          <label className="label" htmlFor={`${formId}-name`}>Nombre</label>
          <input id={`${formId}-name`} type="text" className="input" placeholder="Ej: Supermercado" value={form.name}
            onChange={e => setForm(p => ({ ...p, name: e.target.value }))} required />
        </div>

        <div>
          <label className="label">Tipo</label>
          <div role="group" aria-label="Tipo de categoría" className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2">
            {['INCOME', 'EXPENSE'].map(t => (
              <button key={t} type="button" aria-pressed={form.type === t} onClick={() => setForm(p => ({ ...p, type: t }))}
                className={`min-h-11 text-sm font-semibold border ${
                  form.type === t
                    ? t === 'INCOME' ? 'bg-income/20 border-income/40 text-income' : 'bg-expense/20 border-expense/40 text-expense'
                    : 'bg-surface3 border-[var(--border2)] text-[var(--muted)]'
                }`}>
                {t === 'INCOME' ? '↑ Ingreso' : '↓ Gasto'}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="label">Color</label>
          <div className="flex flex-wrap gap-2 mb-2">
            {PRESET_COLORS.map(c => (
              <button key={c} type="button" aria-label={`Color ${c}`} aria-pressed={form.color === c} onClick={() => setForm(p => ({ ...p, color: c }))}
                className={`size-9 border-2 ${form.color === c ? 'border-white scale-110' : 'border-transparent hover:scale-105'}`}
                style={{ backgroundColor: c, outline: form.color === c ? '2px solid var(--focus-ring)' : undefined }} />
            ))}
          </div>
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg border border-[var(--border2)]" style={{ backgroundColor: form.color }} />
            <input type="color" aria-label="Color personalizado" className="w-full h-9 rounded-lg bg-surface3 border border-[var(--border2)] cursor-pointer px-1"
              value={form.color} onChange={e => setForm(p => ({ ...p, color: e.target.value }))} />
          </div>
        </div>

      </form>
    </Modal>
  );
}
