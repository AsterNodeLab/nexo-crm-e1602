/// <reference types="vite/client" />

/**
 * Variables de entorno que Vite expone al frontend (solo las que empiezan con
 * `VITE_`). Se definen en `.env.local` (desarrollo) o en las variables de
 * entorno del proyecto en Vercel (producción).
 */
interface ImportMetaEnv {
  /** URL del proyecto de Supabase, por ejemplo https://xxxx.supabase.co */
  readonly VITE_SUPABASE_URL?: string;
  /** Llave publicable (publishable / anon) del proyecto. Nunca la service_role. */
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
