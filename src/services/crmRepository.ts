import { getSupabase } from '../lib/supabase';
import { uid } from '../types';
import type {
  Channel,
  Contact,
  ContactSource,
  Conversation,
  ConversationStatus,
  CrmData,
  Message,
  Opportunity,
  OpportunityStage,
  Priority,
} from '../types';

/**
 * Acceso a los datos del CRM en Supabase (Postgres).
 *
 * - Es el ÚNICO lugar donde se traduce snake_case (BD) ↔ camelCase (app).
 * - Nunca se envía `owner_id`: la BD lo llena con `auth.uid()` y las políticas
 *   RLS garantizan que cada usuario solo lea y escriba sus propias filas.
 * - En la app los mensajes viajan dentro de cada conversación; en la BD viven
 *   en la tabla `messages` (FK `conversation_id`).
 */

// ---------------------------------------------------------------------------
// Filas de la base de datos
// ---------------------------------------------------------------------------

interface ContactRow {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  company: string | null;
  source: string;
  tags: string[] | null;
  notes: string | null;
  created_at: string;
}

interface ConversationRow {
  id: string;
  contact_id: string;
  channel: string;
  last_message_at: string;
  priority: string;
  status: string;
  tags: string[] | null;
  created_at: string;
}

interface MessageRow {
  id: string;
  conversation_id: string;
  sender: string;
  text: string;
  sent_at: string;
}

interface OpportunityRow {
  id: string;
  name: string;
  contact_id: string;
  /** `numeric(12,2)`: PostgREST puede devolverlo como número o como texto. */
  estimated_value: number | string;
  stage: string;
  notes: string | null;
  created_at: string;
}

const CONTACT_COLUMNS = 'id, full_name, email, phone, company, source, tags, notes, created_at';
const CONVERSATION_COLUMNS =
  'id, contact_id, channel, last_message_at, priority, status, tags, created_at';
const MESSAGE_COLUMNS = 'id, conversation_id, sender, text, sent_at';
const OPPORTUNITY_COLUMNS = 'id, name, contact_id, estimated_value, stage, notes, created_at';

/** Límite por petición de PostgREST en Supabase (max rows por defecto: 1000). */
const PAGE_SIZE = 1000;
/** Filas por petición al insertar en lote (importación). */
const INSERT_CHUNK_SIZE = 500;
/** Ids por petición al borrar con `in` (cabe en la URL). */
const DELETE_CHUNK_SIZE = 100;
const MAX_ESTIMATED_VALUE = 9_999_999_999.99;

// ---------------------------------------------------------------------------
// Errores
// ---------------------------------------------------------------------------

export const DUPLICATE_EMAIL_MESSAGE = 'Ya existe un contacto con este correo electrónico.';

export class RecordNotFoundError extends Error {
  constructor() {
    super('El registro ya no existe en la nube o no tienes permiso para modificarlo.');
    this.name = 'RecordNotFoundError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function errorCode(error: unknown): string {
  return isRecord(error) && typeof error.code === 'string' ? error.code : '';
}

/** Postgres 23505: viola una restricción única (correo repetido por usuario). */
export function isUniqueViolation(error: unknown): boolean {
  return errorCode(error) === '23505';
}

function isNetworkFailure(error: unknown): boolean {
  if (!isRecord(error)) return false;
  const text = `${String(error.message ?? '')} ${String(error.details ?? '')}`.toLowerCase();
  return (
    text.includes('failed to fetch') ||
    text.includes('networkerror') ||
    text.includes('load failed') ||
    text.includes('network request failed')
  );
}

/** Mensaje en español para un error de lectura/escritura en Supabase. */
export function describeCloudError(error: unknown, fallback: string): string {
  if (error instanceof RecordNotFoundError) return error.message;
  if (isNetworkFailure(error)) {
    return 'No hay conexión con la nube. Revisa tu internet e inténtalo de nuevo.';
  }
  switch (errorCode(error)) {
    case '23505':
      return DUPLICATE_EMAIL_MESSAGE;
    case '23503':
      return 'El contacto o la conversación asociada ya no existe en la nube.';
    case '23514':
      return 'Algún dato no cumple las reglas de la base de datos.';
    case '23502':
    case '42501':
      return 'Tu sesión no tiene permiso para guardar este registro. Cierra sesión y vuelve a entrar.';
    case 'PGRST301':
    case 'PGRST303':
      return 'Tu sesión expiró. Cierra sesión y vuelve a entrar.';
    case '42P01':
    case 'PGRST205':
      return 'La base de datos todavía no tiene las tablas del CRM. Revisa que las migraciones estén aplicadas.';
    default:
      return fallback;
  }
}

/** Mensaje para un fallo al importar datos de ejemplo o del navegador. */
export function describeImportError(error: unknown): string {
  if (isUniqueViolation(error)) {
    return 'Algunos de esos contactos ya existen en tu cuenta (mismo correo electrónico). No se importaron para evitar duplicados.';
  }
  return describeCloudError(error, 'No se pudieron guardar los datos en la nube. Inténtalo de nuevo.');
}

// ---------------------------------------------------------------------------
// Conversión snake_case ↔ camelCase
// ---------------------------------------------------------------------------

function toIsoString(value: string | null | undefined, fallback: string): string {
  if (!value) return fallback;
  const time = Date.parse(value);
  return Number.isNaN(time) ? fallback : new Date(time).toISOString();
}

function toMoney(value: unknown): number {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return 0;
  return Math.min(Math.round(amount * 100) / 100, MAX_ESTIMATED_VALUE);
}

function contactFromRow(row: ContactRow): Contact {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone ?? '',
    company: row.company ?? '',
    source: row.source as ContactSource,
    tags: row.tags ?? [],
    notes: row.notes ?? '',
    createdAt: toIsoString(row.created_at, new Date().toISOString()),
  };
}

function contactToFields(contact: Omit<Contact, 'id' | 'createdAt'>) {
  return {
    full_name: contact.fullName,
    email: contact.email,
    phone: contact.phone,
    company: contact.company,
    source: contact.source,
    tags: contact.tags,
    notes: contact.notes,
  };
}

function contactToRow(contact: Contact): ContactRow {
  return { id: contact.id, ...contactToFields(contact), created_at: contact.createdAt };
}

function messageFromRow(row: MessageRow): Message {
  return {
    id: row.id,
    sender: row.sender === 'agent' ? 'agent' : 'contact',
    text: row.text,
    sentAt: toIsoString(row.sent_at, new Date().toISOString()),
  };
}

function messageToRow(conversationId: string, message: Message): MessageRow {
  return {
    id: message.id,
    conversation_id: conversationId,
    sender: message.sender,
    text: message.text,
    sent_at: message.sentAt,
  };
}

function conversationFromRow(row: ConversationRow, messages: Message[]): Conversation {
  const now = new Date().toISOString();
  return {
    id: row.id,
    contactId: row.contact_id,
    channel: row.channel as Channel,
    messages,
    lastMessageAt: toIsoString(row.last_message_at, now),
    priority: row.priority as Priority,
    status: row.status as ConversationStatus,
    tags: row.tags ?? [],
    createdAt: toIsoString(row.created_at, now),
  };
}

function conversationToRow(conversation: Conversation): ConversationRow {
  return {
    id: conversation.id,
    contact_id: conversation.contactId,
    channel: conversation.channel,
    last_message_at: conversation.lastMessageAt,
    priority: conversation.priority,
    status: conversation.status,
    tags: conversation.tags,
    created_at: conversation.createdAt,
  };
}

function opportunityFromRow(row: OpportunityRow): Opportunity {
  return {
    id: row.id,
    name: row.name,
    contactId: row.contact_id,
    estimatedValue: toMoney(row.estimated_value),
    stage: row.stage as OpportunityStage,
    notes: row.notes ?? '',
    createdAt: toIsoString(row.created_at, new Date().toISOString()),
  };
}

function opportunityToRow(opportunity: Opportunity): OpportunityRow {
  return {
    id: opportunity.id,
    name: opportunity.name,
    contact_id: opportunity.contactId,
    estimated_value: toMoney(opportunity.estimatedValue),
    stage: opportunity.stage,
    notes: opportunity.notes,
    created_at: opportunity.createdAt,
  };
}

export type ConversationPatch = Partial<
  Pick<Conversation, 'status' | 'priority' | 'lastMessageAt' | 'tags'>
>;
export type OpportunityPatch = Partial<Omit<Opportunity, 'id' | 'createdAt'>>;

function conversationPatchToRow(patch: ConversationPatch): Partial<ConversationRow> {
  const row: Partial<ConversationRow> = {};
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.priority !== undefined) row.priority = patch.priority;
  if (patch.lastMessageAt !== undefined) row.last_message_at = patch.lastMessageAt;
  if (patch.tags !== undefined) row.tags = patch.tags;
  return row;
}

function opportunityPatchToRow(patch: OpportunityPatch): Partial<OpportunityRow> {
  const row: Partial<OpportunityRow> = {};
  if (patch.name !== undefined) row.name = patch.name;
  if (patch.contactId !== undefined) row.contact_id = patch.contactId;
  if (patch.estimatedValue !== undefined) row.estimated_value = toMoney(patch.estimatedValue);
  if (patch.stage !== undefined) row.stage = patch.stage;
  if (patch.notes !== undefined) row.notes = patch.notes;
  return row;
}

// ---------------------------------------------------------------------------
// Lectura
// ---------------------------------------------------------------------------

async function fetchAllRows<Row>(table: string, columns: string, orderColumn: string): Promise<Row[]> {
  const client = getSupabase();
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await client
      .from(table)
      .select(columns)
      .order(orderColumn, { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const page = (data ?? []) as unknown as Row[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

/** Trae todo el CRM del usuario con sesión iniciada (RLS filtra por dueño). */
export async function fetchCrmData(): Promise<CrmData> {
  const [contactRows, conversationRows, messageRows, opportunityRows] = await Promise.all([
    fetchAllRows<ContactRow>('contacts', CONTACT_COLUMNS, 'created_at'),
    fetchAllRows<ConversationRow>('conversations', CONVERSATION_COLUMNS, 'created_at'),
    fetchAllRows<MessageRow>('messages', MESSAGE_COLUMNS, 'sent_at'),
    fetchAllRows<OpportunityRow>('opportunities', OPPORTUNITY_COLUMNS, 'created_at'),
  ]);

  // Los mensajes ya llegan ordenados por sent_at; se agrupan por conversación.
  const messagesByConversation = new Map<string, Message[]>();
  for (const row of messageRows) {
    const list = messagesByConversation.get(row.conversation_id);
    if (list) list.push(messageFromRow(row));
    else messagesByConversation.set(row.conversation_id, [messageFromRow(row)]);
  }

  return {
    contacts: contactRows.map(contactFromRow),
    conversations: conversationRows.map((row) =>
      conversationFromRow(row, messagesByConversation.get(row.id) ?? []),
    ),
    opportunities: opportunityRows.map(opportunityFromRow),
  };
}

// ---------------------------------------------------------------------------
// Escritura
// ---------------------------------------------------------------------------

async function insertRows(table: string, rows: object[]): Promise<void> {
  if (rows.length === 0) return;
  const { error } = await getSupabase().from(table).insert(rows);
  if (error) throw error;
}

async function updateRow(table: string, id: string, fields: object): Promise<void> {
  const { data, error } = await getSupabase().from(table).update(fields).eq('id', id).select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw new RecordNotFoundError();
}

export async function insertContact(contact: Contact): Promise<void> {
  await insertRows('contacts', [contactToRow(contact)]);
}

export async function updateContact(contact: Contact): Promise<void> {
  await updateRow('contacts', contact.id, contactToFields(contact));
}

/** Crea la conversación y, si trae mensajes, los guarda en `messages`. */
export async function insertConversation(conversation: Conversation): Promise<void> {
  await insertRows('conversations', [conversationToRow(conversation)]);
  await insertRows(
    'messages',
    conversation.messages.map((message) => messageToRow(conversation.id, message)),
  );
}

export async function updateConversation(id: string, patch: ConversationPatch): Promise<void> {
  await updateRow('conversations', id, conversationPatchToRow(patch));
}

/** Agrega un mensaje y actualiza `last_message_at` de su conversación. */
export async function insertMessage(conversationId: string, message: Message): Promise<void> {
  await insertRows('messages', [messageToRow(conversationId, message)]);
  await updateRow('conversations', conversationId, { last_message_at: message.sentAt });
}

export async function insertOpportunity(opportunity: Opportunity): Promise<void> {
  await insertRows('opportunities', [opportunityToRow(opportunity)]);
}

export async function updateOpportunity(id: string, patch: OpportunityPatch): Promise<void> {
  await updateRow('opportunities', id, opportunityPatchToRow(patch));
}

// ---------------------------------------------------------------------------
// Importación (datos de ejemplo o datos antiguos del navegador)
// ---------------------------------------------------------------------------

export interface ImportSummary {
  contacts: number;
  conversations: number;
  messages: number;
  opportunities: number;
}

/**
 * Copia los datos con ids nuevos (UUID), manteniendo las relaciones
 * contacto → conversación → mensajes y contacto → oportunidad.
 * Descarta registros huérfanos y mensajes vacíos (la BD los rechazaría) y
 * fusiona contactos con el mismo correo (la BD exige correo único por usuario).
 */
export function withFreshIds(source: CrmData): { data: CrmData; summary: ImportSummary } {
  const now = new Date().toISOString();
  const contactIds = new Map<string, string>();
  const idByEmail = new Map<string, string>();
  const contacts: Contact[] = [];

  for (const contact of source.contacts) {
    const email = contact.email.trim();
    const emailKey = email.toLowerCase();
    const existingId = emailKey ? idByEmail.get(emailKey) : undefined;
    if (existingId) {
      contactIds.set(contact.id, existingId);
      continue;
    }
    const id = uid();
    contactIds.set(contact.id, id);
    if (emailKey) idByEmail.set(emailKey, id);
    contacts.push({
      ...contact,
      id,
      fullName: contact.fullName.trim(),
      email,
      tags: [...contact.tags],
      createdAt: toIsoString(contact.createdAt, now),
    });
  }

  const conversations: Conversation[] = [];
  let messageCount = 0;
  for (const conversation of source.conversations) {
    const contactId = contactIds.get(conversation.contactId);
    if (!contactId) continue;
    const messages = conversation.messages
      .filter((message) => message.text.trim() !== '')
      .map((message) => ({ ...message, id: uid(), sentAt: toIsoString(message.sentAt, now) }));
    messageCount += messages.length;
    conversations.push({
      ...conversation,
      id: uid(),
      contactId,
      messages,
      tags: [...conversation.tags],
      lastMessageAt: toIsoString(conversation.lastMessageAt, now),
      createdAt: toIsoString(conversation.createdAt, now),
    });
  }

  const opportunities: Opportunity[] = [];
  for (const opportunity of source.opportunities) {
    const contactId = contactIds.get(opportunity.contactId);
    if (!contactId) continue;
    opportunities.push({
      ...opportunity,
      id: uid(),
      contactId,
      estimatedValue: toMoney(opportunity.estimatedValue),
      createdAt: toIsoString(opportunity.createdAt, now),
    });
  }

  return {
    data: { contacts, conversations, opportunities },
    summary: {
      contacts: contacts.length,
      conversations: conversations.length,
      messages: messageCount,
      opportunities: opportunities.length,
    },
  };
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

/** Borra contactos recién importados; en cascada se van sus conversaciones,
 * mensajes y oportunidades. Es un intento de "deshacer" si la importación falla. */
async function rollbackContacts(contactIds: string[]): Promise<void> {
  const client = getSupabase();
  for (const ids of chunk(contactIds, DELETE_CHUNK_SIZE)) {
    const { error } = await client.from('contacts').delete().in('id', ids);
    if (error) {
      console.error('No se pudo deshacer la importación parcial:', error);
      return;
    }
  }
}

/** Inserta un CRM completo (ya con ids nuevos) respetando el orden de las FK. */
export async function importCrmData(data: CrmData): Promise<void> {
  const insertedContactIds: string[] = [];
  try {
    for (const rows of chunk(data.contacts.map(contactToRow), INSERT_CHUNK_SIZE)) {
      await insertRows('contacts', rows);
      insertedContactIds.push(...rows.map((row) => row.id));
    }
    for (const rows of chunk(data.conversations.map(conversationToRow), INSERT_CHUNK_SIZE)) {
      await insertRows('conversations', rows);
    }
    const messageRows = data.conversations.flatMap((conversation) =>
      conversation.messages.map((message) => messageToRow(conversation.id, message)),
    );
    for (const rows of chunk(messageRows, INSERT_CHUNK_SIZE)) {
      await insertRows('messages', rows);
    }
    for (const rows of chunk(data.opportunities.map(opportunityToRow), INSERT_CHUNK_SIZE)) {
      await insertRows('opportunities', rows);
    }
  } catch (error) {
    if (insertedContactIds.length > 0) {
      await rollbackContacts(insertedContactIds);
    }
    throw error;
  }
}
