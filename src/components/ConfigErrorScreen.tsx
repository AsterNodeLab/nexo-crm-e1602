import { SUPABASE_ENV_VARS } from '../lib/supabase';
import type { SupabaseEnvVar } from '../lib/supabase';
import StatusScreen from './StatusScreen';

interface ConfigErrorScreenProps {
  missing: SupabaseEnvVar[];
  invalid: SupabaseEnvVar[];
}

/** Se muestra cuando faltan (o están mal) las variables de entorno de Supabase. */
export default function ConfigErrorScreen({ missing, invalid }: ConfigErrorScreenProps) {
  return (
    <StatusScreen tone="error" title="Falta configurar la conexión con Supabase">
      <p>
        La aplicación no puede conectarse a la base de datos porque{' '}
        {missing.length > 0 && invalid.length === 0 && 'faltan estas variables de entorno:'}
        {invalid.length > 0 && missing.length === 0 && 'estas variables de entorno no son válidas:'}
        {missing.length > 0 && invalid.length > 0 && 'hay variables de entorno faltantes o no válidas:'}
      </p>
      <ul className="status-card__list">
        {missing.map((name) => (
          <li key={`missing-${name}`}>
            <code>{name}</code> — falta o tiene el valor de ejemplo
          </li>
        ))}
        {invalid.map((name) => (
          <li key={`invalid-${name}`}>
            <code>{name}</code> — debe ser una URL que empiece con https://
          </li>
        ))}
      </ul>

      <h2 className="status-card__subtitle">En tu computadora (desarrollo)</h2>
      <p>
        Crea el archivo <code>.env.local</code> en la raíz del proyecto (puedes copiar{' '}
        <code>.env.example</code>) con los datos de <em>Supabase → Project Settings → API Keys</em>{' '}
        y vuelve a ejecutar <code>npm run dev</code>:
      </p>
      <pre>{SUPABASE_ENV_VARS.map((name) => `${name}=...`).join('\n')}</pre>

      <h2 className="status-card__subtitle">En Vercel (producción)</h2>
      <p>
        Agrega las mismas variables en <em>Project → Settings → Environment Variables</em> y vuelve a
        desplegar. Usa solo la llave <strong>publicable</strong>, nunca la <code>service_role</code>.
      </p>
    </StatusScreen>
  );
}
