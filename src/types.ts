export type Channel = 'WhatsApp' | 'Instagram' | 'Facebook' | 'Telegram' | 'Correo';
export type ContactSource = Channel | 'Referido' | 'Sitio web';
export type ConversationStatus = 'Abierta' | 'Pendiente' | 'Resuelta';
export type Priority = 'Baja' | 'Media' | 'Alta';
export type OpportunityStage = 'Nuevo prospecto' | 'Contactado' | 'En negociación' | 'Ganado' | 'Perdido';

export interface Contact {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  company: string;
  source: ContactSource;
  tags: string[];
  notes: string;
  createdAt: string;
}

export interface Message {
  id: string;
  sender: 'contact' | 'agent';
  text: string;
  sentAt: string;
}

export interface Conversation {
  id: string;
  contactId: string;
  channel: Channel;
  messages: Message[];
  lastMessageAt: string;
  priority: Priority;
  status: ConversationStatus;
  tags: string[];
  createdAt: string;
}

export interface Opportunity {
  id: string;
  name: string;
  contactId: string;
  estimatedValue: number;
  stage: OpportunityStage;
  notes: string;
  createdAt: string;
}

export interface CrmData {
  contacts: Contact[];
  conversations: Conversation[];
  opportunities: Opportunity[];
}

export const CHANNELS: readonly Channel[] = [
  'WhatsApp',
  'Instagram',
  'Facebook',
  'Telegram',
  'Correo',
];

export const CONTACT_SOURCES: readonly ContactSource[] = [
  'WhatsApp',
  'Instagram',
  'Facebook',
  'Telegram',
  'Correo',
  'Referido',
  'Sitio web',
];

export const CONVERSATION_STATUSES: readonly ConversationStatus[] = [
  'Abierta',
  'Pendiente',
  'Resuelta',
];

export const PRIORITIES: readonly Priority[] = ['Baja', 'Media', 'Alta'];

export const OPPORTUNITY_STAGES: readonly OpportunityStage[] = [
  'Nuevo prospecto',
  'Contactado',
  'En negociación',
  'Ganado',
  'Perdido',
];

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${Math.random()
    .toString(36)
    .slice(2, 10)}`;
}
