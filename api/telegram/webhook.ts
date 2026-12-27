/**
 * POST /api/telegram/webhook — receptor de Telegram en Vercel.
 *
 * Secrets de servidor (Vercel → Settings → Environment Variables):
 *   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, CRM_OWNER_ID,
 *   TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET
 *
 * Telegram firma con el secreto en `x-telegram-bot-api-secret-token`;
 * además aceptamos `?k=<secreto>` por compatibilidad con el setup manual.
 * Guarda con idempotencia: la clave `tg-in-<update_id>` evita duplicados
 * si Telegram reintenta la entrega.
 *
 * Prioridad de procesamiento: guarda PRIMERO en Supabase y responde 200
 * rápido; la bienvenida y la cola saliente se procesan después.
 */
import {
  clienteDesdeEntorno,
  encolarSaliente,
  guardarEntranteTelegram,
  procesarColaSaliente,
  responderBienvenidaTelegram,
} from '../../lib/channels/crm.ts';
import { parseTelegramUpdate } from '../../lib/channels/telegram.ts';

export const config = { runtime: 'nodejs' };

type Peticion = {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
};

function json(estado: number, cuerpo: unknown): Response {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'Content-Type': 'application/json' },
  });
}

function secretoValido(req: Peticion, url: URL): boolean {
  const esperado = process.env.TELEGRAM_WEBHOOK_SECRET ?? '';
  if (!esperado) return false;
  const porHeader = req.headers['x-telegram-bot-api-secret-token'];
  const porQuery = url.searchParams.get('k');
  return porHeader === esperado || porQuery === esperado;
}

export default async function handler(req: Peticion): Promise<Response> {
  try {
    if (req.method !== 'POST') {
      return json(405, { ok: false, error: 'Método no permitido: usa POST.' });
    }

    const url = new URL(req.url ?? 'https://nexo-crm-e1602.vercel.app/api/telegram/webhook');
    if (!secretoValido(req, url)) {
      return json(401, { ok: false, error: 'Secreto del webhook inválido.' });
    }

    const entrante = parseTelegramUpdate(req.body);
    if (!entrante) {
      // Updates sin texto (ediciones, callbacks…) se reconocen sin guardar.
      return json(200, { ok: true, ignored: true });
    }

    const cliente = clienteDesdeEntorno({
      SUPABASE_URL: process.env.SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
      CRM_OWNER_ID: process.env.CRM_OWNER_ID,
      TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
    });

    const { contactId, conversationId } = await guardarEntranteTelegram(cliente, entrante);

    // Reintentos de la cola: cada mensaje entrante aprovecha para drenar
    // salientes vencidos (el bot "se despierta" con actividad real).
    await procesarColaSaliente(cliente, { limite: 10 }).catch((error: unknown) => {
      console.error('[telegram-webhook] flush falló:', error instanceof Error ? error.message : error);
    });

    const bienvenida = await responderBienvenidaTelegram(
      cliente,
      conversationId,
      entrante.chatId,
      entrante.texto,
    );

    // Registro idempotente del entrante en la cola como evidencia de entrega
    // (status sent inmediato: el mensaje YA quedó en el CRM; no se reenvía).
    await encolarSaliente(cliente, {
      conversationId,
      contactId,
      canal: 'Telegram',
      externalRef: entrante.chatId,
      text: entrante.texto,
      idempotencyKey: `tg-in-${entrante.updateId || `${conversationId}-${Date.now()}`}`,
    }).catch(() => undefined);

    return json(200, {
      ok: true,
      contactId,
      conversationId,
      processed: 1,
      welcomeSent: bienvenida,
    });
  } catch (error) {
    const detalle = error instanceof Error ? error.message : 'Error interno';
    console.error('[telegram-webhook] Error:', detalle);
    return json(500, { ok: false, error: detalle });
  }
}
