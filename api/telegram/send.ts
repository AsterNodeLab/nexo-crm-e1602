/**
 * POST /api/telegram/send — salida desde el CRM hacia Telegram (Vercel).
 *
 * La invoca la app con la sesión del operador:
 *   Authorization: Bearer <JWT de Supabase Auth>
 *   Body: { chatId: string, text: string, conversationId?: string,
 *           idempotencyKey?: string }
 *
 * Flujo: valida la sesión → encola en `outbound_messages` (durable) →
 * procesa la cola de inmediato → responde el estado real del envío.
 * Si Telegram falla, el mensaje NO se pierde: queda 'retrying' y se
 * reintenta en el siguiente flush (entrada de webhook o nuevo envío).
 */
import {
  clienteDesdeEntorno,
  encolarSaliente,
  procesarColaSaliente,
} from '../../lib/channels/crm.ts';
import { createClient } from '@supabase/supabase-js';

export const config = { runtime: 'nodejs' };

type Peticion = {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
};

function json(estado: number, cuerpo: unknown): Response {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function operadorValido(req: Peticion): Promise<boolean> {
  const cabecera = req.headers.authorization ?? req.headers.Authorization ?? '';
  const jwt = typeof cabecera === 'string' && cabecera.startsWith('Bearer ')
    ? cabecera.slice(7).trim()
    : '';
  if (!jwt) return false;
  const url = process.env.SUPABASE_URL ?? '';
  const anonKey = process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '';
  if (!url || !anonKey) return false;
  const cliente = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
  const { data, error } = await cliente.auth.getUser(jwt);
  return !error && !!data.user;
}

export default async function handler(req: Peticion): Promise<Response> {
  try {
    if (req.method !== 'POST') {
      return json(405, { ok: false, error: 'Método no permitido: usa POST.' });
    }
    if (!(await operadorValido(req))) {
      return json(401, { ok: false, error: 'Se requiere una sesión válida del operador.' });
    }

    const cuerpo = (req.body ?? {}) as {
      chatId?: unknown;
      text?: unknown;
      conversationId?: unknown;
      idempotencyKey?: unknown;
    };
    const chatId = typeof cuerpo.chatId === 'string' ? cuerpo.chatId.trim() : '';
    const texto = typeof cuerpo.text === 'string' ? cuerpo.text.trim() : '';
    if (!chatId || !texto) {
      return json(400, { ok: false, error: 'Faltan chatId o text.' });
    }

    const cliente = clienteDesdeEntorno({
      SUPABASE_URL: process.env.SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
      CRM_OWNER_ID: process.env.CRM_OWNER_ID,
      TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
    });

    const clave =
      typeof cuerpo.idempotencyKey === 'string' && cuerpo.idempotencyKey
        ? cuerpo.idempotencyKey
        : `tg-out-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    const { id } = await encolarSaliente(cliente, {
      conversationId: typeof cuerpo.conversationId === 'string' ? cuerpo.conversationId : null,
      canal: 'Telegram',
      externalRef: chatId,
      text: texto,
      idempotencyKey: clave,
    });

    const { enviados } = await procesarColaSaliente(cliente, { limite: 10 });

    const { data: fila } = await cliente.supabase
      .from('outbound_messages')
      .select('status, attempts, provider_message_id, last_error')
      .eq('id', id)
      .maybeSingle();

    const estado = (fila as { status?: string } | null)?.status ?? 'pending';
    return json(200, {
      ok: true,
      id,
      status: estado,
      delivered: estado === 'sent',
      flushed: enviados,
    });
  } catch (error) {
    const detalle = error instanceof Error ? error.message : 'Error interno';
    console.error('[telegram-send] Error:', detalle);
    return json(500, { ok: false, error: detalle });
  }
}
