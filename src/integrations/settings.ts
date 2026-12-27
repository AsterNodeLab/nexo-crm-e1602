/**
 * Configuración de integraciones (Fase 02).
 *
 * SEGURIDAD: estos ajustes se guardan SOLO en el localStorage de este
 * navegador (clave separada de los datos del CRM) para la demo.
 * En producción, los secretos (tokens de WhatsApp/Telegram/Meta,
 * llaves de IA y la service_role de Supabase) NUNCA van al frontend:
 * viven en las variables de entorno de las Edge Functions.
 */
export type ChannelId =
  | 'whatsapp'
  | 'telegram'
  | 'facebook'
  | 'instagram'
  | 'web'
  | 'n8n';

export type AgentProviderId = 'openrouter' | 'meta-muse' | 'claude' | 'chatgpt';

export interface ChannelConfig {
  id: ChannelId;
  enabled: boolean;
  /** URL pública del endpoint que recibirá los mensajes de este canal. */
  webhookUrl: string;
  /** Token de verificación propio (el que tú inventas y Vercel/Meta/Telegram validan). */
  verifyToken: string;
  /** token del bot (Telegram) o token de acceso (Meta). Solo demo local. */
  accessToken: string;
  /** ID adicional según el canal (Page ID, Phone Number ID, chat ID…). */
  externalId: string;
  /** URL saliente: solo se usa en n8n para enviarle eventos del CRM. */
  outgoingUrl: string;
  secret: string;
  notes: string;
}

export interface AgentConfig {
  id: AgentProviderId;
  enabled: boolean;
  apiKey: string;
  model: string;
  temperature: number;
  systemPrompt: string;
  /** demo = responde solo con datos locales del CRM; edge-function = llama a tu función de Supabase. */
  mode: 'demo' | 'edge-function';
  edgeFunctionUrl: string;
}

export interface IntegrationsSettings {
  supabaseUrl: string;
  supabaseAnonKey: string;
  channels: Record<ChannelId, ChannelConfig>;
  agents: Record<AgentProviderId, AgentConfig>;
  chatbot: {
    provider: AgentProviderId;
    greeting: string;
  };
}

export interface ChannelMeta {
  id: ChannelId;
  name: string;
  kind: string;
  description: string;
  /** claves de ChannelConfig que se muestran como campos en la UI */
  fields: { key: 'verifyToken' | 'accessToken' | 'externalId' | 'outgoingUrl' | 'secret'; label: string; placeholder: string; secret?: boolean }[];
  setupSteps: string[];
}

const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

function channelDefaults(): Record<ChannelId, ChannelConfig> {
  const base = (id: ChannelId): ChannelConfig => ({
    id,
    enabled: false,
    webhookUrl: '',
    verifyToken: id === 'web' ? `nexo-web-${uid().slice(0, 8)}` : '',
    accessToken: '',
    externalId: '',
    outgoingUrl: '',
    secret: '',
    notes: '',
  });
  return {
    whatsapp: base('whatsapp'),
    telegram: base('telegram'),
    facebook: base('facebook'),
    instagram: base('instagram'),
    web: base('web'),
    n8n: base('n8n'),
  };
}

export const CHANNEL_META: ChannelMeta[] = [
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    kind: 'Meta · WhatsApp Business Platform',
    description:
      'Recibe y responde mensajes del número de WhatsApp Business de la empresa vía webhook de Meta.',
    fields: [
      { key: 'verifyToken', label: 'Token de verificación del webhook', placeholder: 'Ej. nexo-whatsapp-2026' },
      { key: 'accessToken', label: 'Token de acceso temporal/permanente (Meta)', placeholder: 'EAAC…', secret: true },
      { key: 'externalId', label: 'Phone Number ID', placeholder: 'Ej. 123456789012345' },
      { key: 'secret', label: 'App Secret (firma de eventos)', placeholder: 'App Secret de tu app en Meta', secret: true },
    ],
    setupSteps: [
      'En developers.facebook.com crea una app, agrega el producto WhatsApp y activa un número de prueba o de negocio.',
      'Suscribe el campo messages del webhook a la URL de tu Edge Function con el token de verificación de arriba.',
      'Guarda el Phone Number ID y el token permanente (System User) aquí solo en demo; en producción van como secretos de la Edge Function.',
    ],
  },
  {
    id: 'telegram',
    name: 'Telegram',
    kind: 'Bot API · @BotFather',
    description:
      'Un bot de Telegram conectado a tu CRM: recibe mensajes del bot como conversaciones nuevas.',
    fields: [
      { key: 'accessToken', label: 'Token del bot (BotFather)', placeholder: '123456789:AAE…', secret: true },
      { key: 'externalId', label: 'Chat ID permitido (opcional)', placeholder: 'Ej. 123456789' },
    ],
    setupSteps: [
      'En Telegram habla con @BotFather → /newbot y copia el token HTTP API.',
      'Apunta el webhook del bot a la Edge Function con ?channel=telegram (la URL aparece al activar el canal).',
      'Escribe a tu bot: el primer mensaje crea la conversación en la bandeja.',
    ],
  },
  {
    id: 'facebook',
    name: 'Facebook Messenger',
    kind: 'Meta · Messenger Platform',
    description:
      'Mensajes de la Página de Facebook de la empresa, recibidos por webhook de Meta.',
    fields: [
      { key: 'verifyToken', label: 'Token de verificación del webhook', placeholder: 'Ej. nexo-facebook-2026' },
      { key: 'accessToken', label: 'Page Access Token', placeholder: 'EAAC…', secret: true },
      { key: 'externalId', label: 'Page ID', placeholder: 'ID numérico de tu Página' },
      { key: 'secret', label: 'App Secret (firma de eventos)', placeholder: 'App Secret de tu app en Meta', secret: true },
    ],
    setupSteps: [
      'En tu app de Meta agrega Messenger y vincula tu Página de Facebook.',
      'Suscribe el webhook a la Edge Function con ?channel=facebook y el token de verificación.',
      'Usa un Page Access Token permanente generado desde un System User de tu Business Manager.',
    ],
  },
  {
    id: 'instagram',
    name: 'Instagram',
    kind: 'Meta · Instagram Messaging',
    description:
      'Mensajes directos de Instagram (cuenta profesional) recibidos por webhook de Meta.',
    fields: [
      { key: 'verifyToken', label: 'Token de verificación del webhook', placeholder: 'Ej. nexo-instagram-2026' },
      { key: 'accessToken', label: 'Access Token (Instagram Graph API)', placeholder: 'EAAC…', secret: true },
      { key: 'externalId', label: 'Instagram User ID', placeholder: 'ID numérico de la cuenta' },
      { key: 'secret', label: 'App Secret (firma de eventos)', placeholder: 'App Secret de tu app en Meta', secret: true },
    ],
    setupSteps: [
      'Convierte la cuenta a profesional/creador y vincúlala a la Página de Facebook del negocio.',
      'En la app de Meta activa Instagram Messaging y suscribe el webhook con ?channel=instagram.',
      'Guarda el IG User ID y el token permanente; en producción muévelos a secretos de la Edge Function.',
    ],
  },
  {
    id: 'web',
    name: 'Página web (chat)',
    kind: 'Widget propio · endpoint público',
    description:
      'Canal para el chat de tu propio sitio web: cada visita anónima crea una conversación en la bandeja.',
    fields: [
      { key: 'verifyToken', label: 'Clave pública del widget', placeholder: 'nexo-web-…' },
    ],
    setupSteps: [
      'Publica la Edge Function channels-webhook y pega su URL en el widget de tu sitio.',
      'Cada mensaje del widget crea una conversación nueva en la bandeja (en esta fase se registra con la etiqueta “web”).',
      'Protege el endpoint con la clave del widget y límites de frecuencia en la Edge Function.',
    ],
  },
  {
    id: 'n8n',
    name: 'n8n (webhook)',
    kind: 'Automatización · entrada y salida',
    description:
      'Recibe eventos entrantes a tu CRM desde n8n y envía eventos salientes (contacto creado, mensaje nuevo, oportunidad movida) a un webhook de n8n.',
    fields: [
      { key: 'outgoingUrl', label: 'URL del webhook de n8n (saliente)', placeholder: 'https://tu-n8n/webhook/nexo-crm' },
      { key: 'secret', label: 'Secreto compartido entrante/saliente', placeholder: 'Texto secreto que n8n debe enviar en el header x-nexo-secret', secret: true },
      { key: 'verifyToken', label: 'Token de verificación entrante', placeholder: 'Ej. nexo-n8n-2026' },
    ],
    setupSteps: [
      'En n8n agrega un nodo Webhook (POST) y copia su URL de producción en el campo saliente.',
      'Para enviar datos HACIA el CRM, usa un nodo HTTP Request hacia la Edge Function con ?channel=n8n y el secreto en el header x-nexo-secret.',
      'Usa “Enviar evento de prueba” para comprobar la conexión desde esta pantalla.',
    ],
  },
];

export const AGENT_META: Record<
  AgentProviderId,
  { name: string; vendor: string; description: string; defaultModel: string; models: string[]; docs: string }
> = {
  openrouter: {
    name: 'OpenRouter · Mistral',
    vendor: 'OpenRouter (Mistral AI)',
    description:
      'Modelo Mistral vía OpenRouter (proveedor por defecto de Nexo). La llave vive solo como secreto en la Edge Function ai-chat; aquí solo se configura el modo.',
    defaultModel: 'mistralai/mistral-small-2603',
    models: [
      'mistralai/mistral-small-2603',
      'mistralai/mistral-small-2603:batch',
      'mistralai/mistral-small-3.1-24b-instruct',
      'mistralai/mistral-medium-3-5',
      'mistralai/mistral-large-2512',
    ],
    docs: 'https://openrouter.ai/docs',
  },
  'meta-muse': {
    name: 'Muse (Meta)',
    vendor: 'Meta',
    description:
      'Modelo de Meta. Su API pública aún no está disponible para todos los desarrolladores: este proveedor queda listo en la interfaz y en modo demo hasta que Meta libere acceso por API.',
    defaultModel: 'muse-demo',
    models: ['muse-demo'],
    docs: 'https://ai.meta.com/',
  },
  claude: {
    name: 'Claude (Anthropic)',
    vendor: 'Anthropic',
    description: 'Modelos Claude vía la API de Anthropic. En producción la llave vive en los secretos de la Edge Function ai-chat.',
    defaultModel: 'claude-sonnet-4-5',
    models: ['claude-sonnet-4-5', 'claude-opus-4-1', 'claude-3-5-haiku-latest'],
    docs: 'https://docs.anthropic.com/',
  },
  chatgpt: {
    name: 'ChatGPT (OpenAI)',
    vendor: 'OpenAI',
    description: 'Modelos GPT vía la API de OpenAI. En producción la llave vive en los secretos de la Edge Function ai-chat.',
    defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'],
    docs: 'https://platform.openai.com/docs',
  },
};

export const DEFAULT_SETTINGS: IntegrationsSettings = {
  supabaseUrl: '',
  supabaseAnonKey: '',
  channels: channelDefaults(),
  agents: {
    openrouter: {
      id: 'openrouter',
      enabled: true,
      apiKey: '',
      model: 'mistralai/mistral-small-2603',
      temperature: 0.4,
      systemPrompt:
        'Eres el asistente del CRM Nexo. Responde SOLO con información de los datos del CRM que se te entregan. Si algo no está en esos datos, dilo claramente y no inventes.',
      mode: 'edge-function',
      edgeFunctionUrl: 'https://qqxhmjdzshqqiyzwvhnm.supabase.co/functions/v1/ai-chat',
    },
    'meta-muse': {
      id: 'meta-muse',
      enabled: false,
      apiKey: '',
      model: 'muse-demo',
      temperature: 0.4,
      systemPrompt:
        'Eres el asistente del CRM Nexo. Responde SOLO con información de los datos del CRM que se te entregan. Si algo no está en esos datos, dilo claramente y no inventes.',
      mode: 'demo',
      edgeFunctionUrl: '',
    },
    claude: {
      id: 'claude',
      enabled: false,
      apiKey: '',
      model: 'claude-sonnet-4-5',
      temperature: 0.4,
      systemPrompt:
        'Eres el asistente del CRM Nexo. Responde SOLO con información de los datos del CRM que se te entregan. Si algo no está en esos datos, dilo claramente y no inventes.',
      mode: 'demo',
      edgeFunctionUrl: '',
    },
    chatgpt: {
      id: 'chatgpt',
      enabled: false,
      apiKey: '',
      model: 'gpt-4o-mini',
      temperature: 0.4,
      systemPrompt:
        'Eres el asistente del CRM Nexo. Responde SOLO con información de los datos del CRM que se te entregan. Si algo no está en esos datos, dilo claramente y no inventes.',
      mode: 'demo',
      edgeFunctionUrl: '',
    },
  },
  chatbot: {
    provider: 'openrouter',
    greeting: 'Hola, soy el asistente de Nexo CRM. Pregúntame por tus contactos, conversaciones u oportunidades: solo respondo con datos de tu CRM.',
  },
};

export const SETTINGS_KEY = 'nexo-crm-integrations-v1';

export function loadSettings(): IntegrationsSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return structuredClone(DEFAULT_SETTINGS);
    const parsed = JSON.parse(raw) as Partial<IntegrationsSettings>;
    // Mezcla con defaults para que campos nuevos nunca rompan la carga.
    const merged: IntegrationsSettings = {
      ...structuredClone(DEFAULT_SETTINGS),
      ...parsed,
      channels: { ...channelDefaults(), ...(parsed.channels ?? {}) },
      agents: {
        ...structuredClone(DEFAULT_SETTINGS.agents),
        ...((parsed.agents ?? {}) as IntegrationsSettings['agents']),
      },
      chatbot: { ...DEFAULT_SETTINGS.chatbot, ...(parsed.chatbot ?? {}) },
    };
    return merged;
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

export function saveSettings(settings: IntegrationsSettings): boolean {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    return true;
  } catch (error) {
    console.error('No se pudo guardar la configuración de integraciones', error);
    return false;
  }
}

/** URL pública del webhook entrante de un canal, según la URL de Supabase configurada. */
export function webhookUrlFor(settings: IntegrationsSettings, channel: ChannelId): string {
  const base = settings.supabaseUrl.replace(/\/$/, '');
  if (base) return `${base}/functions/v1/channels-webhook?channel=${channel}`;
  return CHANNEL_PLACEHOLDER_URL;
}

export const CHANNEL_PLACEHOLDER_URL =
  'https://TU-PROYECTO.supabase.co/functions/v1/channels-webhook?channel=…';
