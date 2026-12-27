import { useState } from 'react';
import { AGENT_META, type AgentProviderId } from '../../integrations/settings';
import { useIntegrationsSettings } from '../../integrations/useSettings';
import { useCrm } from '../../context/CrmContext';
import './Agents.css';

/** Estado local del botón "Probar conexión" de cada tarjeta. */
interface ResultadoPrueba {
  estado: 'demo' | 'ok' | 'error';
  mensaje: string;
}

const PROVIDERS = Object.keys(AGENT_META) as AgentProviderId[];

export default function Agents() {
  const { settings, updateAgent } = useIntegrationsSettings();
  const { contacts, conversations, opportunities } = useCrm();
  const [probando, setProbando] = useState<Record<AgentProviderId, boolean>>({
    openrouter: false,
    'meta-muse': false,
    claude: false,
    chatgpt: false,
  });
  const [resultados, setResultados] = useState<
    Partial<Record<AgentProviderId, ResultadoPrueba>>
  >({});

  async function probarConexion(id: AgentProviderId) {
    const config = settings.agents[id];
    const meta = AGENT_META[id];

    // Meta Muse: la API pública aún no está disponible; siempre demo honesto.
    if (id === 'meta-muse') {
      setResultados((prev) => ({
        ...prev,
        [id]: {
          estado: 'demo',
          mensaje:
            'Modo demo: la API pública de Meta Muse aún no está disponible, por eso no se hizo ninguna llamada externa. ' +
            `El chatbot local ya responde con los datos del CRM cargados en este navegador (${contacts.length} contactos, ${conversations.length} conversaciones, ${opportunities.length} oportunidades).`,
        },
      }));
      return;
    }

    if (config.mode === 'demo') {
      setResultados((prev) => ({
        ...prev,
        [id]: {
          estado: 'demo',
          mensaje:
            'Modo demo: no se hizo ninguna llamada externa ni se envió la llave. ' +
            `El chatbot local ya responde con los datos del CRM cargados en este navegador (${contacts.length} contactos, ${conversations.length} conversaciones, ${opportunities.length} oportunidades). ` +
            'Para probar el modelo real, cambia el modo a "Función de IA (Edge Function)" y pega la URL de ai-chat.',
        },
      }));
      return;
    }

    const url = config.edgeFunctionUrl.trim();
    if (!url) {
      setResultados((prev) => ({
        ...prev,
        [id]: {
          estado: 'error',
          mensaje:
            'Falta la URL de la función ai-chat. Pégala en el campo "URL de la Edge Function" (por ejemplo https://TU-PROYECTO.supabase.co/functions/v1/ai-chat) e inténtalo de nuevo.',
        },
      }));
      return;
    }

    setProbando((prev) => ({ ...prev, [id]: true }));
    setResultados((prev) => {
      const siguiente = { ...prev };
      delete siguiente[id];
      return siguiente;
    });

    // Timeout de 15 segundos: si la función no responde, se cancela la petición.
    const controlador = new AbortController();
    const temporizador = setTimeout(() => controlador.abort(), 15000);
    try {
      const respuesta = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: id, message: 'ping' }),
        signal: controlador.signal,
      });
      const texto = await respuesta.text();
      let cuerpo: unknown = null;
      try {
        cuerpo = texto ? (JSON.parse(texto) as unknown) : null;
      } catch {
        cuerpo = null;
      }
      const respuestaIa =
        cuerpo !== null &&
        typeof cuerpo === 'object' &&
        'answer' in cuerpo &&
        typeof (cuerpo as { answer?: unknown }).answer === 'string'
          ? (cuerpo as { answer: string }).answer
          : null;

      if (!respuesta.ok) {
        const detalle =
          cuerpo !== null &&
          typeof cuerpo === 'object' &&
          'error' in cuerpo &&
          typeof (cuerpo as { error?: unknown }).error === 'string'
            ? (cuerpo as { error: string }).error
            : texto.slice(0, 300);
        setResultados((prev) => ({
          ...prev,
          [id]: {
            estado: 'error',
            mensaje: `La función respondió con HTTP ${respuesta.status}. ${detalle ? `Detalle: ${detalle}` : 'Sin detalle en la respuesta.'} Revisa que ai-chat esté desplegada y que los secretos del proveedor estén configurados en Supabase.`,
          },
        }));
        return;
      }

      setResultados((prev) => ({
        ...prev,
        [id]: {
          estado: 'ok',
          mensaje: respuestaIa
            ? `Conexión correcta con ${meta.name}. La función respondió: "${respuestaIa.slice(0, 300)}"`
            : `Conexión correcta con ${meta.name}: la función respondió HTTP ${respuesta.status}, pero sin campo «answer» en el JSON. Revisa el formato de ai-chat.`,
        },
      }));
    } catch (error) {
      const esTimeout =
        error instanceof DOMException && error.name === 'AbortError';
      setResultados((prev) => ({
        ...prev,
        [id]: {
          estado: 'error',
          mensaje: esTimeout
            ? 'La prueba tardó más de 15 segundos y se canceló. Revisa que la URL sea correcta, que la función ai-chat esté desplegada y que el proveedor tenga la llave configurada en los secretos de Supabase.'
            : `No se pudo contactar la función en ${url}. Error real del navegador: ${error instanceof Error ? error.message : String(error)}. Revisa la URL, tu conexión y que la función permita peticiones desde el navegador (CORS).`,
        },
      }));
    } finally {
      clearTimeout(temporizador);
      setProbando((prev) => ({ ...prev, [id]: false }));
    }
  }

  return (
    <div className="agents-root">
      <header className="agents-header">
        <p className="agents-eyebrow">Integraciones · Agentes de IA</p>
        <h1 className="agents-title">Agentes de IA</h1>
        <p className="agents-subtitle">
          Configura qué modelo responde el chatbot de Nexo. Cada tarjeta guarda
          modelo, temperatura e instrucciones propias del proveedor.
        </p>
      </header>

      <div className="agents-alert" role="note">
        <strong>Seguridad — lee esto antes de pegar una llave.</strong>{' '}
        En producción, las llaves de IA viven{' '}
        <strong>solo como secretos en las Edge Functions de Supabase</strong>{' '}
        (OPENAI_API_KEY, ANTHROPIC_API_KEY) y nunca llegan al navegador. En esta
        pantalla de demo la configuración se guarda únicamente en el
        almacenamiento local de <em>este</em> navegador: úsala solo en tu
        computadora, no compartas capturas con llaves visibles y no pegues
        llaves reales de producción aquí.
      </div>

      <div className="agents-grid">
        {PROVIDERS.map((id) => {
          const meta = AGENT_META[id];
          const config = settings.agents[id];
          const esMetaMuse = id === 'meta-muse';
          const listo =
            !esMetaMuse && config.enabled && config.apiKey.trim() !== '';
          const resultado = resultados[id];
          const estaProbando = probando[id];

          return (
            <section key={id} className="card agents-card" aria-label={meta.name}>
              <div className="agents-card-head">
                <div>
                  <h2 className="agents-card-title">{meta.name}</h2>
                  <p className="agents-vendor">{meta.vendor}</p>
                </div>
                {esMetaMuse ? (
                  <span className="badge agents-badge agents-badge--demo">
                    Demo — API pública aún no disponible
                  </span>
                ) : listo ? (
                  <span className="badge agents-badge agents-badge--ready">
                    Listo en demo
                  </span>
                ) : (
                  <span className="badge agents-badge agents-badge--off">
                    No activado
                  </span>
                )}
              </div>

              <p className="agents-desc">{meta.description}</p>

              <label className="agents-switch">
                <input
                  type="checkbox"
                  checked={config.enabled}
                  onChange={(evento) =>
                    updateAgent(id, { enabled: evento.target.checked })
                  }
                />
                <span>{config.enabled ? 'Activado' : 'Activar agente'}</span>
              </label>

              <div className="agents-fields">
                <div className="field">
                  <label htmlFor={`agents-model-${id}`}>Modelo</label>
                  <select
                    id={`agents-model-${id}`}
                    className="select"
                    value={config.model}
                    onChange={(evento) =>
                      updateAgent(id, { model: evento.target.value })
                    }
                  >
                    {!meta.models.includes(config.model) && (
                      <option value={config.model}>{config.model}</option>
                    )}
                    {meta.models.map((modelo) => (
                      <option key={modelo} value={modelo}>
                        {modelo}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor={`agents-temp-${id}`}>
                    Temperatura (0–1): {config.temperature.toFixed(1)}
                  </label>
                  <div className="agents-range-row">
                    <input
                      id={`agents-temp-${id}`}
                      type="range"
                      min={0}
                      max={1}
                      step={0.1}
                      value={config.temperature}
                      onChange={(evento) =>
                        updateAgent(id, {
                          temperature: Number(evento.target.value),
                        })
                      }
                    />
                    <input
                      type="number"
                      className="input agents-temp-number"
                      aria-label={`Temperatura exacta para ${meta.name}`}
                      min={0}
                      max={1}
                      step={0.1}
                      value={config.temperature}
                      onChange={(evento) => {
                        const valor = Number(evento.target.value);
                        if (Number.isFinite(valor)) {
                          updateAgent(id, {
                            temperature: Math.min(1, Math.max(0, valor)),
                          });
                        }
                      }}
                    />
                  </div>
                  <span className="field__hint">
                    Bajo = respuestas más precisas y repetibles; alto = más
                    creativas.
                  </span>
                </div>

                <div className="field">
                  <label htmlFor={`agents-mode-${id}`}>Modo de respuesta</label>
                  <select
                    id={`agents-mode-${id}`}
                    className="select"
                    value={config.mode}
                    onChange={(evento) =>
                      updateAgent(id, {
                        mode: evento.target.value as
                          | 'demo'
                          | 'edge-function',
                      })
                    }
                  >
                    <option value="demo">
                      Demo — datos locales del CRM en este navegador
                    </option>
                    <option value="edge-function">
                      Función de IA en Supabase (Edge Function ai-chat)
                    </option>
                  </select>
                </div>

                {config.mode === 'edge-function' && (
                  <div className="field">
                    <label htmlFor={`agents-url-${id}`}>
                      URL de la Edge Function ai-chat
                    </label>
                    <input
                      id={`agents-url-${id}`}
                      className="input"
                      type="url"
                      value={config.edgeFunctionUrl}
                      placeholder="https://TU-PROYECTO.supabase.co/functions/v1/ai-chat"
                      onChange={(evento) =>
                        updateAgent(id, {
                          edgeFunctionUrl: evento.target.value,
                        })
                      }
                    />
                    <span className="field__hint">
                      La llave del modelo NO viaja desde el navegador: la
                      función la toma de sus secretos de Supabase.
                    </span>
                  </div>
                )}

                <div className="field">
                  <label htmlFor={`agents-key-${id}`}>Llave de API (solo demo)</label>
                  <input
                    id={`agents-key-${id}`}
                    className="input"
                    type="password"
                    autoComplete="off"
                    value={config.apiKey}
                    disabled={esMetaMuse}
                    placeholder={
                      esMetaMuse
                        ? 'No aplica: la API pública aún no está disponible'
                        : 'sk-… (se guarda solo en este navegador)'
                    }
                    onChange={(evento) =>
                      updateAgent(id, { apiKey: evento.target.value })
                    }
                  />
                  <span className="field__hint">
                    {esMetaMuse
                      ? 'Meta Muse no tiene API pública disponible todavía; no hay llave que pegar.'
                      : 'Aviso: aquí solo se guarda en este navegador para la demo. En producción la llave real debe vivir únicamente como secreto de la Edge Function ai-chat.'}
                  </span>
                </div>

                <div className="field agents-field--full">
                  <label htmlFor={`agents-prompt-${id}`}>
                    Instrucciones del sistema (prompt)
                  </label>
                  <textarea
                    id={`agents-prompt-${id}`}
                    className="textarea agents-textarea"
                    rows={4}
                    value={config.systemPrompt}
                    onChange={(evento) =>
                      updateAgent(id, { systemPrompt: evento.target.value })
                    }
                  />
                  <span className="field__hint">
                    La Edge Function ai-chat aplica además una instrucción
                    estricta en el servidor: responder solo con el contexto del
                    CRM y decir que no sabe si el dato no está.
                  </span>
                </div>
              </div>

              <div className="agents-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={estaProbando}
                  onClick={() => void probarConexion(id)}
                >
                  {estaProbando ? 'Probando…' : 'Probar conexión'}
                </button>
                <a
                  className="agents-docs-link"
                  href={meta.docs}
                  target="_blank"
                  rel="noreferrer"
                >
                  Documentación de {meta.vendor}
                </a>
              </div>

              {resultado && (
                <p
                  className={`agents-test-result agents-test-result--${resultado.estado}`}
                  role="status"
                >
                  {resultado.mensaje}
                </p>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
