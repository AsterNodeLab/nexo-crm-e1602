import { useState } from 'react';
import { useCrm } from '../../context/CrmContext';
import { supabaseConfig } from '../../lib/supabase';
import {
  AGENT_META,
  CHANNEL_META,
  DEFAULT_SETTINGS,
} from '../../integrations/settings';
import type { AgentProviderId, ChannelId } from '../../integrations/settings';
import { useIntegrationsSettings } from '../../integrations/useSettings';
import './Settings.css';

/**
 * Configuración — Fase 1: diagnósticos REALES, nada decorativo.
 *
 * Todo lo que se muestra aquí se deriva de datos que la app ya tiene:
 * - Supabase: `supabaseConfig` (variables de entorno) y la URL guardada
 *   en los ajustes de integraciones de este navegador. Jamás se muestra
 *   ninguna llave: solo booleanos ("configurada sí/no") y nombres de
 *   variable.
 * - Checklist: conteos reales de `useCrm()` (contactos, conversaciones,
 *   oportunidades) y de `useIntegrationsSettings()` (canales y agentes
 *   activados en este navegador).
 */

const CHANNEL_NAME_BY_ID: Record<ChannelId, string> = Object.fromEntries(
  CHANNEL_META.map((meta) => [meta.id, meta.name]),
) as Record<ChannelId, string>;

const AGENT_NAME_BY_ID: Record<AgentProviderId, string> = Object.fromEntries(
  Object.entries(AGENT_META).map(([id, meta]) => [id, meta.name]),
) as Record<AgentProviderId, string>;

/** Extrae solo el host de una URL (sin mostrar la ruta ni secretos). */
function hostDesdeUrl(valor: string): string | null {
  const limpio = valor.trim();
  if (limpio === '') return null;
  try {
    return new URL(limpio).host;
  } catch {
    return null;
  }
}

interface Recurso {
  nombre: string;
  fase: string;
  descripcion: string;
  uso: string;
  url: string;
}

const RECURSOS: Recurso[] = [
  {
    nombre: 'Supabase — Documentación',
    fase: 'Fase 1',
    descripcion: 'Base de datos, autenticación, políticas RLS y funciones del proyecto.',
    uso: 'Ya se usa: de aquí salen los datos del CRM.',
    url: 'https://supabase.com/docs',
  },
  {
    nombre: 'Vercel — Documentación',
    fase: 'Fase 1',
    descripcion: 'Publicación del sitio y variables de entorno del despliegue.',
    uso: 'Ya se usa para publicar la app.',
    url: 'https://vercel.com/docs',
  },
  {
    nombre: 'GitHub — Documentación',
    fase: 'Fase 1',
    descripcion: 'Repositorio, ramas y publicación del código del proyecto.',
    uso: 'Ya se usa: el código vive en GitHub.',
    url: 'https://docs.github.com',
  },
  {
    nombre: 'Telegram — Bot API',
    fase: 'Fase 2',
    descripcion: 'API oficial para conectar un bot de Telegram como canal de mensajes.',
    uso: 'Todavía no conectado: se prepara en Integraciones (Fase 2).',
    url: 'https://core.telegram.org/bots/api',
  },
  {
    nombre: 'Meta — WhatsApp Business Platform',
    fase: 'Fase 2',
    descripcion: 'Documentación oficial de WhatsApp en la plataforma de Meta (webhooks).',
    uso: 'Todavía no conectado: se prepara en Integraciones (Fase 2).',
    url: 'https://developers.facebook.com/docs/whatsapp',
  },
  {
    nombre: 'n8n — Documentación',
    fase: 'Fase 2',
    descripcion: 'Automatizaciones con nodos webhook para enviar y recibir eventos del CRM.',
    uso: 'Todavía no conectado: el canal n8n se configura en Integraciones.',
    url: 'https://docs.n8n.io',
  },
  {
    nombre: 'OpenRouter — Documentación',
    fase: 'Fase 3',
    descripcion: 'Acceso a varios modelos de IA desde una sola API.',
    uso: 'Aún no se usa en esta app; llegará en la Fase 3.',
    url: 'https://openrouter.ai/docs',
  },
  {
    nombre: 'Model Context Protocol (MCP)',
    fase: 'Fase 3',
    descripcion: 'Estándar abierto para conectar herramientas y datos con agentes de IA.',
    uso: 'Aún no se usa en esta app; está planteado para la Fase 3.',
    url: 'https://modelcontextprotocol.io',
  },
];

interface PasoChecklist {
  titulo: string;
  hecho: boolean;
  detalleHecho: string;
  detalleFalta: string;
}

export default function Settings() {
  const { contacts, conversations, opportunities } = useCrm();
  const { settings, setSettings } = useIntegrationsSettings();
  const [confirmandoReset, setConfirmandoReset] = useState(false);
  const [resetHecho, setResetHecho] = useState(false);

  // --- Diagnóstico de Supabase (solo booleanos y nombres de variable) ---
  const missing = supabaseConfig.ok ? [] : supabaseConfig.missing;
  const invalid = supabaseConfig.ok ? [] : supabaseConfig.invalid;
  const urlConfigurada =
    supabaseConfig.ok || (!missing.includes('VITE_SUPABASE_URL') && !invalid.includes('VITE_SUPABASE_URL'));
  const llavePublicableConfigurada =
    supabaseConfig.ok || !missing.includes('VITE_SUPABASE_PUBLISHABLE_KEY');
  const variablesFaltantes = [...missing, ...invalid.filter((nombre) => !missing.includes(nombre))];

  // Solo se lee la URL guardada en Integraciones (este navegador). La URL
  // del entorno no se expone aquí: `supabaseConfig` solo da el cliente y
  // su URL es protegida, así que no se intenta comparar ni mostrar la llave.
  const hostGuardado = hostDesdeUrl(settings.supabaseUrl);

  // --- Checklist con datos reales ---
  const canalesActivados = (Object.entries(settings.channels) as [ChannelId, (typeof settings.channels)[ChannelId]][])
    .filter(([, canal]) => canal.enabled)
    .map(([id]) => CHANNEL_NAME_BY_ID[id] ?? id);
  const agentesActivados = (Object.entries(settings.agents) as [AgentProviderId, (typeof settings.agents)[AgentProviderId]][])
    .filter(([, agente]) => agente.enabled)
    .map(([id]) => AGENT_NAME_BY_ID[id] ?? id);

  const pasos: PasoChecklist[] = [
    {
      titulo: 'Hay contactos registrados',
      hecho: contacts.length > 0,
      detalleHecho: `${contacts.length} ${contacts.length === 1 ? 'contacto' : 'contactos'} en tu cuenta.`,
      detalleFalta: 'Aún no hay contactos. Créalos en el módulo Contactos (o importa los datos de ejemplo).',
    },
    {
      titulo: 'Hay conversaciones registradas',
      hecho: conversations.length > 0,
      detalleHecho: `${conversations.length} ${conversations.length === 1 ? 'conversación' : 'conversaciones'} en tu cuenta.`,
      detalleFalta: 'Aún no hay conversaciones. Crea la primera desde Conversaciones, con un contacto ya registrado.',
    },
    {
      titulo: 'Hay oportunidades registradas',
      hecho: opportunities.length > 0,
      detalleHecho: `${opportunities.length} ${opportunities.length === 1 ? 'oportunidad' : 'oportunidades'} en tu cuenta.`,
      detalleFalta: 'Aún no hay oportunidades. Crea la primera desde Oportunidades/Pipeline.',
    },
    {
      titulo: 'Hay integraciones (canales) activadas',
      hecho: canalesActivados.length > 0,
      detalleHecho: `${canalesActivados.length} activo(s): ${canalesActivados.join(', ')}.`,
      detalleFalta: 'Ningún canal está activado en este navegador. Activa uno en Integraciones para probar la recepción de mensajes.',
    },
    {
      titulo: 'Hay agentes activados',
      hecho: agentesActivados.length > 0,
      detalleHecho: `${agentesActivados.length} activo(s): ${agentesActivados.join(', ')}.`,
      detalleFalta: 'Ningún agente está activado en este navegador. Activa uno en Agentes para probar el asistente.',
    },
  ];
  const completados = pasos.filter((paso) => paso.hecho).length;

  // --- Reinicio de la demo local ---
  // `useIntegrationsSettings` sí expone `setSettings`, así que el reinicio
  // es real: volvemos a los valores por defecto y el hook los guarda en
  // localStorage solo (clave de integraciones de este navegador).
  function handleReset() {
    setSettings(structuredClone(DEFAULT_SETTINGS));
    setConfirmandoReset(false);
    setResetHecho(true);
  }

  return (
    <div className="settingscfg-root">
      <header className="page-header">
        <div>
          <p className="page-header__eyebrow">Configuración</p>
          <h1>Configuración</h1>
          <p>
            Diagnóstico de esta instalación: qué está configurado en Supabase y qué pasos del
            arranque ya están hechos, según los datos reales de tu cuenta y de este navegador.
          </p>
        </div>
      </header>

      {/* ---------- Estado de Supabase ---------- */}
      <section className="card settingscfg-panel" aria-labelledby="settingscfg-supabase-title">
        <div className="settingscfg-head">
          <h2 id="settingscfg-supabase-title">Estado de Supabase</h2>
          <p>
            Solo se muestra si cada pieza está configurada (sí/no). Por seguridad aquí nunca
            aparece ninguna llave.
          </p>
        </div>

        <dl className="settingscfg-rows">
          <div className="settingscfg-row">
            <dt>Variables de entorno completas</dt>
            <dd>
              <span className="settingscfg-value">{supabaseConfig.ok ? 'Sí' : 'No'}</span>
            </dd>
          </div>
          <div className="settingscfg-row">
            <dt>URL de Supabase configurada</dt>
            <dd>
              <span className="settingscfg-value">{urlConfigurada ? 'Sí' : 'No'}</span>
            </dd>
          </div>
          <div className="settingscfg-row">
            <dt>Llave publicable configurada</dt>
            <dd>
              <span className="settingscfg-value">{llavePublicableConfigurada ? 'Sí' : 'No'}</span>
            </dd>
          </div>
          <div className="settingscfg-row">
            <dt>Variables faltantes o inválidas</dt>
            <dd className="settingscfg-value">
              {variablesFaltantes.length > 0 ? (
                variablesFaltantes.map((nombre) => (
                  <code key={nombre} className="settingscfg-code">
                    {nombre}
                  </code>
                ))
              ) : (
                'Ninguna'
              )}
            </dd>
          </div>
          <div className="settingscfg-row">
            <dt>Proyecto según Integraciones</dt>
            <dd className="settingscfg-value">
              {settings.supabaseUrl.trim() === '' ? (
                'Sin URL guardada en este navegador (captúrala en Integraciones).'
              ) : hostGuardado === null ? (
                'La URL guardada en Integraciones no es válida como URL.'
              ) : (
                `URL guardada en este navegador: ${hostGuardado}.`
              )}
            </dd>
          </div>
        </dl>
        <p className="settingscfg-note">
          La URL guardada en Integraciones vive solo en este navegador (demo local) y sirve para
          armar las direcciones de webhook; la conexión real de la app usa las variables de
          entorno del despliegue.
        </p>
      </section>

      {/* ---------- Checklist de arranque ---------- */}
      <section className="card settingscfg-panel" aria-labelledby="settingscfg-checklist-title">
        <div className="settingscfg-head">
          <h2 id="settingscfg-checklist-title">Primeros pasos</h2>
          <p>
            {completados} de {pasos.length} pasos completados, según tus datos actuales.
          </p>
        </div>

        <ol className="settingscfg-steps">
          {pasos.map((paso) => (
            <li
              key={paso.titulo}
              className={`settingscfg-step${paso.hecho ? ' settingscfg-step--done' : ''}`}
            >
              <span className="settingscfg-step-mark" aria-hidden="true">
                {paso.hecho ? '✓' : '…'}
              </span>
              <div className="settingscfg-step-body">
                <strong>{paso.titulo}</strong>
                <p>{paso.hecho ? paso.detalleHecho : paso.detalleFalta}</p>
              </div>
              <span
                className={`settingscfg-badge${paso.hecho ? ' settingscfg-badge--done' : ' settingscfg-badge--pending'}`}
              >
                {paso.hecho ? '✓ Hecho' : 'Pendiente'}
              </span>
            </li>
          ))}
        </ol>
      </section>

      {/* ---------- Seguridad (informativo) ---------- */}
      <section className="card settingscfg-panel" aria-labelledby="settingscfg-security-title">
        <div className="settingscfg-head">
          <h2 id="settingscfg-security-title">Seguridad: cómo está configurado</h2>
          <p>Resumen informativo de lo ya aplicado. Esta sección no cambia nada.</p>
        </div>
        <ul className="settingscfg-security-list">
          <li>
            <strong>RLS por dueño (Supabase):</strong> cada fila de contactos, conversaciones,
            mensajes y oportunidades lleva un <code className="settingscfg-code">owner_id</code> y
            las políticas de la migración <code className="settingscfg-code">20261220190000_auth_owner_rls.sql</code>{' '}
            solo permiten a cada usuario autenticado leer y modificar sus propias filas.
          </li>
          <li>
            <strong>Secretos solo en el servidor:</strong> el frontend usa únicamente la llave
            publicable; los secretos (llave de servicio, tokens de canales e IA) viven en las
            variables de entorno de las funciones del servidor, nunca en el navegador. Los ajustes
            de Integraciones de esta demo guardan tokens solo en el{' '}
            <code className="settingscfg-code">localStorage</code> de este navegador.
          </li>
          <li>
            <strong>Token de acceso a la CLI (Supabase):</strong> el token usado para administrar
            el proyecto tiene expiración el 2026-12-27. Antes de esa fecha hay que renovarlo en
            Supabase (Project Settings → API) y actualizarlo donde se use; no se guarda en esta app.
          </li>
          <li>
            <strong>Sin botones desde aquí:</strong> cambiar políticas, secretos o tokens se hace
            en el panel de Supabase/Vercel, no desde esta pantalla.
          </li>
        </ul>
      </section>

      {/* ---------- Recursos oficiales ---------- */}
      <section className="card settingscfg-panel" aria-labelledby="settingscfg-resources-title">
        <div className="settingscfg-head">
          <h2 id="settingscfg-resources-title">Recursos oficiales</h2>
          <p>Documentación oficial de cada servicio, rotulada por fase del proyecto.</p>
        </div>
        <div className="settingscfg-links-grid">
          {RECURSOS.map((recurso) => (
            <article key={recurso.url} className="settingscfg-link-card">
              <span className="settingscfg-phase">{recurso.fase}</span>
              <h3>{recurso.nombre}</h3>
              <p>{recurso.descripcion}</p>
              <p className="settingscfg-note">{recurso.uso}</p>
              <a href={recurso.url} target="_blank" rel="noreferrer">
                Abrir documentación oficial
              </a>
            </article>
          ))}
        </div>
      </section>

      {/* ---------- Reinicio de la demo local ---------- */}
      <section className="card settingscfg-panel" aria-labelledby="settingscfg-reset-title">
        <div className="settingscfg-head">
          <h2 id="settingscfg-reset-title">Reiniciar la demo local</h2>
          <p>
            Limpia <strong>solo</strong> la configuración de integraciones guardada en este
            navegador (canales, agentes y URL de Supabase de la demo) y la vuelve a los valores
            por defecto. No borra tus contactos, conversaciones ni oportunidades de Supabase.
          </p>
        </div>

        {resetHecho && !confirmandoReset && (
          <p className="settingscfg-result" role="status">
            Demo local reiniciada: la configuración de integraciones volvió a sus valores por
            defecto en este navegador.
          </p>
        )}

        {confirmandoReset ? (
          <div className="settingscfg-reset-confirm">
            <p>
              <strong>¿Seguro?</strong> Se perderán los canales, agentes y la URL que tengas
              capturados en Integraciones en este navegador. Tus datos del CRM no se tocan.
            </p>
            <div className="settingscfg-reset-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setConfirmandoReset(false)}
              >
                Cancelar
              </button>
              <button type="button" className="btn btn-primary" onClick={handleReset}>
                Sí, reiniciar demo local
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setResetHecho(false);
              setConfirmandoReset(true);
            }}
          >
            Reiniciar configuración de integraciones (solo este navegador)
          </button>
        )}
      </section>
    </div>
  );
}
