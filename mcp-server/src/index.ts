#!/usr/bin/env node
/**
 * Servidor MCP local de Nexo CRM (transporte stdio).
 *
 * ════════════════════════════════════════════════════════════════════════
 * ADVERTENCIA DE SEGURIDAD — LEE ANTES DE EJECUTAR
 * ════════════════════════════════════════════════════════════════════════
 * Este proceso se conecta a Supabase con la llave `service_role`, que OMITE
 * todas las políticas de Row Level Security (RLS): es una llave maestra con
 * acceso total a la base.
 *
 * Por eso este servidor debe correr SOLO localmente, en una computadora
 * confiable, y hablar por stdio con el cliente local (Claude Desktop,
 * Cursor, etc.). NUNCA lo expongas a internet, no lo montes en un servidor
 * público ni lo compartas por red —y menos con MCP_ALLOW_WRITES=true—:
 * cualquiera que llegue a él podría leer, crear y modificar todo el CRM.
 *
 * Las credenciales van únicamente en variables de entorno (o en el archivo
 * .env local de esta carpeta, que está fuera de git). JAMÁS las escribas
 * en el código.
 * ════════════════════════════════════════════════════════════════════════
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';

/**
 * Carga un .env local sencillo (CLAVE=valor por línea) si no hay variables
 * ya definidas en el entorno. Sirve para desarrollo local sin dependencias
 * extra; en producción se prefieren las variables del sistema.
 * OJO: stdio usa stdout para el protocolo MCP, así que nada de console.log.
 */
function cargarEnvLocal(): void {
  const candidatos = [
    join(process.cwd(), '.env'),
    join(dirname(fileURLToPath(import.meta.url)), '..', '.env'),
  ];
  for (const ruta of candidatos) {
    if (!existsSync(ruta)) continue;
    const contenido = readFileSync(ruta, 'utf8');
    for (const lineaCruda of contenido.split(/\r?\n/)) {
      const linea = lineaCruda.trim();
      if (!linea || linea.startsWith('#')) continue;
      const igual = linea.indexOf('=');
      if (igual <= 0) continue;
      const clave = linea.slice(0, igual).trim();
      let valor = linea.slice(igual + 1).trim();
      if (
        (valor.startsWith('"') && valor.endsWith('"')) ||
        (valor.startsWith("'") && valor.endsWith("'"))
      ) {
        valor = valor.slice(1, -1);
      }
      if (process.env[clave] === undefined) {
        process.env[clave] = valor;
      }
    }
    break;
  }
}

cargarEnvLocal();

const SUPABASE_URL = process.env.SUPABASE_URL?.trim() ?? '';
const SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
const ALLOW_WRITES = process.env.MCP_ALLOW_WRITES?.trim() === 'true';

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error(
    '[nexo-crm-mcp] Faltan variables de entorno: define SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (en el entorno o en mcp-server/.env). Ver .env.example.',
  );
  process.exit(1);
}

// Cliente con service_role: SOLO desde el entorno, pensado para uso local.
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Valores permitidos por los CHECK de supabase/schema.sql (en español).
const FUENTES_CONTACTO = [
  'WhatsApp',
  'Instagram',
  'Facebook',
  'Telegram',
  'Correo',
  'Referido',
  'Sitio web',
] as const;
const CANALES_CONVERSACION = [
  'WhatsApp',
  'Instagram',
  'Facebook',
  'Telegram',
  'Correo',
] as const;
const ESTADOS_CONVERSACION = ['Abierta', 'Pendiente', 'Resuelta'] as const;
const PRIORIDADES = ['Baja', 'Media', 'Alta'] as const;
const ETAPAS_OPORTUNIDAD = [
  'Nuevo prospecto',
  'Contactado',
  'En negociación',
  'Ganado',
  'Perdido',
] as const;

type Fila = Record<string, unknown>;

function textoResultado(datos: unknown, esError = false) {
  return {
    content: [
      { type: 'text' as const, text: JSON.stringify(datos, null, 2) },
    ],
    ...(esError ? { isError: true } : {}),
  };
}

function mensajeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const mensaje = (error as { message?: unknown }).message;
    if (typeof mensaje === 'string') return mensaje;
  }
  return String(error);
}

/** Envuelve el error de supabase-js en un mensaje legible en español. */
function errorSupabase(error: {
  message: string;
  code?: string;
  details?: string;
  hint?: string;
}): Error {
  const partes = [`la base de datos respondió con un error: ${error.message}`];
  if (error.code) partes.push(`(código ${error.code})`);
  if (error.details) partes.push(error.details);
  if (error.hint) partes.push(`Pista: ${error.hint}`);
  return new Error(partes.join(' '));
}

/** Las escrituras están registradas pero bloqueadas salvo MCP_ALLOW_WRITES=true. */
function bloqueoEscritura() {
  return textoResultado(
    {
      error:
        'Escritura bloqueada: este servidor MCP está en modo de solo lectura. ' +
        'Si aceptas que el agente externo modifique el CRM, pon MCP_ALLOW_WRITES=true en el entorno (o en mcp-server/.env) y reinicia el servidor. ' +
        'Hazlo solo en una computadora confiable: el proceso usa la llave service_role localmente.',
    },
    true,
  );
}

// ── Conversión snake_case (BD) → camelCase (salida para el agente) ──
function mapearContacto(fila: Fila) {
  return {
    id: fila.id,
    fullName: fila.full_name,
    email: fila.email,
    phone: fila.phone,
    company: fila.company,
    source: fila.source,
    tags: fila.tags,
    notes: fila.notes,
    createdAt: fila.created_at,
    updatedAt: fila.updated_at,
  };
}

function mapearMensaje(fila: Fila) {
  return {
    id: fila.id,
    conversationId: fila.conversation_id,
    sender: fila.sender,
    text: fila.text,
    sentAt: fila.sent_at,
  };
}

function mapearConversacion(fila: Fila) {
  const contacto =
    typeof fila.contacts === 'object' && fila.contacts !== null
      ? (fila.contacts as Fila)
      : null;
  return {
    id: fila.id,
    contactId: fila.contact_id,
    contactName: contacto?.full_name ?? null,
    contactEmail: contacto?.email ?? null,
    channel: fila.channel,
    lastMessageAt: fila.last_message_at,
    priority: fila.priority,
    status: fila.status,
    tags: fila.tags,
    createdAt: fila.created_at,
    updatedAt: fila.updated_at,
  };
}

function mapearOportunidad(fila: Fila) {
  return {
    id: fila.id,
    name: fila.name,
    contactId: fila.contact_id,
    estimatedValue:
      fila.estimated_value === null || fila.estimated_value === undefined
        ? 0
        : Number(fila.estimated_value),
    stage: fila.stage,
    notes: fila.notes,
    createdAt: fila.created_at,
    updatedAt: fila.updated_at,
  };
}

const limiteConTope = (valor?: number) =>
  Math.min(Math.max(valor ?? 25, 1), 100);

const servidor = new McpServer({ name: 'nexo-crm', version: '0.1.0' });

// ───────────────────────── Herramientas de lectura ─────────────────────────

servidor.tool(
  'list_contacts',
  'Lista contactos del CRM Nexo. Puedes filtrar por origen (source) y limitar la cantidad.',
  {
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .describe('Máximo de contactos a devolver (default 25, tope 100).'),
    source: z
      .enum(FUENTES_CONTACTO)
      .optional()
      .describe('Origen del contacto, con los valores exactos del CRM.'),
  },
  async ({ limit, source }) => {
    try {
      let consulta = supabase
        .from('contacts')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limiteConTope(limit));
      if (source) consulta = consulta.eq('source', source);
      const { data, error } = await consulta;
      if (error) throw errorSupabase(error);
      return textoResultado((data ?? []).map((fila) => mapearContacto(fila as Fila)));
    } catch (error) {
      return textoResultado({ error: mensajeError(error) }, true);
    }
  },
);

servidor.tool(
  'get_contact',
  'Obtiene un contacto por su UUID o por su correo electrónico exacto.',
  {
    idOrEmail: z
      .string()
      .min(1)
      .describe('UUID del contacto o su correo electrónico.'),
  },
  async ({ idOrEmail }) => {
    try {
      const esCorreo = idOrEmail.includes('@');
      const { data, error } = await supabase
        .from('contacts')
        .select('*')
        .eq(esCorreo ? 'email' : 'id', idOrEmail)
        .maybeSingle();
      if (error) throw errorSupabase(error);
      if (!data) {
        return textoResultado(
          { error: `No se encontró ningún contacto con «${idOrEmail}».` },
          true,
        );
      }
      return textoResultado(mapearContacto(data as Fila));
    } catch (error) {
      return textoResultado({ error: mensajeError(error) }, true);
    }
  },
);

servidor.tool(
  'list_conversations',
  'Lista conversaciones recientes (con nombre y correo del contacto). Filtra por estado o canal.',
  {
    status: z.enum(ESTADOS_CONVERSACION).optional().describe('Estado: Abierta, Pendiente o Resuelta.'),
    channel: z.enum(CANALES_CONVERSACION).optional().describe('Canal: WhatsApp, Instagram, Facebook, Telegram o Correo.'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .describe('Máximo de conversaciones a devolver (default 25, tope 100).'),
  },
  async ({ status, channel, limit }) => {
    try {
      let consulta = supabase
        .from('conversations')
        .select('*, contacts(full_name, email)')
        .order('last_message_at', { ascending: false })
        .limit(limiteConTope(limit));
      if (status) consulta = consulta.eq('status', status);
      if (channel) consulta = consulta.eq('channel', channel);
      const { data, error } = await consulta;
      if (error) throw errorSupabase(error);
      return textoResultado(
        (data ?? []).map((fila) => mapearConversacion(fila as Fila)),
      );
    } catch (error) {
      return textoResultado({ error: mensajeError(error) }, true);
    }
  },
);

servidor.tool(
  'get_conversation',
  'Obtiene una conversación por su UUID, junto con todos sus mensajes en orden cronológico.',
  {
    id: z.string().min(1).describe('UUID de la conversación.'),
  },
  async ({ id }) => {
    try {
      const { data, error } = await supabase
        .from('conversations')
        .select('*, contacts(full_name, email)')
        .eq('id', id)
        .maybeSingle();
      if (error) throw errorSupabase(error);
      if (!data) {
        return textoResultado(
          { error: `No se encontró ninguna conversación con id «${id}».` },
          true,
        );
      }
      const { data: mensajes, error: errorMensajes } = await supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', id)
        .order('sent_at', { ascending: true });
      if (errorMensajes) throw errorSupabase(errorMensajes);
      return textoResultado({
        ...mapearConversacion(data as Fila),
        messages: (mensajes ?? []).map((fila) => mapearMensaje(fila as Fila)),
      });
    } catch (error) {
      return textoResultado({ error: mensajeError(error) }, true);
    }
  },
);

servidor.tool(
  'list_opportunities',
  'Lista oportunidades comerciales (pipeline). Puedes filtrar por etapa.',
  {
    stage: z.enum(ETAPAS_OPORTUNIDAD).optional().describe('Etapa del pipeline.'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .describe('Máximo de oportunidades a devolver (default 25, tope 100).'),
  },
  async ({ stage, limit }) => {
    try {
      let consulta = supabase
        .from('opportunities')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limiteConTope(limit));
      if (stage) consulta = consulta.eq('stage', stage);
      const { data, error } = await consulta;
      if (error) throw errorSupabase(error);
      return textoResultado(
        (data ?? []).map((fila) => mapearOportunidad(fila as Fila)),
      );
    } catch (error) {
      return textoResultado({ error: mensajeError(error) }, true);
    }
  },
);

servidor.tool(
  'pipeline_summary',
  'Resumen del pipeline: conteo de oportunidades y suma estimada (MXN) por cada etapa, más totales.',
  {},
  async () => {
    try {
      const { data, error } = await supabase
        .from('opportunities')
        .select('stage, estimated_value')
        .limit(1000);
      if (error) throw errorSupabase(error);
      const porEtapa = new Map<string, { count: number; totalMxn: number }>(
        ETAPAS_OPORTUNIDAD.map((etapa) => [etapa, { count: 0, totalMxn: 0 }]),
      );
      for (const fila of (data ?? []) as Fila[]) {
        const etapa = String(fila.stage ?? '');
        const acumulado = porEtapa.get(etapa) ?? { count: 0, totalMxn: 0 };
        acumulado.count += 1;
        acumulado.totalMxn += Number(fila.estimated_value ?? 0) || 0;
        porEtapa.set(etapa, acumulado);
      }
      const etapas = [...porEtapa.entries()].map(([stage, valores]) => ({
        stage,
        count: valores.count,
        totalMxn: Math.round(valores.totalMxn * 100) / 100,
      }));
      return textoResultado({
        currency: 'MXN',
        totalOpportunities: etapas.reduce((suma, etapa) => suma + etapa.count, 0),
        totalEstimatedMxn:
          Math.round(
            etapas.reduce((suma, etapa) => suma + etapa.totalMxn, 0) * 100,
          ) / 100,
        stages: etapas,
      });
    } catch (error) {
      return textoResultado({ error: mensajeError(error) }, true);
    }
  },
);

// ───────────────────── Herramientas de escritura (bloqueadas) ─────────────────────

servidor.tool(
  'create_contact',
  'Crea un contacto nuevo. BLOQUEADA salvo MCP_ALLOW_WRITES=true.',
  {
    fullName: z.string().min(1).describe('Nombre completo.'),
    email: z.string().email().describe('Correo electrónico único.'),
    phone: z.string().optional(),
    company: z.string().optional(),
    source: z.enum(FUENTES_CONTACTO).optional().describe('Default: Sitio web.'),
    tags: z.array(z.string()).optional(),
    notes: z.string().optional(),
  },
  async ({ fullName, email, phone, company, source, tags, notes }) => {
    if (!ALLOW_WRITES) return bloqueoEscritura();
    try {
      const { data, error } = await supabase
        .from('contacts')
        .insert({
          full_name: fullName.trim(),
          email: email.trim(),
          phone: phone ?? '',
          company: company ?? '',
          source: source ?? 'Sitio web',
          tags: tags ?? [],
          notes: notes ?? '',
        })
        .select('*')
        .single();
      if (error) throw errorSupabase(error);
      return textoResultado(mapearContacto(data as Fila));
    } catch (error) {
      return textoResultado({ error: mensajeError(error) }, true);
    }
  },
);

servidor.tool(
  'create_conversation',
  'Crea una conversación nueva y, si viene initialText, su primer mensaje. BLOQUEADA salvo MCP_ALLOW_WRITES=true.',
  {
    contactId: z.string().min(1).describe('UUID del contacto.'),
    channel: z.enum(CANALES_CONVERSACION),
    priority: z.enum(PRIORIDADES).optional().describe('Default: Media.'),
    tags: z.array(z.string()).optional(),
    initialText: z.string().optional().describe('Texto del primer mensaje (del contacto).'),
  },
  async ({ contactId, channel, priority, tags, initialText }) => {
    if (!ALLOW_WRITES) return bloqueoEscritura();
    try {
      const ahora = new Date().toISOString();
      const { data: conversacion, error } = await supabase
        .from('conversations')
        .insert({
          contact_id: contactId,
          channel,
          priority: priority ?? 'Media',
          status: 'Abierta',
          tags: tags ?? [],
          last_message_at: ahora,
        })
        .select('*')
        .single();
      if (error) throw errorSupabase(error);

      let mensaje: ReturnType<typeof mapearMensaje> | null = null;
      if (initialText?.trim()) {
        const { data: creado, error: errorMensaje } = await supabase
          .from('messages')
          .insert({
            conversation_id: (conversacion as Fila).id,
            sender: 'contact',
            text: initialText.trim(),
            sent_at: ahora,
          })
          .select('*')
          .single();
        if (errorMensaje) {
          // No dejar una conversación vacía a medias: se revierte la creación.
          await supabase
            .from('conversations')
            .delete()
            .eq('id', (conversacion as Fila).id);
          throw errorSupabase(errorMensaje);
        }
        mensaje = mapearMensaje(creado as Fila);
      }
      return textoResultado({
        ...mapearConversacion(conversacion as Fila),
        messages: mensaje ? [mensaje] : [],
      });
    } catch (error) {
      return textoResultado({ error: mensajeError(error) }, true);
    }
  },
);

servidor.tool(
  'add_message',
  'Agrega un mensaje del agente a una conversación y actualiza lastMessageAt. BLOQUEADA salvo MCP_ALLOW_WRITES=true.',
  {
    conversationId: z.string().min(1).describe('UUID de la conversación.'),
    text: z.string().min(1).describe('Texto del mensaje.'),
  },
  async ({ conversationId, text }) => {
    if (!ALLOW_WRITES) return bloqueoEscritura();
    try {
      const ahora = new Date().toISOString();
      const { data, error } = await supabase
        .from('messages')
        .insert({
          conversation_id: conversationId,
          sender: 'agent',
          text: text.trim(),
          sent_at: ahora,
        })
        .select('*')
        .single();
      if (error) throw errorSupabase(error);
      const { error: errorActualizar } = await supabase
        .from('conversations')
        .update({ last_message_at: ahora })
        .eq('id', conversationId);
      if (errorActualizar) throw errorSupabase(errorActualizar);
      return textoResultado(mapearMensaje(data as Fila));
    } catch (error) {
      return textoResultado({ error: mensajeError(error) }, true);
    }
  },
);

servidor.tool(
  'move_opportunity',
  'Mueve una oportunidad a otra etapa del pipeline. BLOQUEADA salvo MCP_ALLOW_WRITES=true.',
  {
    id: z.string().min(1).describe('UUID de la oportunidad.'),
    stage: z.enum(ETAPAS_OPORTUNIDAD),
  },
  async ({ id, stage }) => {
    if (!ALLOW_WRITES) return bloqueoEscritura();
    try {
      const { data, error } = await supabase
        .from('opportunities')
        .update({ stage })
        .eq('id', id)
        .select('*')
        .maybeSingle();
      if (error) throw errorSupabase(error);
      if (!data) {
        return textoResultado(
          { error: `No se encontró ninguna oportunidad con id «${id}».` },
          true,
        );
      }
      return textoResultado(mapearOportunidad(data as Fila));
    } catch (error) {
      return textoResultado({ error: mensajeError(error) }, true);
    }
  },
);

async function main(): Promise<void> {
  const transporte = new StdioServerTransport();
  await servidor.connect(transporte);
  console.error(
    `[nexo-crm-mcp] listo por stdio (escrituras ${ALLOW_WRITES ? 'PERMITIDAS' : 'bloqueadas'}).`,
  );
}

main().catch((error: unknown) => {
  console.error('[nexo-crm-mcp] Error al iniciar:', mensajeError(error));
  process.exit(1);
});
