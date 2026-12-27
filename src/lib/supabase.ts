import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Cliente único de Supabase para el frontend.
 *
 * Usa SOLO la llave publicable: los permisos reales los imponen las políticas
 * RLS de la base de datos (cada usuario autenticado ve únicamente sus filas).
 * Si faltan las variables de entorno, la app muestra una pantalla de
 * configuración en lugar de fallar (ver ConfigErrorScreen).
 */

export const SUPABASE_ENV_VARS = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY'] as const;
export type SupabaseEnvVar = (typeof SUPABASE_ENV_VARS)[number];

export type SupabaseConfig =
  | { ok: true; client: SupabaseClient }
  | { ok: false; missing: SupabaseEnvVar[]; invalid: SupabaseEnvVar[] };

/** Valores de ejemplo de `.env.example` que no deben tratarse como reales. */
const PLACEHOLDER_MARKERS = ['tu-proyecto', 'tu_clave', 'tu-clave'];

function readEnv(value: string | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

function isPlaceholder(value: string): boolean {
  const normalized = value.toLowerCase();
  return PLACEHOLDER_MARKERS.some((marker) => normalized.includes(marker));
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

function createSupabaseConfig(): SupabaseConfig {
  const url = readEnv(import.meta.env.VITE_SUPABASE_URL);
  const key = readEnv(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);

  const missing: SupabaseEnvVar[] = [];
  const invalid: SupabaseEnvVar[] = [];

  if (!url || isPlaceholder(url)) missing.push('VITE_SUPABASE_URL');
  else if (!isHttpUrl(url)) invalid.push('VITE_SUPABASE_URL');

  if (!key || isPlaceholder(key)) missing.push('VITE_SUPABASE_PUBLISHABLE_KEY');

  if (missing.length > 0 || invalid.length > 0) {
    return { ok: false, missing, invalid };
  }

  try {
    const client = createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
    return { ok: true, client };
  } catch (error) {
    console.error('No se pudo crear el cliente de Supabase:', error);
    return { ok: false, missing: [], invalid: ['VITE_SUPABASE_URL'] };
  }
}

export const supabaseConfig: SupabaseConfig = createSupabaseConfig();

/**
 * Devuelve el cliente configurado. Solo se llama desde componentes que se
 * renderizan después de comprobar `supabaseConfig.ok`.
 */
export function getSupabase(): SupabaseClient {
  if (!supabaseConfig.ok) {
    throw new Error('Supabase no está configurado: faltan VITE_SUPABASE_URL o VITE_SUPABASE_PUBLISHABLE_KEY.');
  }
  return supabaseConfig.client;
}
