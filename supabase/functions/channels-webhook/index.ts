// ─────────────────────────────────────────────────────────────────────────────
// channels-webhook — recibe mensajes entrantes por canal y los guarda en el CRM.
//
// Despliegue (desde la raíz del proyecto, con la CLI de Supabase enlazada):
//   supabase functions deploy channels-webhook
//
// URL pública resultante:
//   https://TU-PROYECTO.supabase.co/functions/v1/channels-webhook?channel=telegram
//   (channel ∈ whatsapp | telegram | facebook | instagram | web | n8n)
//
// Secretos requeridos (supabase secrets set NOMBRE=valor — ver ../README.md):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  (los inyecta Supabase en cada función)
//   META_VERIFY_TOKEN      token de verificación del webhook de Meta (GET)
//   N8N_INBOUND_SECRET     secreto que n8n envía en el header x-nexo-secret
//
// Dependencia remota única: @supabase/supabase-js@2 vía esm.sh (documentado aquí).
// ─────────────────────────────────────────────────────────────────────────────
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

type Registro = Record<string, unknown>;

function esRegistro(valor: unknown): valor is Registro {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function textoDe(valor: unknown): string {
  return typeof valor === 'string' ? valor : '';
}

function arregloDe(valor: unknown): unknown[] {
  return Array.isArray(valor) ? valor : [];
}

/** Evento ya normalizado, listo para buscar/crear contacto y conversación. */
interface EventoNormalizado {
  canalDb: 'WhatsApp' | 'Instagram' | 'Facebook' | 'Telegram' | 'Correo';
  etiquetaCanal: string;
  externalId: string;
  contactName: string;
  email: string;
  phone: string;
  company: string;
  text: string;
}

const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, x-nexo-secret',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

function json(estado: number, cuerpo: unknown): Response {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

// ── Normalización por canal ──────────────────────────────────────────────────

function normalizarTelegram(payload: Registro): EventoNormalizado | null {
  const mensaje = payload.message;
  if (!esRegistro(mensaje) || !esRegistro(mensaje.chat)) return null;
  const texto = textoDe(mensaje.text);
  if (!texto) return null;
  const desde = esRegistro(mensaje.from) ? mensaje.from : {};
  const nombre = [textoDe(desde.first_name), textoDe(desde.last_name)]
    .filter(Boolean)
    .join(' ')
    .trim();
  const externalId = String(mensaje.chat.id ?? textoDe(desde.id));
  return {
    canalDb: 'Telegram',
    etiquetaCanal: 'telegram',
    externalId,
    contactName:
      nombre ||
      (textoDe(desde.username) ? `@${textoDe(desde.username)}` : `Telegram ${externalId}`),
    email: '',
    phone: '',
    company: '',
    text: texto,
  };
}

function normalizarWhatsApp(payload: Registro): EventoNormalizado[] {
  const eventos: EventoNormalizado[] = [];
  for (const entrada of arregloDe(payload.entry)) {
    if (!esRegistro(entrada)) continue;
    for (const cambio of arregloDe(entrada.changes)) {
      if (!esRegistro(cambio) || !esRegistro(cambio.value)) continue;
      const valor = cambio.value;
      const nombresPorWaId = new Map<string, string>();
      for (const contacto of arregloDe(valor.contacts)) {
        if (!esRegistro(contacto)) continue;
        const perfil = esRegistro(contacto.profile) ? contacto.profile : {};
        nombresPorWaId.set(
          textoDe(contacto.wa_id),
          textoDe(perfil.name),
        );
      }
      for (const mensaje of arregloDe(valor.messages)) {
        if (!esRegistro(mensaje)) continue;
        const texto = esRegistro(mensaje.text) ? textoDe(mensaje.text.body) : '';
        if (!texto) continue;
        const externalId = textoDe(mensaje.from);
        eventos.push({
          canalDb: 'WhatsApp',
          etiquetaCanal: 'whatsapp',
          externalId,
          contactName: nombresPorWaId.get(externalId) || `WhatsApp ${externalId}`,
          email: '',
          phone: externalId,
          company: '',
          text: texto,
        });
      }
    }
  }
  return eventos;
}

function normalizarMetaMessaging(
  payload: Registro,
  canal: 'facebook' | 'instagram',
): EventoNormalizado[] {
  const eventos: EventoNormalizado[] = [];
  const canalDb = canal === 'facebook' ? 'Facebook' : 'Instagram';
  const etiqueta = canal === 'facebook' ? 'Facebook' : 'Instagram';
  for (const entrada of arregloDe(payload.entry)) {
    if (!esRegistro(entrada)) continue;
    for (const item of arregloDe(entrada.messaging)) {
      if (!esRegistro(item) || !esRegistro(item.message)) continue;
      const texto = textoDe(item.message.text);
      if (!texto) continue;
      const remitente = esRegistro(item.sender) ? item.sender : {};
      const externalId = textoDe(remitente.id);
      eventos.push({
        canalDb,
        etiquetaCanal: canal,
        externalId,
        contactName: `${etiqueta} ${externalId}`,
        email: '',
        phone: '',
        company: '',
        text: texto,
      });
    }
  }
  return eventos;
}

function normalizarGenerico(
  payload: Registro,
  canal: string,
): EventoNormalizado | null {
  const texto =
    textoDe(payload.text) || textoDe(payload.message);
  if (!texto) return null;
  // web y n8n no tienen valor propio en el CHECK de conversations.channel
  // ('WhatsApp','Instagram','Facebook','Telegram','Correo'): se registran
  // como 'Correo' con la etiqueta del canal original en tags/notes.
  const canalDb: EventoNormalizado['canalDb'] =
    canal === 'whatsapp'
      ? 'WhatsApp'
      : canal === 'telegram'
        ? 'Telegram'
        : canal === 'facebook'
          ? 'Facebook'
          : canal === 'instagram'
            ? 'Instagram'
            : 'Correo';
  const externalId = textoDe(payload.externalId) || textoDe(payload.phone);
  return {
    canalDb,
    etiquetaCanal: canal,
    externalId,
    contactName:
      textoDe(payload.contactName) ||
      textoDe(payload.name) ||
      textoDe(payload.fullName),
    email: textoDe(payload.email),
    phone: textoDe(payload.phone),
    company: textoDe(payload.company),
    text: texto,
  };
}

function normalizar(
  canal: string,
  payload: Registro,
): EventoNormalizado[] {
  if (canal === 'telegram') {
    const evento = normalizarTelegram(payload);
    return evento ? [evento] : [];
  }
  if (canal === 'whatsapp') {
    const deMeta = normalizarWhatsApp(payload);
    if (deMeta.length > 0) return deMeta;
  }
  if (canal === 'facebook' || canal === 'instagram') {
    const deMeta = normalizarMetaMessaging(payload, canal);
    if (deMeta.length > 0) return deMeta;
  }
  const generico = normalizarGenerico(payload, canal);
  return generico ? [generico] : [];
}

// ── Persistencia ─────────────────────────────────────────────────────────────

type ClienteSupabase = ReturnType<typeof createClient>;

async function buscarOCrearContacto(
  supabase: ClienteSupabase,
  evento: EventoNormalizado,
): Promise<string> {
  const email =
    evento.email.trim().toLowerCase() ||
    `${evento.etiquetaCanal}-${(evento.externalId || 'sin-id').replace(/[^A-Za-z0-9_-]/g, '')}@nexo.local`;
  const nombre =
    evento.contactName.trim() ||
    `Contacto ${evento.etiquetaCanal} ${evento.externalId}`.trim();
  const origen =
    evento.canalDb === 'Correo' &&
    (evento.etiquetaCanal === 'web' || evento.etiquetaCanal === 'n8n')
      ? evento.etiquetaCanal === 'web'
        ? 'Sitio web'
        : 'Referido'
      : evento.canalDb;

  const { data: existente, error: errorBusqueda } = await supabase
    .from('contacts')
    .select('id')
    .eq('email', email)
    .maybeSingle();
  if (errorBusqueda) throw new Error(`al buscar el contacto: ${errorBusqueda.message}`);
  if (existente) return (existente as Registro).id as string;

  const { data: creado, error: errorCrear } = await supabase
    .from('contacts')
    .insert({
      full_name: nombre,
      email,
      phone: evento.phone,
      company: evento.company,
      source: origen,
      tags: [evento.etiquetaCanal],
      notes: `Creado automáticamente por el webhook ${evento.etiquetaCanal} (id externo: ${evento.externalId}).`,
    })
    .select('id')
    .single();
  if (errorCrear) {
    // Carrera típica: otro mensaje creó el contacto entre la búsqueda y el alta.
    if (errorCrear.code === '23505') {
      const { data: trasConflicto } = await supabase
        .from('contacts')
        .select('id')
        .eq('email', email)
        .maybeSingle();
      if (trasConflicto) return (trasConflicto as Registro).id as string;
    }
    throw new Error(`al crear el contacto: ${errorCrear.message}`);
  }
  return (creado as Registro).id as string;
}

async function buscarOReutilizarConversacion(
  supabase: ClienteSupabase,
  contactId: string,
  evento: EventoNormalizado,
): Promise<string> {
  const { data: abierta, error } = await supabase
    .from('conversations')
    .select('id')
    .eq('contact_id', contactId)
    .eq('channel', evento.canalDb)
    .neq('status', 'Resuelta')
    .order('last_message_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`al buscar la conversación: ${error.message}`);
  if (abierta) return (abierta as Registro).id as string;

  const { data: creada, error: errorCrear } = await supabase
    .from('conversations')
    .insert({
      contact_id: contactId,
      channel: evento.canalDb,
      priority: 'Media',
      status: 'Abierta',
      tags: [evento.etiquetaCanal],
      last_message_at: new Date().toISOString(),
    })
    .select('id')
    .single();
  if (errorCrear) throw new Error(`al crear la conversación: ${errorCrear.message}`);
  return (creada as Registro).id as string;
}

async function procesarEvento(
  supabase: ClienteSupabase,
  evento: EventoNormalizado,
): Promise<{ contactId: string; conversationId: string }> {
  const contactId = await buscarOCrearContacto(supabase, evento);
  const conversationId = await buscarOReutilizarConversacion(
    supabase,
    contactId,
    evento,
  );
  const ahora = new Date().toISOString();
  const { error: errorMensaje } = await supabase.from('messages').insert({
    conversation_id: conversationId,
    sender: 'contact',
    text: evento.text,
    sent_at: ahora,
  });
  if (errorMensaje) throw new Error(`al guardar el mensaje: ${errorMensaje.message}`);
  const { error: errorActualizar } = await supabase
    .from('conversations')
    .update({ last_message_at: ahora })
    .eq('id', conversationId);
  if (errorActualizar) {
    throw new Error(`al actualizar la conversación: ${errorActualizar.message}`);
  }
  return { contactId, conversationId };
}

// ── Servidor ─────────────────────────────────────────────────────────────────

Deno.serve(async (req: Request) => {
  try {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });

    const url = new URL(req.url);
    const canal = (url.searchParams.get('channel') ?? '').toLowerCase();

    // Verificación de Meta (GET): hub.mode=subscribe + verify_token + challenge.
    if (req.method === 'GET') {
      const modo = url.searchParams.get('hub.mode');
      const tokenRecibido = url.searchParams.get('hub.verify_token');
      const reto = url.searchParams.get('hub.challenge');
      if (modo === 'subscribe' && reto) {
        const esperado =
          Deno.env.get('META_VERIFY_TOKEN') ??
          Deno.env.get('WEBHOOK_VERIFY_TOKEN') ??
          '';
        if (!esperado || tokenRecibido !== esperado) {
          return json(403, {
            ok: false,
            error: 'Token de verificación inválido para el webhook de Meta.',
          });
        }
        return new Response(reto, {
          status: 200,
          headers: { ...CORS, 'Content-Type': 'text/plain' },
        });
      }
      return json(400, {
        ok: false,
        error: 'Petición GET no reconocida: se esperaba la verificación de Meta.',
      });
    }

    if (req.method !== 'POST') {
      return json(405, { ok: false, error: 'Método no permitido: usa POST.' });
    }

    const canalesValidos = [
      'whatsapp',
      'telegram',
      'facebook',
      'instagram',
      'web',
      'n8n',
    ];
    if (!canalesValidos.includes(canal)) {
      return json(400, {
        ok: false,
        error: `Canal inválido «${canal}». Usa ?channel=whatsapp|telegram|facebook|instagram|web|n8n.`,
      });
    }

    // Solo el canal n8n exige el secreto compartido en el header x-nexo-secret.
    if (canal === 'n8n') {
      const esperado = Deno.env.get('N8N_INBOUND_SECRET') ?? '';
      if (!esperado) {
        return json(500, {
          ok: false,
          error: 'Falta configurar el secreto N8N_INBOUND_SECRET en la función.',
        });
      }
      if (req.headers.get('x-nexo-secret') !== esperado) {
        return json(401, {
          ok: false,
          error: 'Secreto x-nexo-secret inválido para el canal n8n.',
        });
      }
    }

    let payload: unknown;
    try {
      payload = await req.json();
    } catch {
      return json(400, { ok: false, error: 'El cuerpo debe ser JSON válido.' });
    }
    if (!esRegistro(payload)) {
      return json(400, { ok: false, error: 'El payload debe ser un objeto JSON.' });
    }

    const eventos = normalizar(canal, payload);
    if (eventos.length === 0) {
      return json(400, {
        ok: false,
        error: `No se encontró texto de mensaje en el payload para el canal ${canal}. Revisa el formato esperado en supabase/functions/README.md.`,
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRole = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!supabaseUrl || !serviceRole) {
      return json(500, {
        ok: false,
        error: 'Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el entorno de la función.',
      });
    }
    const supabase = createClient(supabaseUrl, serviceRole, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    let ultimo: { contactId: string; conversationId: string } | null = null;
    for (const evento of eventos) {
      ultimo = await procesarEvento(supabase, evento);
    }
    if (!ultimo) {
      return json(400, { ok: false, error: 'No se procesó ningún mensaje.' });
    }
    return json(200, {
      ok: true,
      contactId: ultimo.contactId,
      conversationId: ultimo.conversationId,
      processed: eventos.length,
    });
  } catch (error) {
    const detalle = error instanceof Error ? error.message : String(error);
    console.error('[channels-webhook] Error:', detalle);
    return json(500, { ok: false, error: `Error interno: ${detalle}` });
  }
});
