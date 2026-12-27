/**
 * POST /api/telegram/webhook — receptor de Telegram en Vercel.
 *
 * Variables de servidor requeridas (Settings → Environment Variables):
 *   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, CRM_OWNER_ID,
 *   TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET
 * La propia app también usa SUPABASE_ANON_KEY para validar la sesión del
 * operador en /api/telegram/send.
 *
 * URL pública del webhook (sin secretos):
 *   https://nexo-crm-e1602.vercel.app/api/telegram/webhook
 *
 * Contrato con Telegram:
 *   - Valida el secreto en el header `x-telegram-bot-api-secret-token`
 *     (y, por compatibilidad, en `?k=`). Sin secreto correcto → 401.
 *   - Responde 200 RÁPIDO: solo valida el secreto y encola el procesado
 *     con `waitUntil`. Telegram nunca espera a la BD (eso causaba
 *     "Read timeout expired" con 3 updates pendientes).
 *   - Idempotencia: `tg-in-<update_id>` como clave única de la cola;
 *     si Telegram reintenta el mismo update, no se duplica el mensaje.
 *
 * Rotación del secreto:
 *   1. Genera un valor nuevo y ponlo en TELEGRAM_WEBHOOK_SECRET (Vercel).
 *   2. Redepliega.
 *   3. Ejecuta setWebhook con secret_token = valor nuevo.
 *   4. El secreto viejo deja de servir en cuanto se redepliega (401).
 */
import {
  clienteDesdeEntorno,
  encolarSaliente,
  guardarEntranteTelegram,
  procesarColaSaliente,
  responderBienvenidaTelegram,
} from '../../lib/channels/crm.ts';
import { parseTelegramUpdate } from '../../lib/channels/telegram.ts';
import { waitUntil } from '@vercel/functions';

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

/** Procesado completo (fuera de la ruta crítica del ack). Nunca lanza. */
async function procesarEnSegundoPlano(entrante: ReturnType<typeof parseTelegramUpdate>): Promise<void> {
  if (!entrante) return;
  try {
    const cliente = clienteDesdeEntorno({
      SUPABASE_URL: process.env.SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
      CRM_OWNER_ID: process.env.CRM_OWNER_ID,
      TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
    });

    // Idempotencia ANTES de guardar: si Telegram reenvía el mismo update,
    // la clave tg-in-<update_id> ya existirá y no duplicamos el mensaje.
    const claveEntrada = `tg-in-${entrante.updateId || `${entrante.chatId}-${Date.now()}`}`;
    const { supabase } = cliente;
    const { data: yaGuardado } = await supabase
      .from('outbound_messages')
      .select('id')
      .eq('idempotency_key', claveEntrada)
      .maybeSingle();
    if (yaGuardado) return;

    const { contactId, conversationId } = await guardarEntranteTelegram(cliente, entrante);

    await encolarSaliente(cliente, {
      conversationId,
      contactId,
      canal: 'Telegram',
      externalRef: entrante.chatId,
      text: entrante.texto,
      idempotencyKey: claveEntrada,
    }).catch(() => undefined);

    await responderBienvenidaTelegram(cliente, conversationId, entrante.chatId, entrante.texto);
    // Drena salientes vencidos (reintentos) aprovechando la actividad.
    await procesarColaSaliente(cliente, { limite: 10 });
  } catch (error) {
    console.error(
      '[telegram-webhook] procesado en fondo falló:',
      error instanceof Error ? error.message : error,
    );
  }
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
      return json(200, { ok: true, ignored: true });
    }

    // Ack inmediato: el guardado ocurre después, sin bloquear a Telegram.
    waitUntil(procesarEnSegundoPlano(entrante));
    return json(200, { ok: true, accepted: true, updateId: entrante.updateId });
  } catch (error) {
    const detalle = error instanceof Error ? error.message : 'Error interno';
    console.error('[telegram-webhook] Error:', detalle);
    return json(500, { ok: false, error: detalle });
  }
}
