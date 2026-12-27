import { OPPORTUNITY_STAGES } from '../types';
import type { CrmData, Opportunity, OpportunityStage } from '../types';

/**
 * Herramientas controladas del copiloto: funciones PURAS sobre CrmData.
 *
 * Sin red, sin IA externa y sin inventar datos: solo calculan sobre los
 * contactos, conversaciones y oportunidades que ya están en memoria.
 * Si no hay datos para una pregunta, el texto lo dice honestamente.
 *
 * Limitación conocida: Opportunity no guarda fecha de último movimiento,
 * así que «sin mover» se aproxima con createdAt (cuándo se creó). Es una
 * señal de antigüedad, no una certeza de inactividad.
 */

export type ToolName =
  | 'pipeline_summary'
  | 'waiting_conversations'
  | 'new_contacts'
  | 'ai_usage_hint';

export interface ToolResult {
  title: string;
  text: string;
  /** Nombres de los registros que realmente se muestran en el texto. */
  refs: string[];
}

const moneyFormatter = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  maximumFractionDigits: 0,
});

const dateFormatter = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const ACTIVE_STAGES: readonly OpportunityStage[] = ['Nuevo prospecto', 'Contactado', 'En negociación'];

/** Minúsculas, sin acentos y espacios colapsados, para comparar texto. */
function normalizeText(value: string): string {
  // NFD separa las letras de sus signos diacríticos (acentos, diéresis…);
  // aquí se descartan los codepoints combinantes U+0300 a U+036F.
  const withoutMarks = value
    .normalize('NFD')
    .split('')
    .filter((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      return code < 0x0300 || code > 0x036f;
    })
    .join('');
  return withoutMarks.toLowerCase().trim().replace(/\s+/g, ' ');
}

function formatMoney(value: number): string {
  return moneyFormatter.format(value);
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  return dateFormatter.format(date);
}

function diasDesde(iso: string, ahora: Date): number | null {
  const fecha = new Date(iso).getTime();
  if (Number.isNaN(fecha)) return null;
  return Math.floor((ahora.getTime() - fecha) / 86_400_000);
}

function contactName(data: CrmData, contactId: string): string {
  return data.contacts.find((contact) => contact.id === contactId)?.fullName ?? 'Contacto sin nombre';
}

function truncate(text: string, max = 90): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}…`;
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

/* ============================================================
   Detección de la pregunta frecuente -> herramienta
   ============================================================ */

/**
 * Mapea la pregunta del usuario a una herramienta, o null si ninguna aplica
 * (en ese caso el motor local del Chatbot sigue su camino habitual).
 *
 * Frase a herramienta:
 * - «¿cuántos prospectos nuevos?» / «contactos nuevos» -> new_contacts
 * - «¿quién espera respuesta?» / «contactos que requieren seguimiento»
 *   -> waiting_conversations (espera de respuesta + prioridad Alta +
 *      oportunidades activas viejas, ver ejecutarHerramienta)
 * - «valor del pipeline» / «oportunidades en negociación» -> pipeline_summary
 * - consumo / gasto / tokens de la IA -> ai_usage_hint
 */
export function detectarHerramienta(pregunta: string): ToolName | null {
  const norm = normalizeText(pregunta ?? '');
  if (!norm) return null;

  const mencionaIa =
    norm.includes(' ia') ||
    norm.includes('inteligencia artificial') ||
    norm.includes('openrouter') ||
    norm.includes('copiloto') ||
    norm.includes('chatbot') ||
    norm.includes('agente') ||
    norm.includes('modelo');

  if (
    norm.includes('agent_runs') ||
    norm.includes('control tower') ||
    norm.includes('tokens') ||
    ((norm.includes('consumo') ||
      norm.includes('gasto') ||
      norm.includes('cuesta') ||
      norm.includes('cuestan') ||
      norm.includes('costo')) &&
      (mencionaIa || norm.includes('api')))
  ) {
    return 'ai_usage_hint';
  }

  const pideSeguimiento =
    norm.includes('seguimiento') &&
    (norm.includes('requiere') ||
      norm.includes('necesita') ||
      norm.includes('necesito') ||
      norm.includes('contacto') ||
      norm.includes('oportunidad') ||
      norm.includes('quien') ||
      norm.includes('quienes') ||
      norm.includes('a quien'));

  const esperaRespuesta =
    norm.includes('espera respuesta') ||
    norm.includes('esperando respuesta') ||
    norm.includes('espera una respuesta') ||
    norm.includes('quien espera') ||
    norm.includes('quienes esperan') ||
    norm.includes('estan esperando') ||
    norm.includes('sin responder') ||
    norm.includes('pendiente de respuesta') ||
    norm.includes('pendientes de respuesta') ||
    norm.includes('tengo que responder') ||
    norm.includes('hay que responder') ||
    norm.includes('debo responder a') ||
    norm.includes('a quien responder');

  if (pideSeguimiento || esperaRespuesta) {
    return 'waiting_conversations';
  }

  // «Prospectos nuevos» sin hablar de oportunidades: si la pregunta pide el
  // conteo de la etapa «Nuevo prospecto» con la palabra oportunidad, mejor
  // dejarla al motor local, que ya responde esa etapa con precisión.
  const hablaDeProspectosNuevos =
    (norm.includes('prospecto') && norm.includes('nuevo')) ||
    (norm.includes('nuevos prospectos') && norm.includes('prospecto'));
  const hablaDeContactosNuevos =
    norm.includes('contactos nuevos') ||
    norm.includes('contacto nuevo') ||
    norm.includes('cuantos contactos nuevos');
  if ((hablaDeProspectosNuevos || hablaDeContactosNuevos) && !norm.includes('oportunidad')) {
    return 'new_contacts';
  }

  if (
    norm.includes('pipeline') ||
    (norm.includes('valor') &&
      (norm.includes('oportunidad') || norm.includes('oportunidades'))) ||
    (norm.includes('negociacion') &&
      (norm.includes('oportunidad') ||
        norm.includes('cuant') ||
        norm.includes('hay') ||
        norm.includes('esta') ||
        norm.includes('estan')))
  ) {
    return 'pipeline_summary';
  }

  return null;
}

/* ============================================================
   Herramientas (puras sobre CrmData)
   ============================================================ */

function pipelineSummary(data: CrmData): ToolResult {
  if (data.opportunities.length === 0) {
    return {
      title: 'Resumen del pipeline',
      text: 'No tienes oportunidades registradas en tu CRM, así que no hay pipeline que resumir todavía.',
      refs: [],
    };
  }

  const lines: string[] = ['Así está tu pipeline de oportunidades:'];
  for (const stage of OPPORTUNITY_STAGES) {
    const items = data.opportunities.filter((opportunity) => opportunity.stage === stage);
    const total = items.reduce((sum, opportunity) => sum + opportunity.estimatedValue, 0);
    lines.push(`• ${stage}: ${items.length} — ${formatMoney(total)}`);
  }

  const active = data.opportunities.filter((opportunity) => ACTIVE_STAGES.includes(opportunity.stage));
  const activeTotal = active.reduce((sum, opportunity) => sum + opportunity.estimatedValue, 0);
  lines.push(
    '',
    `Pipeline activo (Nuevo prospecto, Contactado y En negociación): ${active.length} ${active.length === 1 ? 'oportunidad' : 'oportunidades'} — ${formatMoney(activeTotal)}.`,
  );

  const enNegociacion = data.opportunities.filter((opportunity) => opportunity.stage === 'En negociación');
  const negociacionTotal = enNegociacion.reduce(
    (sum, opportunity) => sum + opportunity.estimatedValue,
    0,
  );
  lines.push(
    `En negociación: ${enNegociacion.length} ${enNegociacion.length === 1 ? 'oportunidad' : 'oportunidades'} — ${formatMoney(negociacionTotal)}.`,
  );

  const destacadas = [...active]
    .sort((a, b) => b.estimatedValue - a.estimatedValue)
    .slice(0, 5);
  if (destacadas.length > 0) {
    lines.push('', 'Oportunidades activas de mayor valor:');
    for (const opportunity of destacadas) {
      lines.push(
        `- ${opportunity.name} — ${opportunity.stage} · ${formatMoney(opportunity.estimatedValue)} · ${contactName(data, opportunity.contactId)}`,
      );
    }
  }

  return {
    title: 'Resumen del pipeline',
    text: lines.join('\n'),
    refs: destacadas.map((opportunity) => opportunity.name),
  };
}

function waitingConversations(data: CrmData, ahora: Date): ToolResult {
  // Esperando respuesta: la conversación no está resuelta y el último
  // mensaje lo envió el contacto (falta la respuesta del agente).
  const esperando = data.conversations
    .filter((conversation) => conversation.status !== 'Resuelta')
    .filter((conversation) => {
      const last = conversation.messages[conversation.messages.length - 1];
      return last?.sender === 'contact';
    })
    .sort((a, b) => a.lastMessageAt.localeCompare(b.lastMessageAt));

  // Abiertas con prioridad Alta: criterio de seguimiento aunque el último
  // mensaje haya sido del agente.
  const altaAbiertas = data.conversations
    .filter((conversation) => conversation.status === 'Abierta' && conversation.priority === 'Alta')
    .sort((a, b) => a.lastMessageAt.localeCompare(b.lastMessageAt));

  // Oportunidades activas viejas: creadas hace más de 7 días y aún activas.
  // Opportunity no guarda updatedAt, así que createdAt es solo una
  // aproximación («sin mover» no se puede saber con exactitud).
  const viejas = data.opportunities
    .filter((opportunity) => ACTIVE_STAGES.includes(opportunity.stage))
    .map((opportunity) => ({ opportunity, dias: diasDesde(opportunity.createdAt, ahora) }))
    .filter(
      (entry): entry is { opportunity: Opportunity; dias: number } =>
        entry.dias !== null && entry.dias > 7,
    )
    .sort((a, b) => b.dias - a.dias);

  const sections: string[] = [];
  const refs: string[] = [];

  const esperandoMostradas = esperando.slice(0, 5);
  if (esperandoMostradas.length > 0) {
    sections.push(
      `Esperando tu respuesta (último mensaje del contacto, sin resolver): ${esperando.length}`,
      ...esperandoMostradas.map((conversation) => {
        const last = conversation.messages[conversation.messages.length - 1];
        const resumen = last ? `«${truncate(last.text)}»` : 'Sin mensajes registrados';
        return `- ${contactName(data, conversation.contactId)} — ${conversation.channel} · ${conversation.status} · ${formatDate(conversation.lastMessageAt)}\n  Último mensaje: ${resumen}`;
      }),
    );
    if (esperando.length > esperandoMostradas.length) {
      sections.push(`…y ${esperando.length - esperandoMostradas.length} más esperando respuesta.`);
    }
    refs.push(...esperandoMostradas.map((conversation) => contactName(data, conversation.contactId)));
  } else {
    sections.push('Esperando tu respuesta: ninguna conversación tiene el último mensaje del contacto sin resolver.');
  }

  const altaMostradas = altaAbiertas.slice(0, 5);
  if (altaMostradas.length > 0) {
    sections.push(
      '',
      `Conversaciones abiertas con prioridad Alta: ${altaAbiertas.length} (requieren seguimiento)`,
      ...altaMostradas.map(
        (conversation) =>
          `- ${contactName(data, conversation.contactId)} — ${conversation.channel} · ${formatDate(conversation.lastMessageAt)}`,
      ),
    );
    if (altaAbiertas.length > altaMostradas.length) {
      sections.push(`…y ${altaAbiertas.length - altaMostradas.length} más con prioridad Alta.`);
    }
    refs.push(...altaMostradas.map((conversation) => contactName(data, conversation.contactId)));
  }

  const viejasMostradas = viejas.slice(0, 5);
  if (viejasMostradas.length > 0) {
    sections.push(
      '',
      `Oportunidades activas creadas hace más de 7 días (posible seguimiento; el CRM no guarda la fecha del último movimiento, se usa la fecha de creación): ${viejas.length}`,
      ...viejasMostradas.map(
        ({ opportunity, dias }) =>
          `- ${opportunity.name} — ${opportunity.stage} · ${formatMoney(opportunity.estimatedValue)} · ${contactName(data, opportunity.contactId)} · creada hace ${dias} ${dias === 1 ? 'día' : 'días'}`,
      ),
    );
    if (viejas.length > viejasMostradas.length) {
      sections.push(`…y ${viejas.length - viejasMostradas.length} más para revisar.`);
    }
    refs.push(...viejasMostradas.map(({ opportunity }) => opportunity.name));
  }

  if (esperando.length === 0 && altaAbiertas.length === 0 && viejas.length === 0) {
    sections.push(
      '',
      'No encontré conversaciones esperando respuesta, conversaciones abiertas con prioridad Alta ni oportunidades activas creadas hace más de 7 días. Nada requiere seguimiento con estos criterios.',
    );
  }

  return {
    title: 'Esperando respuesta y seguimiento',
    text: sections.join('\n'),
    refs: unique(refs),
  };
}

function newContacts(data: CrmData, ahora: Date): ToolResult {
  const recientes = data.contacts
    .map((contact) => ({ contact, dias: diasDesde(contact.createdAt, ahora) }))
    .filter(
      (entry): entry is { contact: CrmData['contacts'][number]; dias: number } =>
        entry.dias !== null && entry.dias <= 30 && entry.dias >= 0,
    )
    .sort((a, b) => b.dias - a.dias || b.contact.createdAt.localeCompare(a.contact.createdAt));

  const enNuevoProspecto = data.opportunities.filter(
    (opportunity) => opportunity.stage === 'Nuevo prospecto',
  );

  const lines: string[] = [];
  const refs: string[] = [];

  if (data.contacts.length === 0) {
    lines.push('Todavía no tienes contactos registrados en tu CRM.');
  } else if (recientes.length === 0) {
    const masReciente = [...data.contacts].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    )[0];
    lines.push(
      `No tienes contactos nuevos en los últimos 30 días. El contacto más reciente es ${masReciente.fullName}, registrado el ${formatDate(masReciente.createdAt)}.`,
    );
    refs.push(masReciente.fullName);
  } else {
    lines.push(
      `Tienes ${recientes.length} ${recientes.length === 1 ? 'contacto nuevo' : 'contactos nuevos'} en los últimos 30 días:`,
      '',
      ...recientes
        .slice(0, 5)
        .map(({ contact }) => `- ${contact.fullName}${contact.company ? ` — ${contact.company}` : ''} · registrado el ${formatDate(contact.createdAt)}`),
    );
    if (recientes.length > 5) {
      lines.push(`…y ${recientes.length - 5} más en los últimos 30 días.`);
    }
    refs.push(...recientes.slice(0, 5).map(({ contact }) => contact.fullName));
  }

  if (enNuevoProspecto.length > 0) {
    lines.push(
      '',
      `Además, hay ${enNuevoProspecto.length} ${enNuevoProspecto.length === 1 ? 'oportunidad' : 'oportunidades'} en la etapa «Nuevo prospecto» (primera etapa del pipeline):`,
      ...enNuevoProspecto
        .slice(0, 5)
        .map((opportunity) => `- ${opportunity.name} · ${contactName(data, opportunity.contactId)}`),
    );
    if (enNuevoProspecto.length > 5) {
      lines.push(`…y ${enNuevoProspecto.length - 5} más en esa etapa.`);
    }
    refs.push(...enNuevoProspecto.slice(0, 5).map((opportunity) => opportunity.name));
  }

  return {
    title: 'Contactos nuevos (últimos 30 días)',
    text: lines.join('\n'),
    refs: unique(refs),
  };
}

function aiUsageHint(): ToolResult {
  return {
    title: 'Consumo de IA',
    text: [
      'El consumo de IA no se mide en el navegador: cada corrida del copiloto se registra del lado servidor en «agent_runs» (proveedor, modelo, uso de tokens/costo y runId cuando el proveedor lo devuelve).',
      '',
      'Para ver el consumo real de tu cuenta, revisa el registro de corridas en Control Tower (administración de agentes y logs). Esta herramienta local no tiene acceso a esas cifras y no las inventa.',
      '',
      'Nota de seguridad: en producción, la llave del proveedor de IA (por ejemplo, la de OpenRouter) vive como secreto de la Edge Function «ai-chat», nunca en el navegador.',
    ].join('\n'),
    refs: [],
  };
}

/**
 * Ejecuta una herramienta sobre los datos actuales del CRM.
 * Función pura: mismo CrmData + mismo instante => mismo resultado.
 * `ahora` es opcional y solo sirve para probar con fechas controladas.
 */
export function ejecutarHerramienta(
  name: ToolName,
  data: CrmData,
  ahora: Date = new Date(),
): ToolResult {
  const snapshot: CrmData = {
    contacts: data?.contacts ?? [],
    conversations: data?.conversations ?? [],
    opportunities: data?.opportunities ?? [],
  };

  switch (name) {
    case 'pipeline_summary':
      return pipelineSummary(snapshot);
    case 'waiting_conversations':
      return waitingConversations(snapshot, ahora);
    case 'new_contacts':
      return newContacts(snapshot, ahora);
    case 'ai_usage_hint':
      return aiUsageHint();
  }
}
