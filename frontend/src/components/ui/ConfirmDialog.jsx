import { useState } from 'react';
import Icon from './Icon';
import Modal from './Modal';

export default function ConfirmDialog({ title, children, onClose, onConfirm, icon = 'trash' }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  const confirm = async () => {
    setPending(true);
    setError('');
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'No se pudo completar la acción.');
      setPending(false);
    }
  };

  return <Modal open title={title} size="sm" flush onClose={() => { if (!pending) onClose(); }}
    footer={<div className="flex flex-wrap justify-end gap-2 px-4 py-3">
      <button type="button" disabled={pending} onClick={onClose} className="btn-secondary">Volver</button>
      <button type="button" disabled={pending} onClick={confirm} className="btn-danger inline-flex items-center gap-2">
        <Icon name={icon} size={16} /> {pending ? 'Procesando…' : title}
      </button>
    </div>}>
    <div className="space-y-2 p-4 text-sm text-[var(--muted)]">
      {children}
      {error && <p role="alert" className="text-expense">{error}</p>}
    </div>
  </Modal>;
}
