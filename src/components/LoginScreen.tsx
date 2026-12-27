import { useState } from 'react';
import type { FormEvent } from 'react';
import { useAuth } from '../context/authContext';
import BrandMark from './BrandMark';

type Mode = 'login' | 'registro';

interface FieldErrors {
  email?: string;
  password?: string;
  confirmPassword?: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 6;

const COPY: Record<Mode, { title: string; lead: string; submit: string; busy: string }> = {
  login: {
    title: 'Inicia sesión',
    lead: 'Entra con tu correo y contraseña para ver tu CRM.',
    submit: 'Iniciar sesión',
    busy: 'Entrando…',
  },
  registro: {
    title: 'Crea tu cuenta',
    lead: 'Regístrate con tu correo. Tus contactos, conversaciones y oportunidades serán privados.',
    submit: 'Crear cuenta',
    busy: 'Creando cuenta…',
  },
};

/** Pantalla de acceso: inicio de sesión y registro con correo y contraseña. */
export default function LoginScreen() {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const copy = COPY[mode];

  function switchMode(next: Mode) {
    if (next === mode) return;
    setMode(next);
    setError(null);
    setNotice(null);
    setFieldErrors({});
    setPassword('');
    setConfirmPassword('');
  }

  function validate(): FieldErrors {
    const errors: FieldErrors = {};
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      errors.email = 'Escribe tu correo electrónico.';
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      errors.email = 'Escribe un correo válido, por ejemplo nombre@empresa.com.';
    }
    if (!password) {
      errors.password = 'Escribe tu contraseña.';
    } else if (mode === 'registro' && password.length < MIN_PASSWORD_LENGTH) {
      errors.password = `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
    }
    if (mode === 'registro' && password && confirmPassword !== password) {
      errors.confirmPassword = 'Las contraseñas no coinciden.';
    }
    return errors;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);

    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setSubmitting(true);
    if (mode === 'login') {
      const result = await signIn(email, password);
      // Si entra bien, la app cambia de pantalla sola (onAuthStateChange).
      if (!result.ok) {
        setSubmitting(false);
        setError(result.error);
      }
      return;
    }

    const result = await signUp(email, password);
    setSubmitting(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    if (result.needsEmailConfirmation) {
      setMode('login');
      setPassword('');
      setConfirmPassword('');
      setNotice(
        `Te enviamos un correo de confirmación a ${email.trim()}. Ábrelo y sigue el enlace para activar tu cuenta; después inicia sesión aquí. Si no lo ves, revisa la carpeta de spam.`,
      );
    }
  }

  return (
    <div className="auth-screen">
      <header className="auth-brand">
        <BrandMark />
        <span className="auth-brand__name">Nexo CRM</span>
      </header>
      <p className="auth-tagline">Contactos, conversaciones y oportunidades comerciales en un solo lugar.</p>

      <main className="card auth-card">
        <div className="auth-switcher" role="group" aria-label="Elige cómo entrar">
          <button
            type="button"
            aria-pressed={mode === 'login'}
            onClick={() => switchMode('login')}
          >
            Iniciar sesión
          </button>
          <button
            type="button"
            aria-pressed={mode === 'registro'}
            onClick={() => switchMode('registro')}
          >
            Crear cuenta
          </button>
        </div>

        <h1 className="auth-card__title">{copy.title}</h1>
        <p className="auth-card__lead">{copy.lead}</p>

        {notice && (
          <p className="auth-message auth-message--success" role="status">
            {notice}
          </p>
        )}
        {error && (
          <p className="auth-message auth-message--error" role="alert">
            {error}
          </p>
        )}

        <form className="auth-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
          <div className="field">
            <label htmlFor="auth-email">Correo electrónico</label>
            <input
              id="auth-email"
              className="input"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="nombre@empresa.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={fieldErrors.email ? true : undefined}
              aria-describedby={fieldErrors.email ? 'auth-email-error' : undefined}
              autoFocus
            />
            {fieldErrors.email && (
              <span id="auth-email-error" className="field__error">
                {fieldErrors.email}
              </span>
            )}
          </div>

          <div className="field">
            <label htmlFor="auth-password">Contraseña</label>
            <input
              id="auth-password"
              className="input"
              type={showPassword ? 'text' : 'password'}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={fieldErrors.password ? true : undefined}
              aria-describedby={
                fieldErrors.password
                  ? 'auth-password-error'
                  : mode === 'registro'
                    ? 'auth-password-hint'
                    : undefined
              }
            />
            {fieldErrors.password ? (
              <span id="auth-password-error" className="field__error">
                {fieldErrors.password}
              </span>
            ) : (
              mode === 'registro' && (
                <span id="auth-password-hint" className="field__hint">
                  Mínimo {MIN_PASSWORD_LENGTH} caracteres.
                </span>
              )
            )}
          </div>

          {mode === 'registro' && (
            <div className="field">
              <label htmlFor="auth-confirm-password">Confirma la contraseña</label>
              <input
                id="auth-confirm-password"
                className="input"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                aria-invalid={fieldErrors.confirmPassword ? true : undefined}
                aria-describedby={
                  fieldErrors.confirmPassword ? 'auth-confirm-password-error' : undefined
                }
              />
              {fieldErrors.confirmPassword && (
                <span id="auth-confirm-password-error" className="field__error">
                  {fieldErrors.confirmPassword}
                </span>
              )}
            </div>
          )}

          <label className="auth-check" htmlFor="auth-show-password">
            <input
              id="auth-show-password"
              type="checkbox"
              checked={showPassword}
              onChange={(event) => setShowPassword(event.target.checked)}
            />
            Mostrar contraseña
          </label>

          <button type="submit" className="btn btn-primary auth-submit" disabled={submitting}>
            {submitting ? copy.busy : copy.submit}
          </button>
        </form>

        <p className="auth-switch">
          {mode === 'login' ? '¿Aún no tienes cuenta?' : '¿Ya tienes cuenta?'}{' '}
          <button
            type="button"
            className="auth-link"
            onClick={() => switchMode(mode === 'login' ? 'registro' : 'login')}
          >
            {mode === 'login' ? 'Crear cuenta' : 'Iniciar sesión'}
          </button>
        </p>
      </main>

      <p className="auth-foot">
        Tus datos se guardan en la nube y solo tú puedes verlos con tu sesión iniciada.
      </p>
    </div>
  );
}
