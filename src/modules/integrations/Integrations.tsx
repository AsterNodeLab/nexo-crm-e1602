import { useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { CHANNEL_META, webhookUrlFor } from '../../integrations/settings';
import type { ChannelConfig, ChannelId } from '../../integrations/settings';
import { useIntegrationsSettings } from '../../integrations/useSettings';
import { useCrm } from '../../context/CrmContext';
import { PRIORITIES } from '../../types';
import type { Channel, ContactSource, Priority } from '../../types';
import './Integrations.css';

const CHANNEL_TO_CRM: Record<ChannelId, Channel> = {
  whatsapp: 'WhatsApp',
  telegram: 'Telegram',
  facebook: 'Facebook',
  instagram: 'Instagram',
  web: 'Correo',
  n8n: 'Correo',
};

const CHANNEL_TO_SOURCE: Record<ChannelId, ContactSource> = {
  whatsapp: 'WhatsApp',
  telegram: 'Telegram',
  facebook: 'Facebook',
  instagram: 'Instagram',
  web: 'Sitio web',
  n8n: 'Correo',
};

const CHANNEL_TAGS: Record<ChannelId, string[]> = {
  whatsapp: [],
  telegram: [],
  facebook: [],
  instagram: [],
  web: ['web'],
  n8n: ['n8n'],
};

interface ActivityEntry {
  id: string;
  time: string;
  channelLabel: string;
  result: string;
  kind: 'ok' | 'error' | 'info';
}

interface SimulationResult {
  contactName: string;
  channelLabel: string;
  createdAt: string;
  priority: Priority;
}

function slugify(text: string): string {
  const slug = text
    .normalize('NFD')
    .replace(new RegExp('\\p{Diacritic}', 'gu'), '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'contacto';
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('es-MX', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

export default function Integrations({
  onNavigate,
}: {
  onNavigate?: (view: 'conversaciones') => void;
}) {
  const { settings, update, updateChannel } = useIntegrationsSettings();
  const { contacts, addContact, addConversation, showToast } = useCrm();

  const simulatorRef = useRef<HTMLElement>(null);

  const [simChannel, setSimChannel] = useState<ChannelId>('whatsapp');
  const [contactMode, setContactMode] = useState<'existente' | 'nuevo'>(() =>
    contacts.length > 0 ? 'existente' : 'nuevo',
  );
  const [existingContactId, setExistingContactId] = useState('');
  const [newContactName, setNewContactName] = useState('');
  const [newContactEmail, setNewContactEmail] = useState('');
  const [simPriority, setSimPriority] = useState<Priority>('Media');
  const [simMessage, setSimMessage] = useState('');
  const [simError, setSimError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<SimulationResult | null>(null);

  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [sendingN8n, setSendingN8n] = useState(false);

  const n8nConfig = settings.channels.n8n;

  const n8nPayload = useMemo(() => {
    const first = contacts[0];
    return {
      evento: 'contact.created',
      origen: 'nexo-crm',
      canal: 'n8n',
      fecha: new Date().toISOString(),
      contacto: {
        id: first?.id ?? 'contacto-ejemplo',
        nombre_completo: first?.fullName ?? 'Contacto de ejemplo',
        correo: first?.email ?? 'contacto@ejemplo.com',
        empresa: first?.company ?? '',
        telefono: first?.phone ?? '',
      },
    };
  }, [contacts]);

  function pushActivity(channelLabel: string, result: string, kind: ActivityEntry['kind']) {
    const entry: ActivityEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      time: new Date().toISOString(),
      channelLabel,
      result,
      kind,
    };
    setActivity((prev) => [entry, ...prev].slice(0, 8));
  }

  async function copyText(text: string, label: string) {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Portapapeles no disponible');
      }
      await navigator.clipboard.writeText(text);
      showToast(`${label} copiado al portapapeles.`);
    } catch {
      showToast('No se pudo copiar automáticamente. Selecciona el texto y cópialo manualmente.');
    }
  }

  function preloadSimulator(channelId: ChannelId, channelName: string) {
    setSimChannel(channelId);
    setSimError(null);
    showToast(`Canal ${channelName} precargado en el simulador.`);
    simulatorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function handleToggleChannel(channelId: ChannelId, channelName: string, enabled: boolean) {
    updateChannel(channelId, { enabled: !enabled });
    showToast(
      enabled
        ? `${channelName} desactivado en demo.`
        : `${channelName} activado en demo (solo este navegador).`,
    );
  }

  function uniqueExampleEmail(name: string): string {
    const base = slugify(name);
    const taken = new Set(contacts.map((contact) => contact.email.trim().toLowerCase()));
    let candidate = `${base}@ejemplo.com`;
    let suffix = 2;
    while (taken.has(candidate)) {
      candidate = `${base}-${suffix}@ejemplo.com`;
      suffix += 1;
    }
    return candidate;
  }

  function handleSimulate(event: FormEvent) {
    event.preventDefault();
    setSimError(null);

    const meta = CHANNEL_META.find((item) => item.id === simChannel);
    const channelLabel = meta ? `${meta.name} → ${CHANNEL_TO_CRM[simChannel]}` : CHANNEL_TO_CRM[simChannel];
    const message = simMessage.trim();
    if (!message) {
      setSimError('Escribe el mensaje entrante que quieres simular.');
      return;
    }

    let contactId: string;
    let contactName: string;

    if (contactMode === 'existente') {
      const selectedId = existingContactId || contacts[0]?.id || '';
      const contact = contacts.find((item) => item.id === selectedId);
      if (!contact) {
        setSimError('Selecciona un contacto existente o cambia a “Nombre nuevo”.');
        return;
      }
      contactId = contact.id;
      contactName = contact.fullName;
    } else {
      const name = newContactName.trim();
      if (!name) {
        setSimError('Escribe el nombre del contacto nuevo.');
        return;
      }
      const email = newContactEmail.trim() || uniqueExampleEmail(name);
      const created = addContact({
        fullName: name,
        email,
        phone: '',
        company: '',
        source: CHANNEL_TO_SOURCE[simChannel],
        tags: [],
        notes: `Creado desde el simulador de integraciones (${meta?.name ?? simChannel}).`,
      });
      if (!created.ok) {
        setSimError(created.error);
        pushActivity(channelLabel, created.error, 'error');
        showToast(created.error);
        return;
      }
      contactId = created.contact.id;
      contactName = created.contact.fullName;
    }

    const conversation = addConversation({
      contactId,
      channel: CHANNEL_TO_CRM[simChannel],
      priority: simPriority,
      tags: [...CHANNEL_TAGS[simChannel]],
      initialText: message,
    });

    setLastResult({
      contactName,
      channelLabel,
      createdAt: conversation.createdAt,
      priority: simPriority,
    });
    pushActivity(channelLabel, `Mensaje simulado de ${contactName} creado en la bandeja.`, 'ok');
    showToast(`Mensaje simulado recibido por ${CHANNEL_TO_CRM[simChannel]}: conversación creada.`);
  }

  async function handleSendN8nTest() {
    const outgoingUrl = n8nConfig.outgoingUrl.trim();
    if (!outgoingUrl) {
      pushActivity('n8n', 'Modo simulado: configura la URL de tu webhook de n8n', 'info');
      showToast('Modo simulado: configura la URL de tu webhook de n8n.');
      return;
    }

    setSendingN8n(true);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const secret = n8nConfig.secret.trim();
      if (secret) headers['x-nexo-secret'] = secret;
      const response = await fetch(outgoingUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(n8nPayload),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      if (response.ok) {
        const result = `Evento enviado a n8n (HTTP ${response.status}).`;
        pushActivity('n8n', result, 'ok');
        showToast(result);
      } else {
        const result = `n8n respondió HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}.`;
        pushActivity('n8n', result, 'error');
        showToast(result);
      }
    } catch (error) {
      clearTimeout(timeoutId);
      const result =
        error instanceof DOMException && error.name === 'AbortError'
          ? 'Tiempo de espera agotado (8 s) al enviar a n8n.'
          : `Error al enviar a n8n: ${error instanceof Error ? error.message : 'error de red desconocido'}.`;
      pushActivity('n8n', result, 'error');
      showToast(result);
    } finally {
      setSendingN8n(false);
    }
  }

  return (
    <div className="integ-root">
      <header className="page-header">
        <div>
          <p className="page-header__eyebrow">Integraciones</p>
          <h1>Integraciones de canales</h1>
          <p>
            Conecta WhatsApp, Telegram, Facebook, Instagram, tu página web y n8n con Nexo CRM.
            En esta demo todo se guarda solo en este navegador; el simulador permite probar sin
            servicios reales.
          </p>
        </div>
      </header>

      <div className="integ-security" role="note">
        <strong>Seguridad en demo:</strong> los tokens y llaves se guardan solo en este navegador.
        En producción, las conexiones reales se hacen desde las Edge Functions de Supabase con los
        secretos en el servidor; nunca expongas tokens en el frontend.
      </div>

      <section className="card integ-panel" aria-labelledby="integ-supabase-title">
        <div className="integ-panel-head">
          <h2 id="integ-supabase-title">Conexión con Supabase (destino de los webhooks)</h2>
          <p>
            Pega la URL de tu proyecto y la llave anónima. Con ellos se construye la URL pública
            del webhook entrante de cada canal.
          </p>
        </div>

        <div className="form-grid">
          <div className="field">
            <label htmlFor="integ-supabase-url">URL de Supabase</label>
            <input
              id="integ-supabase-url"
              className="input"
              type="url"
              inputMode="url"
              placeholder="https://tu-proyecto.supabase.co"
              value={settings.supabaseUrl}
              onChange={(event) => update({ supabaseUrl: event.target.value })}
            />
            <span className="field__hint">Sin la barra final. Se guarda automáticamente.</span>
          </div>

          <div className="field">
            <label htmlFor="integ-supabase-key">Llave anónima (anon key)</label>
            <input
              id="integ-supabase-key"
              className="input"
              type="password"
              autoComplete="off"
              placeholder="eyJ…"
              value={settings.supabaseAnonKey}
              onChange={(event) => update({ supabaseAnonKey: event.target.value })}
            />
            <span className="field__hint">
              Demo local; en producción la llave va solo en el servidor. No la compartas
              públicamente.
            </span>
          </div>
        </div>

        <div className="integ-webhook-list">
          <h3>URL del webhook resultante por canal</h3>
          <ul>
            {CHANNEL_META.map((meta) => (
              <li key={meta.id}>
                <span className="integ-webhook-list__name">{meta.name}</span>
                <code title={webhookUrlFor(settings, meta.id)}>{webhookUrlFor(settings, meta.id)}</code>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="integ-channels-title">
        <div className="integ-section-head">
          <h2 id="integ-channels-title">Canales</h2>
          <p>Activa un canal en demo, pega sus credenciales y copia su URL de webhook entrante.</p>
        </div>

        <div className="integ-grid">
          {CHANNEL_META.map((meta) => {
            const config = settings.channels[meta.id];
            const enabled = config.enabled;
            const webhookUrl = webhookUrlFor(settings, meta.id);
            return (
              <article key={meta.id} className="card integ-channel-card">
                <div className="integ-channel-card__head">
                  <div>
                    <h3>{meta.name}</h3>
                    <p className="integ-kind">{meta.kind}</p>
                  </div>
                  <span
                    className={`integ-badge ${enabled ? 'integ-badge--on' : 'integ-badge--off'}`}
                  >
                    {enabled ? 'Activado en demo' : 'No activado'}
                  </span>
                </div>

                <p className="integ-description">{meta.description}</p>

                <div className="integ-toggle-row">
                  <button
                    type="button"
                    className={`integ-switch${enabled ? ' integ-switch--on' : ''}`}
                    aria-pressed={enabled}
                    aria-label={`${enabled ? 'Desactivar' : 'Activar'} ${meta.name} en demo`}
                    onClick={() => handleToggleChannel(meta.id, meta.name, enabled)}
                  >
                    <span className="integ-switch__thumb" aria-hidden="true" />
                  </button>
                  <span className="integ-toggle-label">
                    {enabled ? 'Activado (solo demo)' : 'Desactivado'}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm integ-push-right"
                    onClick={() => preloadSimulator(meta.id, meta.name)}
                  >
                    Probar (simulado)
                  </button>
                </div>

                <div className="field">
                  <label htmlFor={`integ-webhook-${meta.id}`}>URL del webhook entrante</label>
                  <div className="integ-webhook-row">
                    <input
                      id={`integ-webhook-${meta.id}`}
                      className="input integ-webhook-input"
                      type="text"
                      readOnly
                      value={webhookUrl}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => void copyText(webhookUrl, `URL de ${meta.name}`)}
                    >
                      Copiar
                    </button>
                  </div>
                  {!settings.supabaseUrl && (
                    <span className="field__hint">
                      Configura la URL de Supabase arriba para obtener tu URL real.
                    </span>
                  )}
                </div>

                {meta.fields.map((field) => (
                  <div key={field.key} className="field">
                    <label htmlFor={`integ-${meta.id}-${field.key}`}>{field.label}</label>
                    <input
                      id={`integ-${meta.id}-${field.key}`}
                      className="input"
                      type={field.secret ? 'password' : 'text'}
                      autoComplete="off"
                      placeholder={field.placeholder}
                      value={config[field.key]}
                      onChange={(event) =>
                        updateChannel(meta.id, {
                          [field.key]: event.target.value,
                        } as Partial<ChannelConfig>)
                      }
                    />
                  </div>
                ))}

                <details className="integ-steps">
                  <summary>Pasos de conexión</summary>
                  <ol>
                    {meta.setupSteps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                </details>
              </article>
            );
          })}
        </div>
      </section>

      <section
        ref={simulatorRef}
        className="card integ-panel"
        aria-labelledby="integ-simulator-title"
      >
        <div className="integ-panel-head">
          <h2 id="integ-simulator-title">Simulador de mensaje entrante</h2>
          <p>
            Prueba ya, sin servicios reales: crea un contacto (si es nuevo) y una conversación en
            la bandeja como si el mensaje hubiera llegado por el canal elegido.
          </p>
        </div>

        <form onSubmit={handleSimulate} noValidate>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="integ-sim-channel">Canal</label>
              <select
                id="integ-sim-channel"
                className="select"
                value={simChannel}
                onChange={(event) => setSimChannel(event.target.value as ChannelId)}
              >
                {CHANNEL_META.map((meta) => (
                  <option key={meta.id} value={meta.id}>
                    {meta.name}
                  </option>
                ))}
              </select>
              <span className="field__hint">
                Se registra como {CHANNEL_TO_CRM[simChannel]}
                {CHANNEL_TAGS[simChannel].length > 0
                  ? ` con la etiqueta «${CHANNEL_TAGS[simChannel][0]}»`
                  : ''}
                .
              </span>
            </div>

            <div className="field">
              <label htmlFor="integ-sim-priority">Prioridad</label>
              <select
                id="integ-sim-priority"
                className="select"
                value={simPriority}
                onChange={(event) => setSimPriority(event.target.value as Priority)}
              >
                {PRIORITIES.map((priority) => (
                  <option key={priority} value={priority}>
                    {priority}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="integ-sim-contact-mode">Contacto</label>
              <select
                id="integ-sim-contact-mode"
                className="select"
                value={contactMode}
                onChange={(event) => setContactMode(event.target.value as 'existente' | 'nuevo')}
              >
                <option value="existente">Contacto existente…</option>
                <option value="nuevo">Nombre nuevo…</option>
              </select>
            </div>

            {contactMode === 'existente' ? (
              <div className="field">
                <label htmlFor="integ-sim-existing-contact">Contacto existente</label>
                <select
                  id="integ-sim-existing-contact"
                  className="select"
                  value={existingContactId || contacts[0]?.id || ''}
                  onChange={(event) => setExistingContactId(event.target.value)}
                  disabled={contacts.length === 0}
                >
                  {contacts.length === 0 ? (
                    <option value="">Sin contactos todavía</option>
                  ) : (
                    contacts.map((contact) => (
                      <option key={contact.id} value={contact.id}>
                        {contact.fullName} — {contact.email}
                      </option>
                    ))
                  )}
                </select>
                {contacts.length === 0 && (
                  <span className="field__hint">
                    Crea primero un contacto o elige «Nombre nuevo…».
                  </span>
                )}
              </div>
            ) : (
              <>
                <div className="field">
                  <label htmlFor="integ-sim-new-name">Nombre del contacto nuevo</label>
                  <input
                    id="integ-sim-new-name"
                    className="input"
                    type="text"
                    placeholder="Ej. María López"
                    value={newContactName}
                    onChange={(event) => setNewContactName(event.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="integ-sim-new-email">Correo (opcional)</label>
                  <input
                    id="integ-sim-new-email"
                    className="input"
                    type="email"
                    placeholder="maria@empresa.com"
                    value={newContactEmail}
                    onChange={(event) => setNewContactEmail(event.target.value)}
                  />
                  <span className="field__hint">
                    Si lo dejas vacío se deriva uno único (nombre@ejemplo.com).
                  </span>
                </div>
              </>
            )}

            <div className="field field--full">
              <label htmlFor="integ-sim-message">Mensaje entrante</label>
              <textarea
                id="integ-sim-message"
                className="textarea"
                rows={4}
                placeholder="Ej. Hola, quiero información sobre sus servicios."
                value={simMessage}
                onChange={(event) => setSimMessage(event.target.value)}
              />
            </div>
          </div>

          {simError && (
            <p className="integ-form-error" role="alert">
              {simError}
            </p>
          )}

          <div className="integ-form-actions">
            <button type="submit" className="btn btn-primary">
              Simular mensaje entrante
            </button>
          </div>
        </form>

        {lastResult && (
          <div className="integ-result" aria-live="polite">
            <div>
              <strong>Mensaje simulado recibido</strong>
              <dl className="integ-result__dl">
                <div>
                  <dt>Contacto</dt>
                  <dd>{lastResult.contactName}</dd>
                </div>
                <div>
                  <dt>Canal</dt>
                  <dd>{lastResult.channelLabel}</dd>
                </div>
                <div>
                  <dt>Prioridad</dt>
                  <dd>{lastResult.priority}</dd>
                </div>
                <div>
                  <dt>Fecha</dt>
                  <dd>{formatDateTime(lastResult.createdAt)}</dd>
                </div>
              </dl>
            </div>
            {onNavigate && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onNavigate('conversaciones')}
              >
                Ver en la bandeja
              </button>
            )}
          </div>
        )}
      </section>

      <section className="card integ-panel" aria-labelledby="integ-n8n-title">
        <div className="integ-panel-head">
          <h2 id="integ-n8n-title">n8n saliente — evento de prueba</h2>
          <p>
            Nexo envía eventos (por ejemplo, contacto creado) a tu webhook de n8n. Configura la URL
            saliente y el secreto en la tarjeta de n8n arriba.
          </p>
        </div>

        <p className="integ-n8n-status">
          {n8nConfig.outgoingUrl.trim()
            ? `URL configurada: ${n8nConfig.outgoingUrl.trim()}`
            : 'Sin URL configurada: el envío se registra en modo simulado.'}
        </p>

        <pre className="integ-pre" aria-label="Payload JSON de ejemplo">
          <code>{JSON.stringify(n8nPayload, null, 2)}</code>
        </pre>

        <div className="integ-form-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void handleSendN8nTest()}
            disabled={sendingN8n}
          >
            {sendingN8n ? 'Enviando…' : 'Enviar evento de prueba a n8n'}
          </button>
        </div>
      </section>

      <section className="card integ-panel" aria-labelledby="integ-activity-title">
        <div className="integ-panel-head">
          <h2 id="integ-activity-title">Registro de actividad de pruebas</h2>
          <p>Resultados del simulador y de los envíos a n8n en esta sesión (máximo 8).</p>
        </div>

        {activity.length === 0 ? (
          <p className="integ-empty-activity">
            Todavía no hay pruebas registradas. Simula un mensaje o envía el evento a n8n.
          </p>
        ) : (
          <ul className="integ-activity-list">
            {activity.map((entry) => (
              <li key={entry.id} className="integ-activity-item">
                <span className="integ-activity-time num">{formatTime(entry.time)}</span>
                <span className={`integ-activity-dot integ-activity-dot--${entry.kind}`} aria-hidden="true" />
                <span className="integ-activity-channel">{entry.channelLabel}</span>
                <span className="integ-activity-result">{entry.result}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
