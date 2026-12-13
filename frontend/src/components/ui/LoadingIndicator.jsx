import './loading-indicator.css';

const pulse = 'M42 108h29l17-45 22 67 17-37h23';

export default function LoadingIndicator({ label = 'Cargando…', variant = 'block' }) {
  return (
    <span className={`loading-indicator loading-indicator--${variant}`} role="status">
      <svg className="loading-indicator__mark" viewBox="34 54 124 85" fill="none" aria-hidden="true" focusable="false">
        <path d={pulse} className="loading-indicator__baseline" />
        <path d={pulse} className="loading-indicator__trace" pathLength="100" />
      </svg>
      <span className="sr-only">{label}</span>
    </span>
  );
}
