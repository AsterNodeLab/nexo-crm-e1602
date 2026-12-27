/**
 * Persistencia del CRM para los adaptadores de canal.
 *
 * Lo usan la Edge Function `channels-webhook` y las rutas de Vercel
 * (`/api/telegram/*`). Siempre con service_role (solo servidor): por eso
 * cada escritura fija `owner_id` explícito (sin sesión de usuario no hay
 * `auth.uid()`), tomado del secreto `CRM_OWNER_ID`.
 *
 * Incluye la cola durable `outbound_messages`: todo mensaje saliente se
 * encola ANTES de intentar enviarlo; si el proveedor falla, queda en
 * 'retrying' con próxima fecha y lo procesa el siguiente flush.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { enviarTelegram, type MensajeEntrante } from './telegram.ts';

export type CanalDb = 'WhatsApp' | 'Instagram' | 'Facebook' | 'Telegram' | 'Correo';

export interface ClienteServidor {
  supabase: SupabaseClient;
  ownerId: string;
  telegramToken: string;
}

/** Crea el cliente con service_role a partir del entorno (sin valores por defecto). */
export function clienteDesdeEntorno(env: {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  CRM_OWNER_ID?: string;
  TELEGRAM_BOT_TOKEN?: string;
}): ClienteServidor {
  const faltantes = [
    !env.SUPABASE_URL && 'SUPABASE_URL',
    !env.SUPABASE_SERVICE_ROLE_KEY && 'SUPABASE_SERVICE_ROLE_KEY',
    !env.CRM_OWNER_ID && 'CRM_OWNER_ID',
    !env.TELEGRAM_BOT_TOKEN && 'TELEGRAM_BOT_TOKEN',
  ].filter(Boolean) as string[];
  if (faltantes.length > 0) {
    throw new Error(`Faltan variables de servidor: ${faltantes.join(', ')}`);
  }
  return {
    supabase: createClient(env.SUPABASE_URL as string, env.SUPABASE_SERVICE_ROLE_KEY as string, {
      auth: { persistSession: false, autoRefreshToken: false },
    }),
    ownerId: env.CRM_OWNER_ID as string,
    telegramToken: env.TELEGRAM_BOT_TOKEN as string,
  };
}

function emailDerivado(chatId: string): string {
  return `telegram-${chatId.replace(/[^A-Za-z0-9_-]/g, '')}@nexo.local`;
}

/**
 * Guarda un mensaje entrante de Telegram:
 * contacto por correo derivado, conversación abierta reutilizada o nueva,
 * mensaje del cliente y `last_message_at`. Devuelve los ids creados/útiles.
 */
export async function guardarEntranteTelegram(
  cliente: ClienteServidor,
  entrante: MensajeEntrante,
): Promise<{ contactId: string; conversationId: string }> {
  const { supabase, ownerId } = cliente;
  const email = emailDerivado(entrante.chatId);
  const ahora = new Date().toISOString();

  const { data: contactoExistente, error: errorBusqueda } = await supabase
    .from('contacts')
    .select('id')
    .eq('owner_id', ownerId)
    .eq('email', email)
    .maybeSingle();
  if (errorBusqueda) throw new Error(`al buscar el contacto: ${errorBusqueda.message}`);

  let contactId: string;
  if (contactoExistente) {
    contactId = (contactoExistente as { id: string }).id;
  } else {
    const { data: creado, error: errorCrear } = await supabase
      .from('contacts')
      .insert({
        owner_id: ownerId,
        full_name: entrante.nombre,
        email,
        phone: '',
        company: '',
        source: 'Telegram',
        tags: ['telegram'],
        notes: `Creado por el bot de Telegram (chat:${entrante.chatId}).`,
      })
      .select('id')
      .single();
    if (errorCrear) {
      // Carrera: otro proceso creó el contacto entre búsqueda e inserción.
      if (errorCrear.code === '23505') {
        const { data: trasConflicto } = await supabase
          .from('contacts')
          .select('id')
          .eq('owner_id', ownerId)
          .eq('email', email)
          .maybeSingle();
        if (!trasConflicto) throw new Error(`al crear el contacto: ${errorCrear.message}`);
        contactId = (trasConflicto as { id: string }).id;
      } else {
        throw new Error(`al crear el contacto: ${errorCrear.message}`);
      }
    } else {
      contactId = (creado as { id: string }).id;
    }
  }

  const { data: abierta, error: errorConversacion } = await supabase
    .from('conversations')
    .select('id')
    .eq('owner_id', ownerId)
    .eq('contact_id', contactId)
    .eq('channel', 'Telegram')
    .neq('status', 'Resuelta')
    .order('last_message_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (errorConversacion) throw new Error(`al buscar la conversación: ${errorConversacion.message}`);

  let conversationId: string;
  if (abierta) {
    conversationId = (abierta as { id: string }).id;
  } else {
    const { data: creada, error: errorCrearConv } = await supabase
      .from('conversations')
      .insert({
        owner_id: ownerId,
        contact_id: contactId,
        channel: 'Telegram',
        status: 'Abierta',
        priority: 'Media',
        tags: ['telegram'],
        ai_mode: 'copilot',
        last_message_at: ahora,
      })
      .select('id')
      .single();
    if (errorCrearConv) throw new Error(`al crear la conversación: ${errorCrearConv.message}`);
    conversationId = (creada as { id: string }).id;
  }

  const { error: errorMensaje } = await supabase.from('messages').insert({
    owner_id: ownerId,
    conversation_id: conversationId,
    sender: 'contact',
    text: entrante.texto,
    sent_at: ahora,
  });
  if (errorMensaje) throw new Error(`al guardar el mensaje: ${errorMensaje.message}`);

  await supabase
    .from('conversations')
    .update({ last_message_at: ahora })
    .eq('owner_id', ownerId)
    .eq('id', conversationId);

  return { contactId, conversationId };
}

export interface MensajeSaliente {
  id: string;
  conversationId: string | null;
  externalRef: string;
  text: string;
  attempts: number;
  maxAttempts: number;
}

/**
 * Encola un mensaje saliente (idempotente por `idempotency_key`):
 * si la misma clave ya existe, reutiliza la fila en vez de duplicarla.
 */
export async function encolarSaliente(
  cliente: ClienteServidor,
  datos: {
    conversationId: string | null;
    contactId?: string | null;
    canal: CanalDb;
    externalRef: string;
    text: string;
    idempotencyKey: string;
  },
): Promise<{ id: string }> {
  const { supabase, ownerId } = cliente;
  const { data: existente } = await supabase
    .from('outbound_messages')
    .select('id')
    .eq('idempotency_key', datos.idempotencyKey)
    .maybeSingle();
  if (existente) return { id: (existente as { id: string }).id };

  const { data, error } = await supabase
    .from('outbound_messages')
    .insert({
      owner_id: ownerId,
      conversation_id: datos.conversationId,
      contact_id: datos.contactId ?? null,
      channel: datos.canal,
      external_ref: datos.externalRef,
      text: datos.text,
      idempotency_key: datos.idempotencyKey,
      status: 'pending',
    })
    .select('id')
    .single();
  if (error) {
    // Carrera de idempotencia: leer la fila ganadora.
    if (error.code === '23505') {
      const { data: ganadora } = await supabase
        .from('outbound_messages')
        .select('id')
        .eq('idempotency_key', datos.idempotencyKey)
        .maybeSingle();
      if (ganadora) return { id: (ganadora as { id: string }).id };
    }
    throw new Error(`al encolar el mensaje: ${error.message}`);
  }
  return { id: (data as { id: string }).id };
}

/**
 * Procesa la cola: toma mensajes `pending`/`retrying` vencidos del dueño,
 * intenta entregarlos y actualiza su estado con backoff exponencial.
 * Devuelve cuántos quedaron enviados en esta corrida.
 */
export async function procesarColaSaliente(
  cliente: ClienteServidor,
  opciones: { limite?: number } = {},
): Promise<{ procesados: number; enviados: number }> {
  const { supabase, ownerId, telegramToken } = cliente;
  const limite = Math.max(1, opciones.limite ?? 20);
  const ahoraIso = new Date().toISOString();

  const { data, error } = await supabase
    .from('outbound_messages')
    .select('id, conversation_id, external_ref, text, attempts, max_attempts, channel')
    .eq('owner_id', ownerId)
    .in('status', ['pending', 'retrying'])
    .lte('next_attempt_at', ahoraIso)
    .order('next_attempt_at', { ascending: true })
    .limit(limite);
  if (error) throw new Error(`al leer la cola de salida: ${error.message}`);

  const filas = (data ?? []) as Array<{
    id: string;
    conversation_id: string | null;
    external_ref: string;
    text: string;
    attempts: number;
    max_attempts: number;
    channel: CanalDb;
  }>;

  let enviados = 0;
  for (const fila of filas) {
    const intentoNumero = fila.attempts + 1;
    let resultado: { ok: boolean; providerMessageId: string; error: string };

    if (fila.channel === 'Telegram') {
      resultado = await enviarTelegram(telegramToken, fila.external_ref, fila.text, {
        maxIntentos: 2,
      });
    } else {
      resultado = {
        ok: false,
        providerMessageId: '',
        error: `Adaptador ${fila.channel} aún no conectado (Fase 5): el mensaje quedó registrado.`,
      };
    }

    if (resultado.ok) {
      await supabase
        .from('outbound_messages')
        .update({
          status: 'sent',
          attempts: intentoNumero,
          provider_message_id: resultado.providerMessageId,
          last_error: '',
        })
        .eq('id', fila.id);
      enviados += 1;
      continue;
    }

    const agotado = intentoNumero >= fila.max_attempts;
    const backoffSegundos = Math.min(900, 30 * 2 ** Math.min(intentoNumero, 5));
    await supabase
      .from('outbound_messages')
      .update({
        status: agotado ? 'failed' : 'retrying',
        attempts: intentoNumero,
        last_error: resultado.error.slice(0, 500),
        next_attempt_at: new Date(Date.now() + backoffSegundos * 1000).toISOString(),
      })
      .eq('id', fila.id);
  }

  return { procesados: filas.length, enviados };
}

/** Bienvenida automática cuando el usuario inicia el bot con /start. */
export async function responderBienvenidaTelegram(
  cliente: ClienteServidor,
  conversationId: string,
  chatId: string,
  texto: string,
): Promise<boolean> {
  if (!texto.trim().startsWith('/start')) return false;
  await encolarSaliente(cliente, {
    conversationId,
    canal: 'Telegram',
    externalRef: chatId,
    text: '¡Hola! Ya estoy conectado con el equipo de Nexo CRM. Escribe tu mensaje y lo verá una persona del equipo en la bandeja.',
    idempotencyKey: `tg-welcome-${conversationId}-${chatId}`,
  });
  await procesarColaSaliente(cliente, { limite: 5 });
  return true;
}
