import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { describeAuthError } from '../lib/authErrors';
import { getSupabase } from '../lib/supabase';
import { AuthContext } from './authContext';
import type { AuthContextValue, AuthResult, AuthStatus, SignUpResult } from './authContext';

/** URL a la que vuelve el enlace de confirmación del correo (sin hash ni query). */
function currentAppUrl(): string {
  return `${window.location.origin}${window.location.pathname}`;
}

/**
 * Mantiene la sesión de Supabase Auth: la lee al iniciar (getSession) y se
 * suscribe a los cambios (inicio/cierre de sesión, renovación del token).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');

  useEffect(() => {
    const client = getSupabase();
    let active = true;

    client.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          console.error('No se pudo leer la sesión guardada:', error);
        }
        setSession(data.session ?? null);
        setStatus('ready');
      })
      .catch((error: unknown) => {
        if (!active) return;
        console.error('No se pudo leer la sesión guardada:', error);
        setSession(null);
        setStatus('ready');
      });

    // Importante: no llamar otras funciones de Supabase dentro de este callback.
    const { data } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      setStatus('ready');
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  async function signIn(email: string, password: string): Promise<AuthResult> {
    try {
      const { error } = await getSupabase().auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        return { ok: false, error: describeAuthError(error, 'No se pudo iniciar sesión. Inténtalo de nuevo.') };
      }
      return { ok: true };
    } catch (error) {
      return { ok: false, error: describeAuthError(error, 'No se pudo iniciar sesión. Inténtalo de nuevo.') };
    }
  }

  async function signUp(email: string, password: string): Promise<SignUpResult> {
    const fallback = 'No se pudo crear la cuenta. Inténtalo de nuevo.';
    try {
      const { data, error } = await getSupabase().auth.signUp({
        email: email.trim(),
        password,
        options: { emailRedirectTo: currentAppUrl() },
      });
      if (error) {
        return { ok: false, error: describeAuthError(error, fallback) };
      }
      if (data.session) {
        return { ok: true, needsEmailConfirmation: false };
      }
      // Con confirmación de correo activa, Supabase responde sin sesión y sin
      // identidades cuando el correo ya estaba registrado.
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        return {
          ok: false,
          error: 'Ya existe una cuenta con este correo. Inicia sesión con tu contraseña.',
        };
      }
      return { ok: true, needsEmailConfirmation: true };
    } catch (error) {
      return { ok: false, error: describeAuthError(error, fallback) };
    }
  }

  async function signOut(): Promise<AuthResult> {
    try {
      const { error } = await getSupabase().auth.signOut({ scope: 'local' });
      if (error) {
        return { ok: false, error: describeAuthError(error, 'No se pudo cerrar la sesión. Inténtalo de nuevo.') };
      }
      return { ok: true };
    } catch (error) {
      return { ok: false, error: describeAuthError(error, 'No se pudo cerrar la sesión. Inténtalo de nuevo.') };
    }
  }

  const value: AuthContextValue = {
    status,
    session,
    user: session?.user ?? null,
    signIn,
    signUp,
    signOut,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
