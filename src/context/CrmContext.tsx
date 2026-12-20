import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { seedData } from '../data/seed';
import { loadData, saveData } from '../services/storage';
import { uid } from '../types';
import type {
  Channel,
  Contact,
  Conversation,
  ConversationStatus,
  CrmData,
  Opportunity,
  OpportunityStage,
  Priority,
} from '../types';

export type AddContactResult = { ok: true; contact: Contact } | { ok: false; error: string };
export type UpdateContactResult = AddContactResult;

export interface CrmContextValue {
  data: CrmData;
  contacts: Contact[];
  conversations: Conversation[];
  opportunities: Opportunity[];
  storageError: boolean;
  toast: string | null;
  showToast: (msg: string) => void;
  getContactById: (id: string) => Contact | undefined;
  addContact: (input: Omit<Contact, 'id' | 'createdAt'>) => AddContactResult;
  updateContact: (id: string, input: Omit<Contact, 'id' | 'createdAt'>) => UpdateContactResult;
  addConversation: (input: {
    contactId: string;
    channel: Channel;
    priority: Priority;
    tags: string[];
    initialText: string;
  }) => Conversation;
  addMessage: (conversationId: string, text: string) => void;
  updateConversationStatus: (id: string, status: ConversationStatus) => void;
  updateConversationPriority: (id: string, priority: Priority) => void;
  addOpportunity: (input: Omit<Opportunity, 'id' | 'createdAt'>) => Opportunity;
  updateOpportunity: (
    id: string,
    input: Omit<Opportunity, 'id' | 'createdAt'>,
  ) => Opportunity | undefined;
  moveOpportunity: (id: string, stage: OpportunityStage) => Opportunity | undefined;
}

const CrmContext = createContext<CrmContextValue | null>(null);

function validateContactInput(
  input: Omit<Contact, 'id' | 'createdAt'>,
  contacts: Contact[],
  excludeId?: string,
): { ok: true } | { ok: false; error: string } {
  if (!input.fullName.trim()) {
    return { ok: false, error: 'El nombre completo es obligatorio.' };
  }
  const email = input.email.trim();
  if (!email) {
    return { ok: false, error: 'El correo electrónico es obligatorio.' };
  }
  const normalizedEmail = email.toLowerCase();
  const duplicated = contacts.some(
    (contact) =>
      contact.id !== excludeId &&
      contact.email.trim() !== '' &&
      contact.email.trim().toLowerCase() === normalizedEmail,
  );
  if (duplicated) {
    return { ok: false, error: 'Ya existe un contacto con este correo electrónico.' };
  }
  return { ok: true };
}

export function CrmProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<CrmData>(() => loadData() ?? seedData);
  const [storageError, setStorageError] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const dataRef = useRef(data);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const ok = saveData(data);
    setStorageError(!ok);
  }, [data]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  function commitData(nextData: CrmData) {
    dataRef.current = nextData;
    setData(nextData);
  }

  function showToast(msg: string) {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast(msg);
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3500);
  }

  function getContactById(id: string): Contact | undefined {
    return dataRef.current.contacts.find((contact) => contact.id === id);
  }

  function addContact(input: Omit<Contact, 'id' | 'createdAt'>): AddContactResult {
    const validation = validateContactInput(input, dataRef.current.contacts);
    if (!validation.ok) {
      return validation;
    }
    const contact: Contact = {
      ...input,
      fullName: input.fullName.trim(),
      email: input.email.trim(),
      tags: [...input.tags],
      id: uid(),
      createdAt: new Date().toISOString(),
    };
    commitData({
      ...dataRef.current,
      contacts: [...dataRef.current.contacts, contact],
    });
    return { ok: true, contact };
  }

  function updateContact(
    id: string,
    input: Omit<Contact, 'id' | 'createdAt'>,
  ): UpdateContactResult {
    const validation = validateContactInput(input, dataRef.current.contacts, id);
    if (!validation.ok) {
      return validation;
    }
    const existing = dataRef.current.contacts.find((contact) => contact.id === id);
    if (!existing) {
      return { ok: false, error: 'No se encontró el contacto que se intentó actualizar.' };
    }
    const contact: Contact = {
      ...existing,
      ...input,
      fullName: input.fullName.trim(),
      email: input.email.trim(),
      tags: [...input.tags],
      id: existing.id,
      createdAt: existing.createdAt,
    };
    commitData({
      ...dataRef.current,
      contacts: dataRef.current.contacts.map((current) =>
        current.id === id ? contact : current,
      ),
    });
    return { ok: true, contact };
  }

  function addConversation(input: {
    contactId: string;
    channel: Channel;
    priority: Priority;
    tags: string[];
    initialText: string;
  }): Conversation {
    const now = new Date().toISOString();
    const initialText = input.initialText.trim();
    const conversation: Conversation = {
      id: uid(),
      contactId: input.contactId,
      channel: input.channel,
      messages:
        initialText !== ''
          ? [{ id: uid(), sender: 'contact', text: initialText, sentAt: now }]
          : [],
      lastMessageAt: now,
      priority: input.priority,
      status: 'Abierta',
      tags: [...input.tags],
      createdAt: now,
    };
    commitData({
      ...dataRef.current,
      conversations: [...dataRef.current.conversations, conversation],
    });
    return conversation;
  }

  function addMessage(conversationId: string, text: string): void {
    const trimmedText = text.trim();
    if (trimmedText === '') {
      return;
    }
    const now = new Date().toISOString();
    commitData({
      ...dataRef.current,
      conversations: dataRef.current.conversations.map((conversation) => {
        if (conversation.id !== conversationId) {
          return conversation;
        }
        return {
          ...conversation,
          messages: [
            ...conversation.messages,
            { id: uid(), sender: 'agent' as const, text: trimmedText, sentAt: now },
          ],
          lastMessageAt: now,
        };
      }),
    });
  }

  function updateConversationStatus(id: string, status: ConversationStatus): void {
    commitData({
      ...dataRef.current,
      conversations: dataRef.current.conversations.map((conversation) =>
        conversation.id === id ? { ...conversation, status } : conversation,
      ),
    });
  }

  function updateConversationPriority(id: string, priority: Priority): void {
    commitData({
      ...dataRef.current,
      conversations: dataRef.current.conversations.map((conversation) =>
        conversation.id === id ? { ...conversation, priority } : conversation,
      ),
    });
  }

  function addOpportunity(input: Omit<Opportunity, 'id' | 'createdAt'>): Opportunity {
    const opportunity: Opportunity = {
      ...input,
      id: uid(),
      createdAt: new Date().toISOString(),
    };
    commitData({
      ...dataRef.current,
      opportunities: [...dataRef.current.opportunities, opportunity],
    });
    return opportunity;
  }

  function updateOpportunity(
    id: string,
    input: Omit<Opportunity, 'id' | 'createdAt'>,
  ): Opportunity | undefined {
    const existing = dataRef.current.opportunities.find(
      (opportunity) => opportunity.id === id,
    );
    if (!existing) {
      return undefined;
    }
    const opportunity: Opportunity = {
      ...existing,
      ...input,
      id: existing.id,
      createdAt: existing.createdAt,
    };
    commitData({
      ...dataRef.current,
      opportunities: dataRef.current.opportunities.map((current) =>
        current.id === id ? opportunity : current,
      ),
    });
    return opportunity;
  }

  function moveOpportunity(id: string, stage: OpportunityStage): Opportunity | undefined {
    const existing = dataRef.current.opportunities.find(
      (opportunity) => opportunity.id === id,
    );
    if (!existing) {
      return undefined;
    }
    const opportunity: Opportunity = { ...existing, stage };
    commitData({
      ...dataRef.current,
      opportunities: dataRef.current.opportunities.map((current) =>
        current.id === id ? opportunity : current,
      ),
    });
    return opportunity;
  }

  const value: CrmContextValue = {
    data,
    contacts: data.contacts,
    conversations: data.conversations,
    opportunities: data.opportunities,
    storageError,
    toast,
    showToast,
    getContactById,
    addContact,
    updateContact,
    addConversation,
    addMessage,
    updateConversationStatus,
    updateConversationPriority,
    addOpportunity,
    updateOpportunity,
    moveOpportunity,
  };

  return <CrmContext.Provider value={value}>{children}</CrmContext.Provider>;
}

export function useCrm(): CrmContextValue {
  const context = useContext(CrmContext);
  if (!context) {
    throw new Error('useCrm debe usarse dentro de un CrmProvider.');
  }
  return context;
}
