/**
 * Traduce los errores de Supabase Auth a mensajes claros en español.
 * Los códigos vienen de `ErrorCode` en @supabase/auth-js.
 */

const MESSAGES_BY_CODE: Record<string, string> = {
  invalid_credentials: 'Correo o contraseña incorrectos.',
  email_not_confirmed:
    'Tu correo todavía no está confirmado. Abre el enlace que te enviamos (revisa también la carpeta de spam) y vuelve a intentarlo.',
  user_already_exists: 'Ya existe una cuenta con este correo. Inicia sesión.',
  email_exists: 'Ya existe una cuenta con este correo. Inicia sesión.',
  weak_password:
    'La contraseña es demasiado débil. Usa al menos 6 caracteres y combina letras y números.',
  over_email_send_rate_limit:
    'Se enviaron demasiados correos en poco tiempo. Espera unos minutos e inténtalo de nuevo.',
  over_request_rate_limit: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.',
  signup_disabled: 'El registro de cuentas nuevas está deshabilitado en este proyecto.',
  email_provider_disabled: 'El acceso con correo y contraseña está deshabilitado en este proyecto.',
  email_address_invalid: 'El correo electrónico no es válido.',
  email_address_not_authorized: 'Este correo no está autorizado para registrarse.',
  validation_failed: 'Revisa el correo y la contraseña e inténtalo de nuevo.',
  user_banned: 'Esta cuenta está bloqueada. Contacta al administrador.',
  session_expired: 'Tu sesión expiró. Vuelve a iniciar sesión.',
  session_not_found: 'Tu sesión ya no es válida. Vuelve a iniciar sesión.',
  request_timeout: 'El servidor tardó demasiado en responder. Inténtalo de nuevo.',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isNetworkFailure(error: unknown): boolean {
  if (!isRecord(error)) return false;
  if (error.name === 'AuthRetryableFetchError') return true;
  const message = String(error.message ?? '').toLowerCase();
  return (
    message.includes('failed to fetch') ||
    message.includes('networkerror') ||
    message.includes('load failed') ||
    message.includes('network request failed')
  );
}

export function describeAuthError(error: unknown, fallback: string): string {
  if (isNetworkFailure(error)) {
    return 'No se pudo conectar con el servidor. Revisa tu conexión a internet e inténtalo de nuevo.';
  }
  if (isRecord(error)) {
    const code = typeof error.code === 'string' ? error.code : '';
    if (code && MESSAGES_BY_CODE[code]) return MESSAGES_BY_CODE[code];
    if (error.status === 429) return MESSAGES_BY_CODE.over_request_rate_limit;
    const message = String(error.message ?? '').toLowerCase();
    if (message.includes('invalid login credentials')) return MESSAGES_BY_CODE.invalid_credentials;
    if (message.includes('email not confirmed')) return MESSAGES_BY_CODE.email_not_confirmed;
    if (message.includes('already registered')) return MESSAGES_BY_CODE.user_already_exists;
    if (message.includes('password should be')) return MESSAGES_BY_CODE.weak_password;
  }
  return fallback;
}
