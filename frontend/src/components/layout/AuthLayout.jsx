import { Link } from 'react-router-dom';
import Icon from '../ui/Icon';
import useTheme from '../../hooks/useTheme';
import './auth.css';

export default function AuthLayout({ title, subtitle, children }) {
  const [dark, toggleTheme] = useTheme();
  return <main className="auth">
    <div className="auth-landscape">
      <Link to="/login" className="auth-brand"><img src="/pulso.svg" alt="" />FinTrack</Link>
      <p>Tus finanzas,<br /><em>en perspectiva.</em></p>
    </div>
    <button className="auth-theme" onClick={toggleTheme} type="button"
      aria-label={dark ? 'Activar tema claro' : 'Activar tema oscuro'}>
      <Icon name={dark ? 'sun' : 'moon'} />
    </button>
    <section className="auth-content">
      <h1>{title}</h1>
      <p>{subtitle}</p>
      {children}
    </section>
  </main>;
}
