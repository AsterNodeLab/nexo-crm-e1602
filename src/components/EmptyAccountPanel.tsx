import { useState } from 'react';
import { useCrm } from '../context/CrmContext';
import type { ImportSource } from '../context/CrmContext';
import type { ImportSummary } from '../services/crmRepository';

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function summaryText(summary: ImportSummary): string {
  return `${plural(summary.contacts, 'contacto', 'contactos')}, ${plural(
    summary.conversations,
    'conversación',
    'conversaciones',
  )} y ${plural(summary.opportunities, 'oportunidad', 'oportunidades')}`;
}

/**
 * Bienvenida para una cuenta sin datos: permite cargar los datos de ejemplo o
 * importar los que la versión local (Fase 01) dejó en este navegador.
 * Se oculta sola en cuanto la cuenta tiene algún registro.
 */
export default function EmptyAccountPanel() {
  const { isEmpty, hasBrowserData, importData, showToast } = useCrm();
  const [busy, setBusy] = useState<ImportSource | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);

  if (!isEmpty || dismissed) {
    return null;
  }

  async function run(source: ImportSource) {
    setBusy(source);
    setError(null);
    const result = await importData(source);
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    showToast(
      source === 'sample'
        ? `Listo: se cargaron ${summaryText(result.summary)} de ejemplo.`
        : `Listo: se importaron ${summaryText(result.summary)} desde este navegador.`,
    );
  }

  return (
    <section className="card onboarding" aria-labelledby="onboarding-title">
      <p className="page-header__eyebrow">Cuenta nueva</p>
      <h2 id="onboarding-title" className="onboarding__title">
        Tu CRM todavía está vacío
      </h2>
      <p>
        Carga datos de ejemplo para explorar Nexo CRM, o empieza desde cero creando tu primer
        contacto en el módulo de Contactos.
      </p>
      {hasBrowserData && (
        <p>
          También encontramos datos de la versión local de Nexo CRM en este navegador. Puedes
          copiarlos a tu cuenta; la copia del navegador no se borra.
        </p>
      )}

      {error && (
        <p className="onboarding__error" role="alert">
          {error}
        </p>
      )}

      <div className="onboarding__actions">
        {hasBrowserData && (
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy !== null}
            onClick={() => void run('browser')}
          >
            {busy === 'browser' ? 'Importando…' : 'Importar datos guardados en este navegador'}
          </button>
        )}
        <button
          type="button"
          className={hasBrowserData ? 'btn btn-secondary' : 'btn btn-primary'}
          disabled={busy !== null}
          onClick={() => void run('sample')}
        >
          {busy === 'sample' ? 'Cargando datos…' : 'Cargar datos de ejemplo'}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy !== null}
          onClick={() => setDismissed(true)}
        >
          Empezar sin datos
        </button>
      </div>
    </section>
  );
}
