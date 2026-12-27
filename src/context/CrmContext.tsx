import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import SignOutButton from '../components/SignOutButton';
import StatusScreen from '../components/StatusScreen';
import { seedData } from '../data/seed';
import * as repo from '../services/crmRepository';
import type { ImportSummary } from '../services/crmRepository';
import { getSupabase, supabaseConfig } from '../lib/supabase';
import { loadData as loadBrowserData } from '../services/storage';
import { uid } from '../types';
import type {
  Channel,
  Contact,
  Conversation,
  ConversationStatus,
  CrmData,
  Message,
  Opportunity,
  OpportunityStage,
  Priority,
} from '../types';

export type AddContactResult = { ok: true; contact: Contact } | { ok: false; error: string };
export type UpdateContactResult = AddContactResult;
export type CrmLoadStatus = 'loading' | 'ready' | 'error';
export type ToastTone = 'info' | 'error';
export type ImportSource = 'sample' | 'browser';
export type ImportResult = { ok: true; summary: ImportSummary } | { ok: false; error: string };

export interface CrmContextValue {
  data: CrmData;
  contacts: Contact[];
  conversations: Conversation[];
  opportunities: Opportunity[];
  /** Estado de la carga inicial desde Supabase. */
  loadStatus: CrmLoadStatus;
  /** true cuando la cuenta no tiene contactos, conversaciones ni oportunidades. */
  isEmpty: boolean;
  /** true si este navegador conserva datos válidos de la versión local (Fase 01). */
  hasBrowserData: boolean;
  /** Copia a la nube los datos de ejemplo o los del navegador (ids nuevos). */
  importData: (source: ImportSource) => Promise<ImportResult>;
  /**
   * true cuando NO se pudo guardar el último cambio en la nube (Supabase).
   * Se apaga al guardar con éxito el siguiente cambio o con dismissStorageError.
   */
  storageError: boolean;
  dismissStorageError: () => void;
  /**
   * Relee las tablas del usuario desde Supabase y reemplaza el estado local.
   * Lo usan los módulos en tiempo real (Supabase Realtime) cuando otra
   * sesión/dispositivo modifica los datos. No dispara escrituras.
   */
  reload: () => Promise<void>;
  /** Resuelve cuando terminan de guardarse los cambios pendientes. */
  waitForPendingWrites: () => Promise<void>;
  toast: string | null;
  toastTone: ToastTone;
  showToast: (msg: string, tone?: ToastTone) => void;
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

const EMPTY_DATA: CrmData = { contacts: [], conversations: [], opportunities: [] };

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
    return { ok: false, error: repo.DUPLICATE_EMAIL_MESSAGE };
  }
  return { ok: true };
}

function hasImportableBrowserData(): boolean {
  const stored = loadBrowserData();
  return stored !== null && stored.contacts.length > 0;
}

/**
 * Estado global del CRM, sincronizado con Supabase.
 *
 * - Al montar, trae los datos del usuario con sesión iniciada.
 * - Los cambios son optimistas: se reflejan al instante en pantalla y se
 *   guardan en la nube en una cola (en orden, para respetar dependencias como
 *   "crear contacto → crear su conversación").
 * - Si un guardado falla, se muestra un aviso y, cuando la cola termina, se
 *   recargan los datos desde la nube para mostrar la información real.
 */
export function CrmProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<CrmData>(EMPTY_DATA);
  const [loadStatus, setLoadStatus] = useState<CrmLoadStatus>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [storageError, setStorageError] = useState(false);
  const [hasBrowserData] = useState(hasImportableBrowserData);
  const [toast, setToast] = useState<string | null>(null);
  const [toastTone, setToastTone] = useState<ToastTone>('info');
  const dataRef = useRef(data);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(false);
  /** Cada carga recibe un número; solo se aplica la respuesta más reciente. */
  const loadRequestRef = useRef(0);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingWritesRef = useRef(0);
  const writeFailedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    const requestId = ++loadRequestRef.current;
    void loadFromCloud(requestId, 'initial');
    return () => {
      mountedRef.current = false;
      loadRequestRef.current += 1;
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, []);

  function commitData(nextData: CrmData) {
    dataRef.current = nextData;
    setData(nextData);
  }

  function showToast(msg: string, tone: ToastTone = 'info') {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast(msg);
    setToastTone(tone);
    toastTimerRef.current = setTimeout(
      () => {
        setToast(null);
        toastTimerRef.current = null;
      },
      tone === 'error' ? 6500 : 3500,
    );
  }

  /**
   * Trae los datos de Supabase. 'initial' muestra la pantalla de error si
   * falla; 'resync' (tras un guardado fallido) solo avisa con un toast.
   */
  async function loadFromCloud(requestId: number, mode: 'initial' | 'resync'): Promise<boolean> {
    try {
      const next = await repo.fetchCrmData();
      if (requestId !== loadRequestRef.current || !mountedRef.current) return false;
      if (mode === 'resync' && pendingWritesRef.current > 0) {
        // Llegaron cambios nuevos mientras se recargaba: se recarga otra vez
        // cuando terminen de guardarse para no ocultarlos de la pantalla.
        writeFailedRef.current = true;
        return false;
      }
      commitData(next);
      setLoadError(null);
      setLoadStatus('ready');
      return true;
    } catch (error) {
      if (requestId !== loadRequestRef.current || !mountedRef.current) return false;
      console.error('No se pudieron cargar los datos del CRM desde Supabase:', error);
      const message = repo.describeCloudError(error, 'No se pudieron cargar tus datos desde la nube.');
      if (mode === 'initial') {
        setLoadError(message);
        setLoadStatus('error');
      } else {
        showToast(`${message} Recarga la página para ver tus datos actualizados.`, 'error');
      }
      return false;
    }
  }

  async function retryInitialLoad(): Promise<void> {
    const requestId = ++loadRequestRef.current;
    setLoadStatus('loading');
    setLoadError(null);
    await loadFromCloud(requestId, 'initial');
  }

  async function resyncFromCloud(): Promise<void> {
    if (!mountedRef.current) return;
    const requestId = ++loadRequestRef.current;
    await loadFromCloud(requestId, 'resync');
  }

  /** Ejecuta tareas contra la nube una detrás de otra. */
  function runInQueue<T>(task: () => Promise<T>): Promise<T> {
    const result = writeQueueRef.current.then(task);
    writeQueueRef.current = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  /** Guarda en la nube un cambio que ya se aplicó en pantalla. */
  function enqueueWrite(task: () => Promise<void>, failureMessage: string): void {
    pendingWritesRef.current += 1;
    void runInQueue(async () => {
      try {
        await task();
      } catch (error) {
        console.error('No se pudo guardar el cambio en Supabase:', error);
        writeFailedRef.current = true;
        if (mountedRef.current) {
          setStorageError(true);
          showToast(
            `${repo.describeCloudError(error, failureMessage)} Se recargarán tus datos desde la nube.`,
            'error',
          );
        }
      } finally {
        pendingWritesRef.current -= 1;
      }

      if (pendingWritesRef.current === 0) {
        if (writeFailedRef.current) {
          writeFailedRef.current = false;
          await resyncFromCloud();
        } else if (mountedRef.current) {
          setStorageError(false);
        }
      }
    });
  }

  function waitForPendingWrites(): Promise<void> {
    return writeQueueRef.current;
  }

  function dismissStorageError() {
    setStorageError(false);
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
    enqueueWrite(() => repo.insertContact(contact), 'No se pudo guardar el contacto en la nube.');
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
    enqueueWrite(() => repo.updateContact(contact), 'No se pudo actualizar el contacto en la nube.');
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
    enqueueWrite(
      () => repo.insertConversation(conversation),
      'No se pudo guardar la conversación en la nube.',
    );
    return conversation;
  }

  function addMessage(conversationId: string, text: string): void {
    const trimmedText = text.trim();
    if (trimmedText === '') {
      return;
    }
    const exists = dataRef.current.conversations.some(
      (conversation) => conversation.id === conversationId,
    );
    if (!exists) {
      return;
    }
    const message: Message = {
      id: uid(),
      sender: 'agent',
      text: trimmedText,
      sentAt: new Date().toISOString(),
    };
    commitData({
      ...dataRef.current,
      conversations: dataRef.current.conversations.map((conversation) => {
        if (conversation.id !== conversationId) {
          return conversation;
        }
        return {
          ...conversation,
          messages: [...conversation.messages, message],
          lastMessageAt: message.sentAt,
        };
      }),
    });
    enqueueWrite(
      () => repo.insertMessage(conversationId, message),
      'No se pudo guardar el mensaje en la nube.',
    );

    // Salida real a Telegram: si la conversación es de ese canal y el
    // contacto guarda el chat id en sus notas (formato «chat:<id>»), se
    // entrega el mensaje al chat vía la Edge Function channels-webhook.
    // Si falla, el mensaje queda guardado en el CRM y se avisa con toast.
    const conversacion = dataRef.current.conversations.find((c) => c.id === conversationId);
    if (conversacion?.channel === 'Telegram') {
      const contacto = dataRef.current.contacts.find((c) => c.id === conversacion.contactId);
      const chatId = /chat:(-?\d+)/.exec(contacto?.notes ?? '')?.[1];
      if (chatId && supabaseConfig.ok) {
        void (async () => {
          try {
            const { data: sesionData } = await getSupabase().auth.getSession();
            const jwt = sesionData.session?.access_token;
            if (!jwt) throw new Error('Sin sesión activa');
            // Primero Vercel (/api/telegram/send, misma cola durable) y, si
            // esa ruta no responde (p. ej. en GitHub Pages), la Edge Function.
            const cuerpo = JSON.stringify({
              chatId,
              text: trimmedText,
              conversationId,
              idempotencyKey: `tg-out-${message.id}`,
            });
            const cabeceras = {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${jwt}`,
            };
            let respuesta = await fetch('/api/telegram/send', {
              method: 'POST',
              headers: cabeceras,
              body: cuerpo,
            }).catch(() => null);
            if (!respuesta || respuesta.status === 404 || respuesta.status === 405) {
              const urlEdge = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/channels-webhook?channel=telegram&action=send`;
              respuesta = await fetch(urlEdge, {
                method: 'POST',
                headers: cabeceras,
                body: cuerpo,
              });
            }
            if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
            showToast('Mensaje enviado a Telegram.');
          } catch (error) {
            console.error('No se pudo entregar el mensaje a Telegram', error);
            showToast('Guardado en el CRM, pero no se pudo entregar a Telegram.', 'error');
          }
        })();
      }
    }
  }

  function patchConversation(id: string, patch: repo.ConversationPatch, failureMessage: string) {
    const exists = dataRef.current.conversations.some((conversation) => conversation.id === id);
    if (!exists) {
      return;
    }
    commitData({
      ...dataRef.current,
      conversations: dataRef.current.conversations.map((conversation) =>
        conversation.id === id ? { ...conversation, ...patch } : conversation,
      ),
    });
    enqueueWrite(() => repo.updateConversation(id, patch), failureMessage);
  }

  function updateConversationStatus(id: string, status: ConversationStatus): void {
    patchConversation(id, { status }, 'No se pudo actualizar el estado en la nube.');
  }

  function updateConversationPriority(id: string, priority: Priority): void {
    patchConversation(id, { priority }, 'No se pudo actualizar la prioridad en la nube.');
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
    enqueueWrite(
      () => repo.insertOpportunity(opportunity),
      'No se pudo guardar la oportunidad en la nube.',
    );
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
    enqueueWrite(
      () =>
        repo.updateOpportunity(id, {
          name: opportunity.name,
          contactId: opportunity.contactId,
          estimatedValue: opportunity.estimatedValue,
          stage: opportunity.stage,
          notes: opportunity.notes,
        }),
      'No se pudo actualizar la oportunidad en la nube.',
    );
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
    enqueueWrite(
      () => repo.updateOpportunity(id, { stage }),
      'No se pudo mover la oportunidad en la nube.',
    );
    return opportunity;
  }

  function importData(source: ImportSource): Promise<ImportResult> {
    return runInQueue(async (): Promise<ImportResult> => {
      const raw = source === 'sample' ? seedData : loadBrowserData();
      if (!raw) {
        return {
          ok: false,
          error: 'No se encontraron datos válidos de Nexo CRM guardados en este navegador.',
        };
      }
      const { data: prepared, summary } = repo.withFreshIds(raw);
      if (summary.contacts === 0) {
        return { ok: false, error: 'No hay contactos para importar.' };
      }
      try {
        await repo.importCrmData(prepared);
      } catch (error) {
        console.error('No se pudieron importar los datos a Supabase:', error);
        await resyncFromCloud();
        return { ok: false, error: repo.describeImportError(error) };
      }
      const current = dataRef.current;
      commitData({
        contacts: [...current.contacts, ...prepared.contacts],
        conversations: [...current.conversations, ...prepared.conversations],
        opportunities: [...current.opportunities, ...prepared.opportunities],
      });
      return { ok: true, summary };
    });
  }

  const isEmpty =
    loadStatus === 'ready' &&
    data.contacts.length === 0 &&
    data.conversations.length === 0 &&
    data.opportunities.length === 0;

  const value: CrmContextValue = {
    data,
    contacts: data.contacts,
    conversations: data.conversations,
    opportunities: data.opportunities,
    loadStatus,
    isEmpty,
    hasBrowserData,
    importData,
    storageError,
    dismissStorageError,
    reload: resyncFromCloud,
    waitForPendingWrites,
    toast,
    toastTone,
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

  let content: ReactNode = children;
  if (loadStatus === 'loading') {
    content = (
      <StatusScreen tone="loading" title="Cargando tus datos…">
        <p>Estamos trayendo tus contactos, conversaciones y oportunidades desde la nube.</p>
      </StatusScreen>
    );
  } else if (loadStatus === 'error') {
    content = (
      <StatusScreen
        tone="error"
        title="No se pudieron cargar tus datos"
        actions={
          <>
            <button type="button" className="btn btn-primary" onClick={() => void retryInitialLoad()}>
              Reintentar
            </button>
            <SignOutButton />
          </>
        }
      >
        <p>{loadError ?? 'Ocurrió un error al conectar con la nube.'}</p>
        <p>Tus datos no se han perdido: están guardados en tu cuenta. Revisa tu conexión e inténtalo de nuevo.</p>
      </StatusScreen>
    );
  }

  return <CrmContext.Provider value={value}>{content}</CrmContext.Provider>;
}

export function useCrm(): CrmContextValue {
  const context = useContext(CrmContext);
  if (!context) {
    throw new Error('useCrm debe usarse dentro de un CrmProvider.');
  }
  return context;
}
