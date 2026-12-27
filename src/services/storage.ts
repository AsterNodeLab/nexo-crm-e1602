import {
  CHANNELS,
  CONTACT_SOURCES,
  CONVERSATION_STATUSES,
  OPPORTUNITY_STAGES,
  PRIORITIES,
} from '../types';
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
 * Datos de la versión local (Fase 01) de Nexo CRM.
 *
 * Desde que el CRM se guarda en Supabase, este módulo SOLO lee lo que haya
 * quedado en el localStorage de este navegador para ofrecer importarlo a la
 * cuenta del usuario. Nunca escribe ni borra esa copia local.
 */
export const STORAGE_KEY = 'nexo-crm-data-v1';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isContact(value: unknown): value is Contact {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.fullName === 'string' &&
    typeof value.email === 'string' &&
    typeof value.phone === 'string' &&
    typeof value.company === 'string' &&
    typeof value.source === 'string' &&
    CONTACT_SOURCES.includes(value.source as ContactSource) &&
    isStringArray(value.tags) &&
    typeof value.notes === 'string' &&
    typeof value.createdAt === 'string'
  );
}

function isMessage(value: unknown): value is Message {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    (value.sender === 'contact' || value.sender === 'agent') &&
    typeof value.text === 'string' &&
    typeof value.sentAt === 'string'
  );
}

function isConversation(value: unknown): value is Conversation {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.contactId === 'string' &&
    typeof value.channel === 'string' &&
    CHANNELS.includes(value.channel as Channel) &&
    Array.isArray(value.messages) &&
    value.messages.every(isMessage) &&
    typeof value.lastMessageAt === 'string' &&
    typeof value.priority === 'string' &&
    PRIORITIES.includes(value.priority as Priority) &&
    typeof value.status === 'string' &&
    CONVERSATION_STATUSES.includes(value.status as ConversationStatus) &&
    isStringArray(value.tags) &&
    typeof value.createdAt === 'string'
  );
}

function isOpportunity(value: unknown): value is Opportunity {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.contactId === 'string' &&
    typeof value.estimatedValue === 'number' &&
    typeof value.stage === 'string' &&
    OPPORTUNITY_STAGES.includes(value.stage as OpportunityStage) &&
    typeof value.notes === 'string' &&
    typeof value.createdAt === 'string'
  );
}

function isCrmData(value: unknown): value is CrmData {
  return (
    isRecord(value) &&
    Array.isArray(value.contacts) &&
    value.contacts.every(isContact) &&
    Array.isArray(value.conversations) &&
    value.conversations.every(isConversation) &&
    Array.isArray(value.opportunities) &&
    value.opportunities.every(isOpportunity)
  );
}

export function loadData(): CrmData | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isCrmData(parsed)) {
      console.error('Los datos guardados del CRM no tienen la forma esperada; se ignoraron sin borrarlos.');
      return null;
    }
    return parsed;
  } catch (error) {
    console.error('No se pudieron cargar los datos guardados del CRM:', error);
    return null;
  }
}

export function hasStoredData(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null;
  } catch (error) {
    console.error('No se pudo revisar si existen datos guardados del CRM:', error);
    return false;
  }
}
