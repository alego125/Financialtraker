import './loading-status.css';

export default function LoadingStatus({ children, variant = 'panel' }) {
  return (
    <div role="status" className={`sakura-load sakura-load--${variant}`}>
      <svg viewBox="-32 -32 64 64" aria-hidden="true" width="52" height="52">
        {[0, 72, 144, 216, 288].map((angle, i) => (
          <g key={angle} transform={`rotate(${angle})`}>
            <path d="M0 -5 C-7 -8 -15 -22 -4 -29 L0 -25 L4 -29 C15 -22 7 -8 0 -5Z"
              style={{ animationDelay: `${i * 240 - 1200}ms` }} />
          </g>
        ))}
        <circle r="3" />
      </svg>
      <span>{children}</span>
    </div>
  );
}
