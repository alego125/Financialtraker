import { Link } from 'react-router-dom';
import AuthLayout from '../components/layout/AuthLayout';
import Icon from '../components/ui/Icon';

const admin = 'alejandro.gomez969@gmail.com';
const subject = encodeURIComponent('Recuperación de contraseña de FinTrack');
const body = encodeURIComponent('Hola, necesito restablecer la contraseña de mi cuenta de FinTrack. Mi correo registrado es ');

export default function ForgotPasswordPage() {
  return <AuthLayout title="Recuperá tu cuenta" subtitle="La recuperación es manual. Escribile al administrador desde el correo con el que te registraste.">
    <div className="auth-contact">
      <strong>{admin}</strong>
      <p>Indicá tu nombre y pedí que restablezcan tu acceso. Nunca envíes tu contraseña.</p>
    </div>
    <a className="auth-primary" href={`mailto:${admin}?subject=${subject}&body=${body}`}>
      <Icon name="mail" size={19} />Redactar correo
    </a>
    <p className="auth-switch"><Link to="/login">Volver al inicio de sesión</Link></p>
  </AuthLayout>;
}
