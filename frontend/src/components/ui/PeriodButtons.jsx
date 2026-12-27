import Icon from './Icon';

const periods = [
  ['month', 'Mes', 'calendar'],
  ['year', 'Año', 'layers'],
  ['range', 'Rango', 'transactions'],
];

export default function PeriodButtons({ value, onChange }) {
  return (
    <div className="period-switch" role="group" aria-label="Período">
      {periods.map(([id, label, icon]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>
          <Icon name={icon} size={16} /> {label}
        </button>
      ))}
    </div>
  );
}
