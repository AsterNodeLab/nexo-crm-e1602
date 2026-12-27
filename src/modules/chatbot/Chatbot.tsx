import { useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { useCrm } from '../../context/CrmContext';
import { useIntegrationsSettings } from '../../integrations/useSettings';
import { ejecutarHerramienta, detectarHerramienta } from '../../lib/aiTools';
import { getSupabase } from '../../lib/supabase';
import type { AgentProviderId } from '../../integrations/settings';
import { OPPORTUNITY_STAGES } from '../../types';
import type {
  Channel,
  Contact,
  Conversation,
  ConversationStatus,
  CrmData,
  Opportunity,
  OpportunityStage,
} from '../../types';
import './Chatbot.css';

/* ============================================================
   Motor local fundamentado: funciones puras sobre los datos
   del CRM (contactos, conversaciones y oportunidades).
   No inventa datos: si no encuentra, lo dice explícitamente.
   ============================================================ */

type CrmSnapshot = Pick<CrmData, 'contacts' | 'conversations' | 'opportunities'>;

interface LocalAnswer {
  text: string;
  sources: string[];
}

interface ChatMessage {
  id: string;
  role: 'user' | 'bot';
  text: string;
  sources?: string[];
  viaLabel?: string;
}

type ProviderChoice = 'demo' | AgentProviderId;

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

/** Minúsculas, sin acentos y espacios colapsados, para comparar texto. */
function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

function formatMoney(value: number): string {
  return moneyFormatter.format(value);
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  return dateFormatter.format(date);
}

function truncate(text: string, max = 110): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}…`;
}

function contactName(data: CrmSnapshot, contactId: string): string {
  return data.contacts.find((contact) => contact.id === contactId)?.fullName ?? 'Contacto sin nombre';
}

function lastMessage(conversation: Conversation) {
  return conversation.messages[conversation.messages.length - 1];
}

function detectStage(norm: string): OpportunityStage | undefined {
  if (norm.includes('negociacion')) return 'En negociación';
  if (norm.includes('ganado') || norm.includes('ganada')) return 'Ganado';
  if (norm.includes('perdido') || norm.includes('perdida')) return 'Perdido';
  if (norm.includes('contactado') || norm.includes('contactada')) return 'Contactado';
  if (norm.includes('nuevo prospecto') || norm.includes('prospecto')) return 'Nuevo prospecto';
  return undefined;
}

function detectChannel(norm: string): Channel | undefined {
  if (norm.includes('whatsapp')) return 'WhatsApp';
  if (norm.includes('telegram')) return 'Telegram';
  if (norm.includes('facebook')) return 'Facebook';
  if (norm.includes('instagram')) return 'Instagram';
  if (norm.includes('correo') || norm.includes('email') || norm.includes('e-mail') || norm.includes('mail')) {
    return 'Correo';
  }
  return undefined;
}

function detectStatus(norm: string): ConversationStatus | undefined {
  if (norm.includes('pendiente')) return 'Pendiente';
  if (norm.includes('resuelta') || norm.includes('resuelto') || norm.includes('cerrada')) return 'Resuelta';
  if (norm.includes('abierta') || norm.includes('abierto')) return 'Abierta';
  return undefined;
}

function opportunityLine(opportunity: Opportunity, data: CrmSnapshot): string {
  return `- ${opportunity.name} — ${opportunity.stage} · ${formatMoney(opportunity.estimatedValue)} · ${contactName(data, opportunity.contactId)}`;
}

function stageAnswer(stage: OpportunityStage, data: CrmSnapshot): LocalAnswer {
  const items = data.opportunities.filter((opportunity) => opportunity.stage === stage);
  const total = items.reduce((sum, opportunity) => sum + opportunity.estimatedValue, 0);
  const lines: string[] = [
    `Tienes ${items.length} ${items.length === 1 ? 'oportunidad' : 'oportunidades'} en la etapa “${stage}”, por un total de ${formatMoney(total)}.`,
  ];
  if (items.length > 0) {
    lines.push('', ...items.slice(0, 5).map((opportunity) => opportunityLine(opportunity, data)));
    if (items.length > 5) {
      lines.push(`…y ${items.length - 5} más en esta etapa.`);
    }
  } else {
    lines.push('', 'No hay oportunidades registradas en esta etapa en tu CRM.');
  }
  return { text: lines.join('\n'), sources: [`${items.length} oportunidades · Oportunidades`] };
}

function pipelineAnswer(data: CrmSnapshot): LocalAnswer {
  const lines: string[] = ['Así está tu pipeline de oportunidades:'];
  for (const stage of OPPORTUNITY_STAGES) {
    const items = data.opportunities.filter((opportunity) => opportunity.stage === stage);
    const total = items.reduce((sum, opportunity) => sum + opportunity.estimatedValue, 0);
    lines.push(`• ${stage}: ${items.length} — ${formatMoney(total)}`);
  }
  const activeStages: OpportunityStage[] = ['Nuevo prospecto', 'Contactado', 'En negociación'];
  const active = data.opportunities.filter((opportunity) => activeStages.includes(opportunity.stage));
  const activeTotal = active.reduce((sum, opportunity) => sum + opportunity.estimatedValue, 0);
  lines.push(
    '',
    `Pipeline activo (Nuevo prospecto, Contactado y En negociación): ${active.length} ${active.length === 1 ? 'oportunidad' : 'oportunidades'} — ${formatMoney(activeTotal)}.`,
  );
  return { text: lines.join('\n'), sources: [`${data.opportunities.length} oportunidades · Oportunidades`] };
}

function activePipelineAnswer(data: CrmSnapshot): LocalAnswer {
  const activeStages: OpportunityStage[] = ['Nuevo prospecto', 'Contactado', 'En negociación'];
  const active = data.opportunities.filter((opportunity) => activeStages.includes(opportunity.stage));
  const total = active.reduce((sum, opportunity) => sum + opportunity.estimatedValue, 0);
  const lines: string[] = [
    `El valor total del pipeline activo es ${formatMoney(total)}, en ${active.length} ${active.length === 1 ? 'oportunidad' : 'oportunidades'}.`,
    '',
    'Desglose del pipeline activo:',
  ];
  for (const stage of activeStages) {
    const items = active.filter((opportunity) => opportunity.stage === stage);
    const stageTotal = items.reduce((sum, opportunity) => sum + opportunity.estimatedValue, 0);
    lines.push(`• ${stage}: ${items.length} — ${formatMoney(stageTotal)}`);
  }
  return { text: lines.join('\n'), sources: [`${active.length} oportunidades activas · Oportunidades`] };
}

function conversationLine(conversation: Conversation, data: CrmSnapshot): string {
  const last = lastMessage(conversation);
  const summary = last ? `«${truncate(last.text, 90)}»` : 'Sin mensajes registrados';
  return `- ${contactName(data, conversation.contactId)} — ${conversation.channel} · ${conversation.status} · ${formatDate(conversation.lastMessageAt)}\n  Último mensaje: ${summary}`;
}

function conversationListAnswer(
  items: Conversation[],
  data: CrmSnapshot,
  heading: string,
): LocalAnswer {
  if (items.length === 0) {
    return {
      text: `${heading}\n\nNo encontré conversaciones con ese criterio en tu CRM.`,
      sources: ['0 conversaciones · Conversaciones'],
    };
  }
  const lines: string[] = [
    heading,
    '',
    ...items.slice(0, 5).map((conversation) => conversationLine(conversation, data)),
  ];
  if (items.length > 5) {
    lines.push(`…y ${items.length - 5} más. Pídeme un filtro más específico (canal o estado) para acotar la lista.`);
  }
  return { text: lines.join('\n'), sources: [`${items.length} conversaciones · Conversaciones`] };
}

function contactMatchesTerm(contact: Contact, term: string): boolean {
  const normTerm = normalizeText(term);
  if (normTerm.length < 2) return false;
  const combined = normalizeText(
    `${contact.fullName} ${contact.email} ${contact.company} ${contact.tags.join(' ')} ${contact.source}`,
  );
  if (combined.includes(normTerm)) return true;
  const tokens = normTerm.split(/\s+/).filter((token) => token.length >= 2);
  return tokens.length > 0 && tokens.every((token) => combined.includes(token));
}

function contactFichaAnswer(contact: Contact, data: CrmSnapshot): LocalAnswer {
  const conversations = data.conversations.filter((conversation) => conversation.contactId === contact.id);
  const opportunities = data.opportunities.filter((opportunity) => opportunity.contactId === contact.id);

  const lines: string[] = [
    contact.fullName,
    `Correo: ${contact.email || 'Sin registrar'}`,
    `Teléfono: ${contact.phone || 'Sin registrar'}`,
    `Empresa: ${contact.company || 'Sin registrar'}`,
    `Origen: ${contact.source}`,
    `Etiquetas: ${contact.tags.length > 0 ? contact.tags.join(', ') : 'Sin etiquetas'}`,
    `Fecha de registro: ${formatDate(contact.createdAt)}`,
  ];
  if (contact.notes.trim()) {
    lines.push(`Notas: ${contact.notes.trim()}`);
  }

  lines.push('', `Conversaciones de ${contact.fullName} (${conversations.length}):`);
  if (conversations.length > 0) {
    for (const conversation of conversations) {
      const last = lastMessage(conversation);
      const summary = last ? `«${truncate(last.text, 90)}»` : 'Sin mensajes registrados';
      lines.push(
        `- ${conversation.channel} · ${conversation.status} · prioridad ${conversation.priority} · último mensaje ${formatDate(conversation.lastMessageAt)}: ${summary}`,
      );
    }
  } else {
    lines.push('- Sin conversaciones registradas.');
  }

  lines.push('', `Oportunidades de ${contact.fullName} (${opportunities.length}):`);
  if (opportunities.length > 0) {
    for (const opportunity of opportunities) {
      lines.push(`- ${opportunity.name} — ${opportunity.stage} · ${formatMoney(opportunity.estimatedValue)}`);
    }
  } else {
    lines.push('- Sin oportunidades registradas.');
  }

  return {
    text: lines.join('\n'),
    sources: [
      `1 contacto · Contactos`,
      `${conversations.length} conversaciones · Conversaciones`,
      `${opportunities.length} oportunidades · Oportunidades`,
    ],
  };
}

function contactSearchAnswer(term: string, data: CrmSnapshot): LocalAnswer {
  const matches = data.contacts.filter((contact) => contactMatchesTerm(contact, term));
  if (matches.length === 1) {
    return contactFichaAnswer(matches[0], data);
  }
  if (matches.length > 1) {
    const lines: string[] = [
      `Encontré ${matches.length} contactos que coinciden con “${term}”:`,
      '',
      ...matches.slice(0, 5).map(
        (contact) =>
          `- ${contact.fullName}${contact.company ? ` — ${contact.company}` : ''} · ${contact.email || 'sin correo'}`,
      ),
    ];
    if (matches.length > 5) {
      lines.push(`…y ${matches.length - 5} más.`);
    }
    lines.push('', 'Dime el nombre completo o el correo de uno de ellos y te muestro su ficha.');
    return { text: lines.join('\n'), sources: [`${matches.length} contactos · Contactos`] };
  }
  return {
    text: `No encontré un contacto que coincida con “${term}” en tu CRM.\n\nPrueba con el nombre completo, el correo o el nombre de la empresa, tal como están registrados.`,
    sources: ['Contactos'],
  };
}

/** Extrae el término cuando la pregunta pide buscar a alguien. */
function extractContactQuery(text: string): string | null {
  const clean = text.trim().replace(/^[¿¡]+/, '').replace(/[?!.]+$/, '').trim();
  const patterns = [
    /^(?:busca|buscar|encuentra(?:me)?|localiza(?:me)?|halla(?:me)?)\s+(?:a\s+|al\s+|la\s+|el\s+)?(.+)$/i,
    /^(?:quién es|quien es|información de|informacion de|datos de|ficha de|contacto de|contacto)\s+(.+)$/i,
  ];
  for (const pattern of patterns) {
    const match = clean.match(pattern);
    if (match) {
      const term = match[1].trim().replace(/^[aAáÁ]\s+/, '');
      const normTerm = normalizeText(term);
      const generic = [
        'contactos',
        'contacto',
        'conversaciones',
        'conversacion',
        'oportunidades',
        'oportunidad',
        'pipeline',
        'recientes',
        'reciente',
      ];
      if (normTerm.length >= 2 && !generic.includes(normTerm)) {
        return term;
      }
    }
  }
  return null;
}

const STOP_WORDS = new Set([
  'de', 'del', 'la', 'el', 'los', 'las', 'un', 'una', 'unos', 'unas', 'en', 'y', 'a', 'al',
  'que', 'qué', 'cual', 'cuál', 'cuales', 'cuáles', 'por', 'para', 'con', 'sin', 'mi', 'mis',
  'tu', 'tus', 'tengo', 'tienes', 'hay', 'es', 'son', 'esta', 'están', 'estan', 'este',
  'cuanto', 'cuánto', 'cuanta', 'cuánta', 'cuantas', 'cuántas', 'cuantos', 'cuántos',
  'busca', 'buscar', 'encuentra', 'muestra', 'muéstrame', 'muestrame', 'dime', 'dame',
  'quiero', 'saber', 'sobre', 'informacion', 'información', 'datos', 'hola', 'buenas',
  'reciente', 'recientes', 'ultima', 'última', 'ultimo', 'último', 'ultimas', 'últimas',
  'oportunidad', 'oportunidades', 'conversacion', 'conversaciones', 'mensaje', 'mensajes',
  'contacto', 'contactos',
]);

function keywordTokens(norm: string): string[] {
  return norm
    .replace(/[^a-z0-9@._\s-]/g, ' ')
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
}

function fallbackAnswer(norm: string, data: CrmSnapshot): LocalAnswer {
  const tokens = keywordTokens(norm);
  if (tokens.length === 0) {
    return {
      text: 'No entendí tu pregunta con datos suficientes de tu CRM.\n\nPuedes preguntarme, por ejemplo: “¿Cuántas oportunidades están en negociación?”, “Muéstrame las conversaciones pendientes de WhatsApp” o “Busca a Mariana”.',
      sources: ['Contactos', 'Conversaciones', 'Oportunidades'],
    };
  }

  const contactHits = data.contacts
    .map((contact) => {
      const combined = normalizeText(
        `${contact.fullName} ${contact.email} ${contact.company} ${contact.tags.join(' ')} ${contact.source} ${contact.notes} ${contact.phone}`,
      );
      const score = tokens.filter((token) => combined.includes(token)).length;
      return { contact, score };
    })
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  const opportunityHits = data.opportunities
    .map((opportunity) => {
      const combined = normalizeText(`${opportunity.name} ${opportunity.notes} ${opportunity.stage}`);
      const score = tokens.filter((token) => combined.includes(token)).length;
      return { opportunity, score };
    })
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  const messageHits = data.conversations
    .flatMap((conversation) =>
      conversation.messages.map((message) => {
        const score = tokens.filter((token) => normalizeText(message.text).includes(token)).length;
        return { conversation, message, score };
      }),
    )
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score || b.message.sentAt.localeCompare(a.message.sentAt))
    .slice(0, 3);

  const sources: string[] = [];
  const sections: string[] = [];

  if (contactHits.length > 0) {
    sources.push(`${contactHits.length} contactos · Contactos`);
    sections.push(
      'Contactos encontrados:',
      ...contactHits.map(
        ({ contact }) =>
          `- ${contact.fullName}${contact.company ? ` — ${contact.company}` : ''} · ${contact.email || 'sin correo'}${contact.tags.length > 0 ? ` · ${contact.tags.join(', ')}` : ''}`,
      ),
      '',
    );
  }
  if (opportunityHits.length > 0) {
    sources.push(`${opportunityHits.length} oportunidades · Oportunidades`);
    sections.push(
      'Oportunidades encontradas:',
      ...opportunityHits.map(({ opportunity }) => opportunityLine(opportunity, data)),
      '',
    );
  }
  if (messageHits.length > 0) {
    sources.push(`${messageHits.length} mensajes · Conversaciones`);
    sections.push(
      'Mensajes encontrados:',
      ...messageHits.map(
        ({ conversation, message }) =>
          `- ${contactName(data, conversation.contactId)} (${conversation.channel}) · ${formatDate(message.sentAt)}: «${truncate(message.text, 100)}»`,
      ),
      '',
    );
  }

  if (sections.length === 0) {
    return {
      text: 'No encontré ese dato en tu CRM.\n\nTe sugiero probar con el nombre de un contacto, el nombre de una empresa, una etiqueta o el nombre de una oportunidad. Por ejemplo: “Busca a Mariana”, “¿Cuántas oportunidades están en negociación?” o “¿Qué conversaciones recientes tengo?”.',
      sources: ['Sin coincidencias en tu CRM'],
    };
  }

  sections.push('Si quieres la ficha completa de un contacto, dime su nombre o correo y te la muestro.');
  return { text: sections.join('\n').trim(), sources };
}

function helpAnswer(): LocalAnswer {
  return {
    text: [
      'Puedo responder solo con los datos de tu CRM. Esto es lo que sé hacer:',
      '',
      '• Contar oportunidades por etapa y su valor en MXN (por ejemplo: “¿Cuántas oportunidades están en negociación?” o “Dime el pipeline”).',
      '• Listar conversaciones por estado o canal (por ejemplo: “Muéstrame las conversaciones pendientes de WhatsApp”).',
      '• Mostrar las conversaciones más recientes (por ejemplo: “¿Qué conversaciones recientes tengo?”).',
      '• Buscar un contacto por nombre, correo o empresa y mostrarte su ficha, sus conversaciones y sus oportunidades (por ejemplo: “Busca a Mariana”).',
      '',
      'Si un dato no está en tu CRM, te lo diré en lugar de inventarlo.',
    ].join('\n'),
    sources: ['Contactos', 'Conversaciones', 'Oportunidades'],
  };
}

/** Motor local: decide la respuesta solo a partir de los datos del CRM. */
function answerLocally(question: string, data: CrmSnapshot): LocalAnswer {
  const original = question.trim();
  let norm = normalizeText(original);

  if (!norm) {
    return {
      text: 'Escríbeme una pregunta sobre tus contactos, conversaciones u oportunidades y respondo solo con los datos de tu CRM.',
      sources: ['Contactos', 'Conversaciones', 'Oportunidades'],
    };
  }

  // Saludo inicial recortado: «Hola, ¿cuántas...?» continúa como pregunta.
  const greetingMatch = norm.match(/^(hola|buenas tardes|buenas noches|buenos dias|buenas|hey)[,.\s]*/);
  if (greetingMatch) {
    const rest = norm.slice(greetingMatch[0].length).trim();
    if (!rest) {
      return {
        text: 'Hola. Puedo ayudarte con tus oportunidades, conversaciones y contactos, solo con los datos de tu CRM. Por ejemplo: “¿Cuántas oportunidades están en negociación?” o “¿Qué conversaciones recientes tengo?”.',
        sources: ['Contactos', 'Conversaciones', 'Oportunidades'],
      };
    }
    norm = rest;
  }

  if (
    norm === 'ayuda' ||
    norm.includes('que puedes') ||
    norm.includes('como puedes') ||
    norm.includes('que sabes hacer') ||
    norm.includes('help')
  ) {
    return helpAnswer();
  }

  const wantsTotalActive =
    norm.includes('pipeline activo') ||
    (norm.includes('valor total') && (norm.includes('pipeline') || norm.includes('oportunidad'))) ||
    (norm.includes('cuanto vale') && (norm.includes('pipeline') || norm.includes('oportunidad')));
  if (wantsTotalActive) {
    return activePipelineAnswer(data);
  }

  const stage = detectStage(norm);
  const mentionsOpportunities =
    norm.includes('oportunidad') ||
    norm.includes('pipeline') ||
    norm.includes('cuant') ||
    norm.includes('valor') ||
    norm.includes('suma') ||
    stage !== undefined;
  if (stage && mentionsOpportunities && !norm.includes('contacto')) {
    return stageAnswer(stage, data);
  }

  if (norm.includes('pipeline')) {
    return pipelineAnswer(data);
  }

  const status = detectStatus(norm);
  const channel = detectChannel(norm);
  const mentionsConversations =
    norm.includes('conversacion') || norm.includes('mensaje') || norm.includes('chat');

  const isRecent = norm.includes('reciente') || norm.includes('ultim');
  if (isRecent && mentionsConversations) {
    const filtered = [...data.conversations]
      .filter((conversation) => (status ? conversation.status === status : true))
      .filter((conversation) => (channel ? conversation.channel === channel : true))
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
      .slice(0, 5);
    return conversationListAnswer(
      filtered,
      data,
      'Estas son tus conversaciones más recientes:',
    );
  }

  if ((status || channel) && !norm.includes('contacto')) {
    const filtered = [...data.conversations]
      .filter((conversation) => (status ? conversation.status === status : true))
      .filter((conversation) => (channel ? conversation.channel === channel : true))
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
    const criteria: string[] = [];
    if (status) criteria.push(status.toLowerCase() + (status === 'Abierta' ? 's' : 's'));
    if (channel) criteria.push(`de ${channel}`);
    const heading =
      filtered.length === 0
        ? `No tienes conversaciones ${criteria.join(' ')} registradas.`
        : `Tienes ${filtered.length} ${filtered.length === 1 ? 'conversación' : 'conversaciones'} ${criteria.join(' ')}:`;
    return conversationListAnswer(filtered, data, heading);
  }

  const emailToken = norm.split(/\s+/).find((token) => token.includes('@'));
  if (emailToken) {
    return contactSearchAnswer(emailToken, data);
  }

  const contactQuery = extractContactQuery(original);
  if (contactQuery) {
    return contactSearchAnswer(contactQuery, data);
  }

  return fallbackAnswer(norm, data);
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/* ============================================================
   Componente
   ============================================================ */

const QUICK_QUESTIONS: readonly string[] = [
  '¿Cuántas oportunidades están en negociación?',
  'Muéstrame las conversaciones pendientes de WhatsApp',
  '¿Cuál es el valor total del pipeline activo?',
  'Busca a Mariana',
  '¿Qué conversaciones recientes tengo?',
];

const DEFAULT_GREETING =
  'Hola, soy el asistente de Nexo CRM. Pregúntame por tus contactos, conversaciones u oportunidades: solo respondo con datos de tu CRM.';

let messageCounter = 0;
function nextMessageId(): string {
  messageCounter += 1;
  return `chatbot-msg-${Date.now()}-${messageCounter}`;
}

interface ResolvedAnswer {
  text: string;
  sources: string[];
  viaLabel: string;
}

export default function Chatbot() {
  const { contacts, conversations, opportunities } = useCrm();
  const { settings } = useIntegrationsSettings();

  const greeting = settings.chatbot.greeting.trim() || DEFAULT_GREETING;

  const [provider, setProvider] = useState<ProviderChoice>(() =>
    settings.chatbot.provider ? settings.chatbot.provider : 'demo',
  );
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    { id: nextMessageId(), role: 'bot', text: greeting },
  ]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const messagesRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const element = messagesRef.current;
    if (element) {
      element.scrollTop = element.scrollHeight;
    }
  }, [messages, isTyping]);

  const snapshot: CrmSnapshot = { contacts, conversations, opportunities };

  const providerHint = (() => {
    if (provider === 'demo') {
      return 'Motor local: responde usando solo los datos cargados en este CRM.';
    }
    if (provider === 'meta-muse') {
      return 'Meta Muse (Meta): su API pública aún no está disponible; se responde con el motor local (demo).';
    }
    const agent = settings.agents[provider];
    if (agent.mode === 'edge-function' && agent.edgeFunctionUrl.trim()) {
      return `Se intentará tu Edge Function (timeout de 20 s). Si falla, se usará el respaldo local. Tu apiKey nunca sale del navegador hacia un proveedor directo.`;
    }
    return `Sin Edge Function configurada para este proveedor en Integraciones → Agentes; se usará el motor local. Tu apiKey nunca se envía desde el navegador.`;
  })();

  async function resolveAnswer(question: string): Promise<ResolvedAnswer> {
    const local = answerLocally(question, snapshot);

    // Herramienta local (lib/aiTools): si la pregunta es una frecuente y la
    // Edge Function no aplica, no está configurada o falla, responde la
    // herramienta mostrando sus referencias (refs). Orden de vías:
    // Edge Function -> herramienta local -> motor local (answerLocally).
    const toolName = detectarHerramienta(question);
    const tool = toolName ? ejecutarHerramienta(toolName, snapshot) : null;
    const toolAnswer = (viaLabel: string, nota?: string): ResolvedAnswer => ({
      text: [tool?.title, tool?.text, nota].filter(Boolean).join('\n\n'),
      sources: tool && tool.refs.length > 0 ? tool.refs : [tool?.title ?? 'Herramienta local'],
      viaLabel,
    });

    if (provider === 'demo') {
      await wait(450);
      if (tool) return toolAnswer('Motor local');
      return { ...local, viaLabel: 'Motor local' };
    }

    if (provider === 'meta-muse') {
      await wait(450);
      return {
        text: `${tool ? [tool.title, tool.text].join('\n\n') : local.text}\n\nNota: elegiste Meta Muse, pero su API pública aún no está disponible; esta respuesta viene del motor local (demo) usando solo datos de tu CRM.`,
        sources: tool && tool.refs.length > 0 ? tool.refs : local.sources,
        viaLabel: 'Meta Muse · demo local',
      };
    }

    const agent = settings.agents[provider];
    if (agent.mode === 'edge-function' && agent.edgeFunctionUrl.trim()) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      try {
        // Contrato ai-chat: POST { provider, message } con el JWT de la
        // sesión del dueño. La función inyecta su propio contexto acotado
        // (contactos/conversaciones/oportunidades) y registra en
        // agent_runs; aquí NO se adjuntan datos del CRM. La llave del
        // proveedor de IA nunca sale del navegador: vive como secreto de
        // la Edge Function.
        const { data: sesionData } = await getSupabase().auth.getSession();
        const jwt = sesionData.session?.access_token;
        if (!jwt) {
          throw new Error('Sin sesión activa para llamar a la Edge Function.');
        }
        const response = await fetch(agent.edgeFunctionUrl.trim(), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${jwt}`,
          },
          body: JSON.stringify({ provider, message: question }),
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`La Edge Function respondió con estado ${response.status}.`);
        }
        const payload = (await response.json()) as { answer?: unknown; model?: unknown };
        if (typeof payload.answer === 'string' && payload.answer.trim()) {
          const sources = ['Tu Edge Function configurada'];
          if (typeof payload.model === 'string' && payload.model.trim()) {
            sources.push(`Modelo: ${payload.model.trim()}`);
          }
          return {
            text: payload.answer.trim(),
            sources,
            viaLabel: 'Vía Edge Function',
          };
        }
        throw new Error('La Edge Function no devolvió un campo «answer» válido.');
      } catch {
        await wait(250);
        if (tool) {
          return toolAnswer(
            'Respaldo local',
            'No pude contactar tu Edge Function; esta respuesta viene de respaldo local, solo con datos de tu CRM.',
          );
        }
        return {
          text: `${local.text}\n\nNo pude contactar tu Edge Function; esta respuesta viene de respaldo local, solo con datos de tu CRM.`,
          sources: local.sources,
          viaLabel: 'Respaldo local',
        };
      } finally {
        clearTimeout(timer);
      }
    }

    await wait(450);
    if (tool) return toolAnswer('Motor local');
    return { ...local, viaLabel: 'Motor local' };
  }

  async function sendQuestion(rawText: string): Promise<void> {
    const text = rawText.trim();
    if (!text || isTyping) return;
    setMessages((prev) => [...prev, { id: nextMessageId(), role: 'user', text }]);
    setInput('');
    setIsTyping(true);
    try {
      const answer = await resolveAnswer(text);
      setMessages((prev) => [
        ...prev,
        {
          id: nextMessageId(),
          role: 'bot',
          text: answer.text,
          sources: answer.sources,
          viaLabel: answer.viaLabel,
        },
      ]);
    } finally {
      setIsTyping(false);
      inputRef.current?.focus();
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void sendQuestion(input);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void sendQuestion(input);
    }
  }

  function clearChat(): void {
    setMessages([{ id: nextMessageId(), role: 'bot', text: greeting }]);
    setInput('');
    inputRef.current?.focus();
  }

  return (
    <section className="card chatbotui-shell" aria-label="Chatbot de Nexo CRM">
      <header className="chatbotui-header">
        <div className="chatbotui-title">
          <span className="avatar chatbotui-bot-avatar" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="4" y="8" width="16" height="12" rx="2" />
              <path d="M12 8V4" />
              <circle cx="12" cy="3" r="1" />
              <circle cx="9" cy="14" r="1" fill="currentColor" stroke="none" />
              <circle cx="15" cy="14" r="1" fill="currentColor" stroke="none" />
              <path d="M9 17h6" />
            </svg>
          </span>
          <div>
            <h2 className="chatbotui-heading">Asistente Nexo</h2>
            <p className="chatbotui-subtitle">Responde solo con los datos de tu CRM</p>
          </div>
        </div>

        <div className="chatbotui-header-actions">
          <label className="chatbotui-provider">
            <span className="chatbotui-provider-label">Proveedor</span>
            <select
              className="select chatbotui-provider-select"
              value={provider}
              onChange={(event) => setProvider(event.target.value as ProviderChoice)}
              disabled={isTyping}
              aria-describedby="chatbotui-provider-hint"
            >
              <option value="demo">Demo local (motor del CRM)</option>
              <option value="openrouter">OpenRouter · Mistral (por defecto)</option>
              <option value="chatgpt">ChatGPT (OpenAI)</option>
              <option value="claude">Claude (Anthropic)</option>
              <option value="meta-muse">Meta Muse (Meta) — demo local</option>
            </select>
          </label>
          <button type="button" className="btn btn-secondary btn-sm" onClick={clearChat} disabled={isTyping}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 6h18" />
              <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
              <path d="M10 11v6" />
              <path d="M14 11v6" />
            </svg>
            Limpiar chat
          </button>
        </div>

        <p className="chatbotui-provider-hint" id="chatbotui-provider-hint">
          {providerHint}
        </p>
      </header>

      <p className="chatbotui-notice" role="note">
        Este chatbot responde solo con los datos de tu CRM. Si una respuesta no está en tus datos, lo dirá.
      </p>

      <div className="chatbotui-messages" ref={messagesRef} aria-live="polite" aria-label="Historial de conversación">
        {messages.map((message) =>
          message.role === 'user' ? (
            <div key={message.id} className="chatbotui-row chatbotui-row--user">
              <div className="chatbotui-bubble chatbotui-bubble--user">{message.text}</div>
            </div>
          ) : (
            <div key={message.id} className="chatbotui-row chatbotui-row--bot">
              <span className="avatar chatbotui-mini-avatar" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="4" y="8" width="16" height="12" rx="2" />
                  <path d="M12 8V4" />
                  <circle cx="12" cy="3" r="1" />
                  <circle cx="9" cy="14" r="1" fill="currentColor" stroke="none" />
                  <circle cx="15" cy="14" r="1" fill="currentColor" stroke="none" />
                  <path d="M9 17h6" />
                </svg>
              </span>
              <div className="chatbotui-bubble chatbotui-bubble--bot">
                <div className="chatbotui-bubble-text">{message.text}</div>
                {(message.viaLabel || (message.sources && message.sources.length > 0)) && (
                  <div className="chatbotui-meta">
                    {message.viaLabel === 'Vía Edge Function' ? (
                      <span className="badge chatbotui-chip chatbotui-chip--via">{message.viaLabel}</span>
                    ) : (
                      <span className="badge chatbotui-chip">Fuente: tus datos del CRM</span>
                    )}
                    {message.viaLabel && message.viaLabel !== 'Vía Edge Function' && (
                      <span className="badge chatbotui-chip chatbotui-chip--via">{message.viaLabel}</span>
                    )}
                    {message.sources?.map((source) => (
                      <span key={source} className="badge chatbotui-chip">
                        {source}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ),
        )}

        {isTyping && (
          <div className="chatbotui-row chatbotui-row--bot" aria-label="El asistente está escribiendo">
            <span className="avatar chatbotui-mini-avatar" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <rect x="4" y="8" width="16" height="12" rx="2" />
                <path d="M12 8V4" />
                <circle cx="12" cy="3" r="1" />
                <circle cx="9" cy="14" r="1" fill="currentColor" stroke="none" />
                <circle cx="15" cy="14" r="1" fill="currentColor" stroke="none" />
                <path d="M9 17h6" />
              </svg>
            </span>
            <div className="chatbotui-bubble chatbotui-bubble--bot chatbotui-typing">
              <span className="chatbotui-typing-label">Escribiendo…</span>
              <span className="chatbotui-typing-dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="chatbotui-quick" aria-label="Preguntas rápidas">
        <span className="chatbotui-quick-label">Preguntas rápidas</span>
        <div className="chatbotui-quick-list">
          {QUICK_QUESTIONS.map((question) => (
            <button
              key={question}
              type="button"
              className="chatbotui-quick-chip"
              onClick={() => void sendQuestion(question)}
              disabled={isTyping}
            >
              {question}
            </button>
          ))}
        </div>
      </div>

      <form className="chatbotui-form" onSubmit={handleSubmit}>
        <label className="chatbotui-sr-only" htmlFor="chatbotui-input">
          Escribe tu pregunta
        </label>
        <textarea
          id="chatbotui-input"
          ref={inputRef}
          className="textarea chatbotui-input"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Pregunta por tus contactos, conversaciones u oportunidades…"
          rows={2}
          disabled={isTyping}
        />
        <button type="submit" className="btn btn-primary chatbotui-send" disabled={isTyping || input.trim() === ''}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M22 2 11 13" />
            <path d="M22 2 15 22l-4-9-9-4 20-7z" />
          </svg>
          Enviar
        </button>
      </form>
      <p className="chatbotui-form-hint">Enter para enviar · Shift + Enter para hacer un salto de línea</p>
    </section>
  );
}
