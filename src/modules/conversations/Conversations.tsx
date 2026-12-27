import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { CHANNELS, CONVERSATION_STATUSES, PRIORITIES } from '../../types';
import type { Channel, Conversation, ConversationStatus, Priority } from '../../types';
import { useCrm } from '../../context/CrmContext';
import { useCrmRealtime } from '../../hooks/useCrmRealtime';
import './Conversations.css';

type StatusFilter = 'Todos' | ConversationStatus;
type ChannelFilter = 'Todos' | Channel;

const STATUS_BADGE_CLASS: Record<ConversationStatus, string> = {
  Abierta: 'badge--open',
  Pendiente: 'badge--pending',
  Resuelta: 'badge--resolved',
};

const PRIORITY_BADGE_CLASS: Record<Priority, string> = {
  Baja: 'badge--low',
  Media: 'badge--medium',
  Alta: 'badge--high',
};

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return parts
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

function getLastMessageText(conversation: Conversation): string {
  return conversation.messages[conversation.messages.length - 1]?.text ?? '';
}

function formatRelativeDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  const diffMs = Date.now() - date.getTime();
  if (diffMs < 60_000) return 'Ahora';

  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 60) return `hace ${minutes} min`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `hace ${days} d`;

  return new Intl.DateTimeFormat('es-MX', {
    day: '2-digit',
    month: 'short',
  }).format(date);
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat('es-MX', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    maximumFractionDigits: 0,
  }).format(value);
}

function parseTags(text: string): string[] {
  return text
    .split(',')
    .map((tag) => tag.trim())
    .filter((tag) => tag !== '');
}

export default function Conversations() {
  const {
    contacts,
    conversations,
    opportunities,
    getContactById,
    addConversation,
    addMessage,
    updateConversationStatus,
    updateConversationPriority,
    showToast,
    reload,
  } = useCrm();

  // Tiempo real: el hook avisa (ya agrupado) cuando Supabase reporta cambios
  // en las tablas del usuario. Aquí releemos la nube con `reload()` del
  // contexto (resyncFromCloud): así un mensaje que llegue por webhook o
  // desde otro dispositivo aparece sin recargar la página.
  const handleRemoteChange = useCallback(() => {
    void reload().catch((error) => {
      console.error('No se pudo resincronizar tras un cambio en tiempo real', error);
    });
  }, [reload]);
  const { connected: realtimeConnected } = useCrmRealtime(handleRemoteChange);

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('Todos');
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>('Todos');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState<{ conversationId: string | null; text: string }>({
    conversationId: null,
    text: '',
  });
  const [showNewForm, setShowNewForm] = useState(false);
  const [newContactId, setNewContactId] = useState('');
  const [newChannel, setNewChannel] = useState<Channel>('WhatsApp');
  const [newPriority, setNewPriority] = useState<Priority>('Media');
  const [newTags, setNewTags] = useState('');
  const [newInitialText, setNewInitialText] = useState('');

  const messagesRef = useRef<HTMLDivElement>(null);

  const sortedConversations = useMemo(
    () =>
      [...conversations].sort(
        (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime(),
      ),
    [conversations],
  );

  const filteredConversations = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return sortedConversations.filter((conversation) => {
      if (statusFilter !== 'Todos' && conversation.status !== statusFilter) return false;
      if (channelFilter !== 'Todos' && conversation.channel !== channelFilter) return false;
      if (normalizedQuery === '') return true;

      const contactName = getContactById(conversation.contactId)?.fullName ?? '';
      const lastMessage = getLastMessageText(conversation);
      return (
        contactName.toLowerCase().includes(normalizedQuery) ||
        lastMessage.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [sortedConversations, query, statusFilter, channelFilter, getContactById]);

  const selectedConversation =
    filteredConversations.find((conversation) => conversation.id === selectedId) ??
    filteredConversations[0] ??
    null;

  const selectedContact = selectedConversation
    ? getContactById(selectedConversation.contactId)
    : undefined;

  const replyText =
    selectedConversation && replyDraft.conversationId === selectedConversation.id
      ? replyDraft.text
      : '';

  const otherConversations = useMemo(() => {
    if (!selectedConversation) return [];
    return sortedConversations.filter(
      (conversation) =>
        conversation.contactId === selectedConversation.contactId &&
        conversation.id !== selectedConversation.id,
    );
  }, [sortedConversations, selectedConversation]);

  const contactOpportunities = useMemo(() => {
    if (!selectedContact) return [];
    return opportunities.filter((opportunity) => opportunity.contactId === selectedContact.id);
  }, [opportunities, selectedContact]);

  const selectedConversationId = selectedConversation?.id ?? null;
  const selectedMessagesCount = selectedConversation?.messages.length ?? 0;

  useEffect(() => {
    const container = messagesRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }, [selectedConversationId, selectedMessagesCount]);

  function handleSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedConversation) return;

    const text = replyText.trim();
    if (text === '') {
      showToast('Escribe un mensaje antes de enviar.');
      return;
    }

    addMessage(selectedConversation.id, text);
    setReplyDraft({ conversationId: selectedConversation.id, text: '' });
    showToast('Mensaje agregado a la conversación.');
  }

  function handleStatusChange(status: ConversationStatus) {
    if (!selectedConversation) return;
    updateConversationStatus(selectedConversation.id, status);
    showToast(`Estado actualizado a ${status}.`);
  }

  function handlePriorityChange(priority: Priority) {
    if (!selectedConversation) return;
    updateConversationPriority(selectedConversation.id, priority);
    showToast(`Prioridad actualizada a ${priority}.`);
  }

  function openNewConversation() {
    setNewContactId(contacts[0]?.id ?? '');
    setNewChannel('WhatsApp');
    setNewPriority('Media');
    setNewTags('');
    setNewInitialText('');
    setShowNewForm(true);
  }

  function handleCreateConversation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (newContactId === '') {
      showToast('Selecciona un contacto para crear la conversación.');
      return;
    }

    const created = addConversation({
      contactId: newContactId,
      channel: newChannel,
      priority: newPriority,
      tags: parseTags(newTags),
      initialText: newInitialText.trim(),
    });

    setQuery('');
    setStatusFilter('Todos');
    setChannelFilter('Todos');
    setSelectedId(created.id);
    setShowNewForm(false);
    showToast('Conversación creada correctamente.');
  }

  function selectOtherConversation(conversationId: string) {
    setQuery('');
    setStatusFilter('Todos');
    setChannelFilter('Todos');
    setSelectedId(conversationId);
  }

  const selectedContactName = selectedContact?.fullName ?? 'Contacto sin nombre';

  return (
    <>
      <div className="inbox">
        <section className="card inbox-panel inbox-list-panel" aria-label="Lista de conversaciones">
          <div className="inbox-list-header">
            <div>
              <h2 className="inbox-panel-title">Conversaciones</h2>
              <p className="inbox-muted inbox-count">
                {filteredConversations.length} de {conversations.length}
              </p>
              <p className="inbox-muted inbox-count" role="status">
                Tiempo real: {realtimeConnected ? 'conectado' : 'sin conexión'}
              </p>
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={openNewConversation}>
              Nueva conversación
            </button>
          </div>

          <div className="inbox-filters">
            <div className="field inbox-field">
              <label htmlFor="inbox-search">Buscar</label>
              <input
                id="inbox-search"
                className="input inbox-input"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Buscar por contacto o mensaje..."
              />
            </div>
            <div className="inbox-filter-row">
              <div className="field inbox-field">
                <label htmlFor="inbox-status-filter">Estado</label>
                <select
                  id="inbox-status-filter"
                  className="select inbox-select"
                  aria-label="Filtrar por estado"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
                >
                  <option value="Todos">Todos</option>
                  {CONVERSATION_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field inbox-field">
                <label htmlFor="inbox-channel-filter">Canal</label>
                <select
                  id="inbox-channel-filter"
                  className="select inbox-select"
                  aria-label="Filtrar por canal"
                  value={channelFilter}
                  onChange={(event) => setChannelFilter(event.target.value as ChannelFilter)}
                >
                  <option value="Todos">Todos</option>
                  {CHANNELS.map((channel) => (
                    <option key={channel} value={channel}>
                      {channel}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {filteredConversations.length > 0 ? (
            <ul className="inbox-list">
              {filteredConversations.map((conversation) => {
                const contact = getContactById(conversation.contactId);
                const contactName = contact?.fullName ?? 'Contacto sin nombre';
                const lastMessage = getLastMessageText(conversation);
                const isSelected = selectedConversation?.id === conversation.id;

                return (
                  <li key={conversation.id}>
                    <button
                      type="button"
                      className={`inbox-item${isSelected ? ' inbox-item--selected' : ''}`}
                      aria-current={isSelected ? 'true' : undefined}
                      aria-label={`Abrir conversación con ${contactName} por ${conversation.channel}`}
                      onClick={() => setSelectedId(conversation.id)}
                    >
                      <span className="avatar inbox-avatar" aria-hidden="true">
                        {getInitials(contactName)}
                      </span>
                      <span className="inbox-item-main">
                        <span className="inbox-item-top">
                          <span className="inbox-item-name">{contactName}</span>
                          <time className="inbox-item-date" dateTime={conversation.lastMessageAt}>
                            {formatRelativeDate(conversation.lastMessageAt)}
                          </time>
                        </span>
                        <span className="inbox-item-preview">
                          {lastMessage !== '' ? lastMessage : 'Sin mensajes aún'}
                        </span>
                        <span className="inbox-item-badges">
                          <span className="badge">{conversation.channel}</span>
                          <span className={`badge ${STATUS_BADGE_CLASS[conversation.status]}`}>
                            {conversation.status}
                          </span>
                          <span className={`badge ${PRIORITY_BADGE_CLASS[conversation.priority]}`}>
                            Prioridad {conversation.priority}
                          </span>
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="empty-state inbox-empty">
              <strong>
                {conversations.length === 0
                  ? 'Aún no hay conversaciones'
                  : 'Sin coincidencias'}
              </strong>
              <p>
                {conversations.length === 0
                  ? 'Crea la primera conversación con el botón “Nueva conversación”.'
                  : 'Ninguna conversación coincide con la búsqueda o los filtros aplicados.'}
              </p>
            </div>
          )}
        </section>

        <section
          className="card inbox-panel inbox-thread-panel"
          aria-label="Historial de la conversación seleccionada"
        >
          {selectedConversation ? (
            <>
              <header className="inbox-thread-header">
                <div className="inbox-thread-heading">
                  <span className="avatar inbox-avatar" aria-hidden="true">
                    {getInitials(selectedContactName)}
                  </span>
                  <div>
                    <h2 className="inbox-panel-title">{selectedContactName}</h2>
                    <p className="inbox-muted inbox-thread-subtitle">
                      {selectedConversation.channel}
                      {selectedContact?.company ? ` · ${selectedContact.company}` : ''}
                    </p>
                  </div>
                </div>

                <div className="inbox-thread-controls">
                  <div className="inbox-status-buttons" role="group" aria-label="Cambiar estado">
                    {CONVERSATION_STATUSES.map((status) => (
                      <button
                        key={status}
                        type="button"
                        className={`inbox-status-btn${
                          selectedConversation.status === status ? ' inbox-status-btn--active' : ''
                        }`}
                        aria-pressed={selectedConversation.status === status}
                        onClick={() => handleStatusChange(status)}
                      >
                        {status}
                      </button>
                    ))}
                  </div>
                  <div className="field inbox-field inbox-priority-field">
                    <label htmlFor="inbox-priority">Prioridad</label>
                    <select
                      id="inbox-priority"
                      className="select inbox-select"
                      aria-label="Cambiar prioridad de la conversación"
                      value={selectedConversation.priority}
                      onChange={(event) =>
                        handlePriorityChange(event.target.value as Priority)
                      }
                    >
                      {PRIORITIES.map((priority) => (
                        <option key={priority} value={priority}>
                          {priority}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </header>

              <p className="inbox-simulation-note" role="note">
                Respuesta simulada: no se enviará a ninguna plataforma externa.
              </p>

              <div
                ref={messagesRef}
                className="inbox-messages"
                aria-label="Mensajes de la conversación"
                aria-live="polite"
              >
                {selectedConversation.messages.length > 0 ? (
                  selectedConversation.messages.map((message) => (
                    <div
                      key={message.id}
                      className={`inbox-message-row inbox-message-row--${message.sender}`}
                    >
                      <div className={`inbox-bubble inbox-bubble--${message.sender}`}>
                        <p className="inbox-bubble-text">{message.text}</p>
                        <p className="inbox-bubble-meta">
                          <span>{message.sender === 'agent' ? 'Agente' : 'Contacto'}</span>
                          <time dateTime={message.sentAt}>{formatDateTime(message.sentAt)}</time>
                        </p>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="inbox-empty-messages">Aún no hay mensajes en esta conversación.</p>
                )}
              </div>

              <form className="inbox-reply-form" onSubmit={handleSend}>
                <div className="field inbox-field">
                  <label htmlFor="inbox-reply">Tu respuesta</label>
                  <textarea
                    id="inbox-reply"
                    className="textarea inbox-textarea"
                    rows={3}
                    value={replyText}
                    onChange={(event) =>
                      setReplyDraft({
                        conversationId: selectedConversation.id,
                        text: event.target.value,
                      })
                    }
                    placeholder="Escribe tu respuesta..."
                  />
                </div>
                <button type="submit" className="btn btn-primary inbox-send-btn">
                  Enviar
                </button>
              </form>
            </>
          ) : (
            <div className="empty-state inbox-empty inbox-empty--panel">
              <strong>Sin conversación seleccionada</strong>
              <p>Selecciona una conversación de la lista o crea una nueva.</p>
            </div>
          )}
        </section>

        <aside className="card inbox-panel inbox-contact-panel" aria-label="Información del contacto">
          <h2 className="inbox-panel-title">Contacto</h2>

          {selectedConversation && selectedContact ? (
            <>
              <div className="inbox-contact-heading">
                <span className="avatar inbox-avatar inbox-avatar--large" aria-hidden="true">
                  {getInitials(selectedContact.fullName)}
                </span>
                <div>
                  <p className="inbox-contact-name">{selectedContact.fullName}</p>
                  <p className="inbox-muted">
                    {selectedContact.company !== '' ? selectedContact.company : 'Sin empresa registrada'}
                  </p>
                </div>
              </div>

              <dl className="inbox-contact-data">
                <div className="inbox-detail-row">
                  <dt>Empresa</dt>
                  <dd>{selectedContact.company !== '' ? selectedContact.company : 'Sin dato'}</dd>
                </div>
                <div className="inbox-detail-row">
                  <dt>Correo</dt>
                  <dd>
                    {selectedContact.email !== '' ? (
                      <a href={`mailto:${selectedContact.email}`}>{selectedContact.email}</a>
                    ) : (
                      'Sin dato'
                    )}
                  </dd>
                </div>
                <div className="inbox-detail-row">
                  <dt>Teléfono</dt>
                  <dd>
                    {selectedContact.phone !== '' ? (
                      <a href={`tel:${selectedContact.phone.replace(/\s+/g, '')}`}>
                        {selectedContact.phone}
                      </a>
                    ) : (
                      'Sin dato'
                    )}
                  </dd>
                </div>
                <div className="inbox-detail-row">
                  <dt>Canal de origen</dt>
                  <dd>{selectedContact.source}</dd>
                </div>
              </dl>

              <div className="inbox-contact-section">
                <h3>Etiquetas del contacto</h3>
                {selectedContact.tags.length > 0 ? (
                  <ul className="inbox-tags">
                    {selectedContact.tags.map((tag) => (
                      <li key={tag} className="badge">
                        {tag}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="inbox-muted">Sin etiquetas.</p>
                )}
              </div>

              {selectedConversation.tags.length > 0 && (
                <div className="inbox-contact-section">
                  <h3>Etiquetas de la conversación</h3>
                  <ul className="inbox-tags">
                    {selectedConversation.tags.map((tag) => (
                      <li key={tag} className="tag">
                        {tag}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="inbox-contact-section">
                <h3>Otras conversaciones</h3>
                {otherConversations.length > 0 ? (
                  <ul className="inbox-other-list">
                    {otherConversations.map((conversation) => (
                      <li key={conversation.id}>
                        <button
                          type="button"
                          className="inbox-other-item"
                          aria-label={`Abrir otra conversación con ${selectedContactName} por ${conversation.channel}`}
                          onClick={() => selectOtherConversation(conversation.id)}
                        >
                          <span className="inbox-other-top">
                            <span className="badge">{conversation.channel}</span>
                            <span
                              className={`badge ${STATUS_BADGE_CLASS[conversation.status]}`}
                            >
                              {conversation.status}
                            </span>
                            <time
                              className="inbox-item-date"
                              dateTime={conversation.lastMessageAt}
                            >
                              {formatRelativeDate(conversation.lastMessageAt)}
                            </time>
                          </span>
                          <span className="inbox-item-preview inbox-other-preview">
                            {getLastMessageText(conversation) !== ''
                              ? getLastMessageText(conversation)
                              : 'Sin mensajes aún'}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="inbox-muted">No tiene otras conversaciones.</p>
                )}
              </div>

              <div className="inbox-contact-section">
                <h3>Oportunidades</h3>
                {contactOpportunities.length > 0 ? (
                  <ul className="inbox-opportunity-list">
                    {contactOpportunities.map((opportunity) => (
                      <li key={opportunity.id} className="inbox-opportunity-item">
                        <span className="inbox-opportunity-name">{opportunity.name}</span>
                        <span className="inbox-opportunity-meta">
                          <span className="badge">{opportunity.stage}</span>
                          <span className="inbox-opportunity-value">
                            {formatMoney(opportunity.estimatedValue)}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="inbox-muted">No tiene oportunidades registradas.</p>
                )}
              </div>
            </>
          ) : selectedConversation ? (
            <p className="inbox-muted">
              No se encontró la información de este contacto.
            </p>
          ) : (
            <p className="inbox-muted">Selecciona una conversación para ver el contacto.</p>
          )}
        </aside>
      </div>

      {showNewForm && (
        <div
          className="inbox-modal-overlay"
          onClick={(event) => {
            if (event.target === event.currentTarget) setShowNewForm(false);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setShowNewForm(false);
          }}
        >
          <div
            className="card inbox-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="inbox-new-title"
          >
            <h2 id="inbox-new-title" className="inbox-modal-title">
              Nueva conversación
            </h2>

            {contacts.length === 0 ? (
              <>
                <div className="empty-state inbox-empty">
                  <strong>Primero crea un contacto</strong>
                  <p>
                    Para iniciar una conversación necesitas un contacto registrado. Créalo
                    primero desde el módulo de Contactos y vuelve aquí.
                  </p>
                </div>
                <div className="inbox-modal-actions">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => setShowNewForm(false)}
                  >
                    Cerrar
                  </button>
                </div>
              </>
            ) : (
              <form className="inbox-new-form" onSubmit={handleCreateConversation}>
                <div className="field inbox-field">
                  <label htmlFor="inbox-new-contact">Contacto *</label>
                  <select
                    id="inbox-new-contact"
                    className="select inbox-select"
                    required
                    value={newContactId}
                    onChange={(event) => setNewContactId(event.target.value)}
                  >
                    <option value="" disabled>
                      Selecciona un contacto
                    </option>
                    {contacts.map((contact) => (
                      <option key={contact.id} value={contact.id}>
                        {contact.fullName}
                        {contact.company !== '' ? ` · ${contact.company}` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="inbox-form-row">
                  <div className="field inbox-field">
                    <label htmlFor="inbox-new-channel">Canal</label>
                    <select
                      id="inbox-new-channel"
                      className="select inbox-select"
                      value={newChannel}
                      onChange={(event) => setNewChannel(event.target.value as Channel)}
                    >
                      {CHANNELS.map((channel) => (
                        <option key={channel} value={channel}>
                          {channel}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field inbox-field">
                    <label htmlFor="inbox-new-priority">Prioridad</label>
                    <select
                      id="inbox-new-priority"
                      className="select inbox-select"
                      value={newPriority}
                      onChange={(event) => setNewPriority(event.target.value as Priority)}
                    >
                      {PRIORITIES.map((priority) => (
                        <option key={priority} value={priority}>
                          {priority}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="field inbox-field">
                  <label htmlFor="inbox-new-tags">Etiquetas</label>
                  <input
                    id="inbox-new-tags"
                    className="input inbox-input"
                    type="text"
                    value={newTags}
                    onChange={(event) => setNewTags(event.target.value)}
                    placeholder="Separadas por comas, por ejemplo: soporte, cotización"
                  />
                </div>

                <div className="field inbox-field">
                  <label htmlFor="inbox-new-initial-text">Mensaje inicial</label>
                  <textarea
                    id="inbox-new-initial-text"
                    className="textarea inbox-textarea"
                    rows={3}
                    value={newInitialText}
                    onChange={(event) => setNewInitialText(event.target.value)}
                    placeholder="Escribe el primer mensaje (opcional)..."
                  />
                  <span className="inbox-field-hint">Puedes dejarlo vacío.</span>
                </div>

                <div className="inbox-modal-actions">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => setShowNewForm(false)}
                  >
                    Cancelar
                  </button>
                  <button type="submit" className="btn btn-primary">
                    Crear conversación
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
