import { useRef, useState } from 'react';
import Icon from '../ui/Icon';

export default function DismissibleNotice({ label, dismiss, children }) {
  const gesture = useRef(null);
  const dragged = useRef(false);
  const [offset, setOffset] = useState(0);
  function start(e) {
    if (!e.isPrimary || e.button !== 0) return;
    dragged.current = false;
    gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY,
      threshold: Math.min(116, e.currentTarget.clientWidth * .32) };
    e.target.closest('button')?.setPointerCapture(e.pointerId);
  }
  function move(e) {
    const g = gesture.current;
    if (g?.id !== e.pointerId) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (!dragged.current) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
      if (Math.abs(dy) >= Math.abs(dx)) {
        gesture.current = null;
        return;
      }
      dragged.current = true;
    }
    setOffset(dx);
  }
  function finish(e) {
    const g = gesture.current;
    if (g?.id !== e.pointerId) return;
    gesture.current = null;
    setOffset(0);
    if (e.type === 'pointerup' && dragged.current && Math.abs(e.clientX - g.x) >= g.threshold) dismiss();
  }
  return <li className="notice-slide">
    {offset !== 0 && <span aria-hidden="true" className="notice-reveal"
      data-ready={Math.abs(offset) >= gesture.current?.threshold}
      style={{ justifyContent: offset > 0 ? 'start' : 'end' }}>Eliminar</span>}
    <div className="notice-face" style={{ transform: 'translateX(' + offset + 'px)' }}
      onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}
      onLostPointerCapture={finish}
      onClickCapture={e => {
        if (dragged.current && e.detail) { e.preventDefault(); e.stopPropagation(); }
      }}>
      {children}
      <button type="button" className="notice-remove" aria-label={'Eliminar aviso de ' + label}
        title="Eliminar aviso" onClick={dismiss}><Icon name="close" size={18} /></button>
    </div>
  </li>;
}
