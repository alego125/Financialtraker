import Icon from './Icon';

export default function RowActions({ name, actions }) {
  const close = (details) => {
    details.open = false;
    details.querySelector('summary')?.focus();
  };
  const select = (event, action) => {
    close(event.currentTarget.closest('details'));
    action();
  };
  return (
    <details name={name} className="relative ml-auto w-fit text-left"
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}
      onKeyDown={event => {
        if (event.key !== 'Escape' || !event.currentTarget.open) return;
        event.preventDefault();
        event.stopPropagation();
        close(event.currentTarget);
      }}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 whitespace-nowrap border border-[var(--field-border)] px-2 text-xs hover:bg-surface3 [&::-webkit-details-marker]:hidden">
        <Icon name="more" size={16} /> Acciones
      </summary>
      <div className="mt-1 min-w-40 border border-[var(--text)] bg-surface2 md:absolute md:right-0 md:top-full md:z-20 md:shadow-[var(--card-shadow2)]">
        {actions.map(({ label, icon, action, danger }, index) => (
          <button type="button" key={label}
            className={`flex min-h-11 w-full items-center gap-2 px-3 text-left text-xs hover:bg-surface3 ${index ? 'border-t border-[var(--border)]' : ''} ${danger ? 'text-expense' : ''}`}
            onClick={event => select(event, action)}>
            <Icon name={icon} size={16} /> {label}
          </button>
        ))}
      </div>
    </details>
  );
}
