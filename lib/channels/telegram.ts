/**
 * Adaptador de Telegram (Bot API) — núcleo compartido.
 *
 * Lo importan:
 *   1. La Edge Function `channels-webhook` (Supabase) — entrada y salida.
 *   2. Las rutas de Vercel (`/api/telegram/webhook`, `/api/telegram/send`).
 *
 * Reglas que este archivo garantiza:
 *   - El token NUNCA se devuelve ni se registra en mensajes de error.
 *   - Envío con timeout y reintentos acotados (backoff exponencial).
 *   - Nada de `console.log` con datos sensibles.
 */

export interface TelegramUpdateLike {
  update_id?: number;
  message?: {
    message_id?: number;
    from?: { id?: number; first_name?: string; last_name?: string; username?: string };
    chat?: { id?: number; type?: string };
    date?: number;
    text?: string;
  };
}

export interface MensajeEntrante {
  /** update_id de Telegram: clave de idempotencia (un mensaje = un update). */
  updateId: number;
  /** chat.id como texto: es el `external_ref` que guardamos en la cola saliente. */
  chatId: string;
  nombre: string;
  texto: string;
}

/** Extrae el primer mensaje de texto de un update de Telegram (o null si no trae). */
export function parseTelegramUpdate(update: unknown): MensajeEntrante | null {
  if (typeof update !== 'object' || update === null) return null;
  const u = update as TelegramUpdateLike;
  const mensaje = u.message;
  if (!mensaje || typeof mensaje.text !== 'string' || !mensaje.text.trim()) return null;
  const chatId = mensaje.chat?.id;
  if (typeof chatId !== 'number') return null;
  const nombre =
    [mensaje.from?.first_name, mensaje.from?.last_name].filter(Boolean).join(' ').trim() ||
    (mensaje.from?.username ? `@${mensaje.from.username}` : `Telegram ${chatId}`);
  return {
    updateId: typeof u.update_id === 'number' ? u.update_id : 0,
    chatId: String(chatId),
    nombre,
    texto: mensaje.text.trim(),
  };
}

export interface ResultadoEnvio {
  ok: boolean;
  providerMessageId: string;
  /** Mensaje de error ya saneado (sin token ni payload). */
  error: string;
  intentos: number;
}

const dormir = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Envía un mensaje al chat de Telegram.
 * Intenta hasta `maxIntentos` veces con backoff 600ms → 1.2s → 2.4s…
 * (solo se reintenta ante errores de red o HTTP 5xx/429; un 4xx como
 * "chat not found" no mejora reintentando y se corta al primer intento).
 */
export async function enviarTelegram(
  token: string,
  chatId: string,
  texto: string,
  opciones: { maxIntentos?: number; timeoutMs?: number } = {},
): Promise<ResultadoEnvio> {
  const maxIntentos = Math.max(1, opciones.maxIntentos ?? 3);
  const timeoutMs = opciones.timeoutMs ?? 10000;
  let ultimoError = 'Sin respuesta de Telegram';

  for (let intento = 1; intento <= maxIntentos; intento += 1) {
    const controlador = new AbortController();
    const temporizador = setTimeout(() => controlador.abort(), timeoutMs);
    try {
      const respuesta = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: texto }),
        signal: controlador.signal,
      });
      clearTimeout(temporizador);

      if (respuesta.ok) {
        const datos = (await respuesta.json().catch(() => null)) as
          | { result?: { message_id?: number } }
          | null;
        return {
          ok: true,
          providerMessageId: String(datos?.result?.message_id ?? ''),
          error: '',
          intentos: intento,
        };
      }

      ultimoError = `Telegram respondió HTTP ${respuesta.status}`;
      const reintentable = respuesta.status === 429 || respuesta.status >= 500;
      if (!reintentable || intento === maxIntentos) {
        return { ok: false, providerMessageId: '', error: ultimoError, intentos: intento };
      }
    } catch (error) {
      clearTimeout(temporizador);
      ultimoError =
        error instanceof Error && error.name === 'AbortError'
          ? `Tiempo de espera agotado (${timeoutMs} ms)`
          : 'No se pudo contactar a Telegram (red)';
      if (intento === maxIntentos) {
        return { ok: false, providerMessageId: '', error: ultimoError, intentos: intento };
      }
    }
    await dormir(600 * 2 ** (intento - 1));
  }

  return { ok: false, providerMessageId: '', error: ultimoError, intentos: maxIntentos };
}
