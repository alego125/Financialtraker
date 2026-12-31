import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import AuthLayout from '../components/layout/AuthLayout';
import Icon from '../components/ui/Icon';

function Field({ name, label, icon, type, placeholder, autoComplete, recovery }) {
  const [visible, setVisible] = useState(false);
  return <div>
    <div className="auth-label">
      <label htmlFor={name}>{label}</label>
      {recovery && <Link to="/forgot-password">¿Olvidaste tu contraseña?</Link>}
    </div>
    <div className="auth-input">
      <Icon name={icon} size={19} />
      <input id={name} name={name} autoComplete={autoComplete} required
        type={visible ? 'text' : type} placeholder={placeholder}
        maxLength={name === 'name' ? 120 : undefined}
        minLength={autoComplete === 'new-password' ? 10 : undefined} />
      {type === 'password' && <button type="button" onClick={() => setVisible(!visible)}
        aria-label={(visible ? 'Ocultar ' : 'Mostrar ') + label.toLowerCase()}>
        <Icon name={visible ? 'eye-off' : 'eye'} size={19} />
      </button>}
    </div>
  </div>;
}

export default function LoginPage({ signup = false }) {
  const { login, register, sessionError } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const handleSubmit = async event => {
    event.preventDefault();
    if (busy) return;
    const { email, password, name, confirm } = Object.fromEntries(new FormData(event.currentTarget));
    if (signup) {
      if (!name.trim()) return setError('Ingresá tu nombre.');
      if (password !== confirm) return setError('Las contraseñas no coinciden.');
      if (new TextEncoder().encode(password).length > 72) return setError('La contraseña supera el máximo de 72 bytes.');
    }
    setBusy(true);
    try {
      if (signup) await register(name.trim(), email.trim(), password);
      else await login(email.trim(), password);
    } catch (err) {
      const data = err.response?.data;
      setError(data?.error || data?.errors?.[0]?.msg || 'No pudimos conectar con FinTrack. Volvé a intentar en unos minutos.');
      setBusy(false);
    }
  };

  return <AuthLayout title={signup ? 'Creá tu cuenta' : 'Bienvenido de nuevo'}
    subtitle={signup ? 'Empezá a organizar tus finanzas con FinTrack.' : 'Ingresá a tu cuenta para continuar.'}>
    <form className="auth-form" onSubmit={handleSubmit} onInput={() => setError('')}>
      {(error || sessionError) && <p className="auth-error" role="alert">{error || sessionError}</p>}
      {signup && <Field name="name" icon="user" label="Nombre" autoComplete="name" type="text" placeholder="Tu nombre" />}
      <Field name="email" icon="mail" label="Correo electrónico" autoComplete="username" type="email" placeholder="tu@email.com" />
      <Field name="password" icon="lock" label="Contraseña" type="password" recovery={!signup}
        autoComplete={signup ? 'new-password' : 'current-password'} placeholder={signup ? 'Mínimo 10 caracteres' : 'Tu contraseña'} />
      {signup && <Field name="confirm" icon="lock" label="Confirmar contraseña" type="password" autoComplete="new-password" placeholder="Repetí tu contraseña" />}
      <button className="auth-primary" disabled={busy}>
        {signup ? (busy ? 'Creando cuenta…' : 'Crear cuenta') : (busy ? 'Ingresando…' : 'Iniciar sesión')}
        <Icon name="arrow" size={19} />
      </button>
    </form>
    {!signup && <>
      <div className="auth-divider">o</div>
      <Link className="auth-demo" to="/demo"><Icon name="play" size={20} />Explorar demo</Link>
    </>}
    <p className="auth-switch">{signup
      ? <>¿Ya tenés cuenta? <Link to="/login">Iniciá sesión</Link></>
      : <>¿No tenés cuenta? <Link to="/register">Registrate</Link></>}</p>
  </AuthLayout>;
}
