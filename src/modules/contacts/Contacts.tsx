import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { CONTACT_SOURCES } from '../../types';
import type { Contact, ContactSource } from '../../types';
import { useCrm } from '../../context/CrmContext';
import './Contacts.css';

type ContactInput = Omit<Contact, 'id' | 'createdAt'>;

interface ContactFormState {
  fullName: string;
  email: string;
  phone: string;
  company: string;
  source: ContactSource;
  tagsText: string;
  notes: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function sourceLabel(source: unknown): string {
  const raw = String(source ?? '').trim();
  const value = normalizeText(raw);
  if (value.includes('whatsapp')) return 'WhatsApp';
  if (value.includes('correo') || value.includes('email') || value.includes('mail')) {
    return 'Correo electrónico';
  }
  if (value.includes('llamada') || value.includes('telefono') || value.includes('phone')) {
    return 'Llamada';
  }
  if (value.includes('instagram')) return 'Instagram';
  if (value.includes('facebook')) return 'Facebook';
  if (value.includes('linkedin')) return 'LinkedIn';
  if (value.includes('tiktok')) return 'TikTok';
  if (value.includes('chat')) return 'Chat';
  if (value.includes('sitio') || value === 'web' || value.includes('website')) return 'Sitio web';
  if (value.includes('referid') || value.includes('referral') || value.includes('recomend')) {
    return 'Referido';
  }
  if (value.includes('redes') || value.includes('social')) return 'Redes sociales';
  if (value.includes('evento')) return 'Evento';
  if (value.includes('publicidad') || value.includes('anuncio') || value.includes('ads')) {
    return 'Publicidad';
  }
  if (value.includes('directo') || value.includes('direct')) return 'Contacto directo';
  if (value.includes('otro') || value.includes('other')) return 'Otro';
  return raw || 'Sin canal';
}

type StatusKind = 'open' | 'pending' | 'resolved' | 'unknown';

function statusKind(status: unknown): StatusKind {
  const value = normalizeText(status);
  if (value.includes('abiert') || value.includes('open')) return 'open';
  if (value.includes('pend') || value.includes('espera')) return 'pending';
  if (
    value.includes('resuelt') ||
    value.includes('resolv') ||
    value.includes('cerrad') ||
    value.includes('closed') ||
    value.includes('completad') ||
    value.includes('finalizad')
  ) {
    return 'resolved';
  }
  return 'unknown';
}

type PriorityKind = 'high' | 'medium' | 'low' | 'unknown';

function priorityKind(priority: unknown): PriorityKind {
  const value = normalizeText(priority);
  if (value.includes('alta') || value.includes('high') || value.includes('urgent')) return 'high';
  if (value.includes('media') || value.includes('medium') || value.includes('normal')) {
    return 'medium';
  }
  if (value.includes('baja') || value.includes('low')) return 'low';
  return 'unknown';
}

function statusLabel(status: unknown): string {
  switch (statusKind(status)) {
    case 'open':
      return 'Abierta';
    case 'pending':
      return 'Pendiente';
    case 'resolved':
      return 'Resuelta';
    default:
      return String(status ?? 'Sin estado');
  }
}

function priorityLabel(priority: unknown): string {
  switch (priorityKind(priority)) {
    case 'high':
      return 'Alta';
    case 'medium':
      return 'Media';
    case 'low':
      return 'Baja';
    default:
      return String(priority ?? 'Sin prioridad');
  }
}

function statusBadgeClass(status: unknown): string {
  const kind = statusKind(status);
  return kind === 'unknown' ? '' : `badge--${kind}`;
}

function priorityBadgeClass(priority: unknown): string {
  const kind = priorityKind(priority);
  return kind === 'unknown' ? '' : `badge--${kind}`;
}

function stageLabel(stage: unknown): string {
  const raw = String(stage ?? '').trim();
  const value = normalizeText(raw);
  if (value === 'nuevo prospecto') return 'Nuevo prospecto';
  if (value === 'contactado') return 'Contactado';
  if (value === 'en negociacion') return 'En negociación';
  if (value.includes('perdido') || value.includes('lost')) return 'Perdido';
  if (value.includes('ganado') || value.includes('won')) return 'Ganado';
  if (value.includes('negoci')) return 'Negociación';
  if (value.includes('propuesta') || value.includes('proposal') || value.includes('cotizaci')) {
    return 'Propuesta';
  }
  if (value.includes('calificad') || value.includes('qualified')) return 'Calificado';
  if (value.includes('descubrimiento') || value.includes('discovery')) return 'Descubrimiento';
  if (value.includes('reunion') || value.includes('meeting')) return 'Reunión';
  if (value.includes('seguimiento') || value.includes('follow')) return 'Seguimiento';
  if (
    value.includes('nuevo') ||
    value.includes('new') ||
    value.includes('prospecto') ||
    value.includes('lead') ||
    value.includes('inicio')
  ) {
    return 'Nuevo';
  }
  return raw || 'Sin etapa';
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    maximumFractionDigits: 0,
  }).format(value);
}

function toTime(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  const time = new Date(value as string).getTime();
  return Number.isNaN(time) ? 0 : time;
}

function formatDate(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'Sin fecha';

  let date: Date;
  if (typeof value === 'string') {
    const dateOnly = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    date = dateOnly
      ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
      : new Date(value);
  } else if (value instanceof Date) {
    date = value;
  } else {
    date = new Date(value as number);
  }

  if (Number.isNaN(date.getTime())) return 'Sin fecha';
  return new Intl.DateTimeFormat('es-MX', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
}

function parseTags(text: string): string[] {
  const tags = text
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
  return Array.from(new Map(tags.map((tag) => [tag.toLocaleLowerCase('es-MX'), tag])).values());
}

function emptyForm(): ContactFormState {
  return {
    fullName: '',
    email: '',
    phone: '',
    company: '',
    source: CONTACT_SOURCES[0] as ContactSource,
    tagsText: '',
    notes: '',
  };
}

export default function Contacts({
  onNavigate,
}: {
  onNavigate?: (view: 'contactos' | 'conversaciones' | 'pipeline') => void;
}) {
  const { contacts, conversations, opportunities, addContact, updateContact, showToast } = useCrm();

  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<string>('todos');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ContactFormState>(() => emptyForm());
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ fullName?: string; email?: string }>({});

  const filteredContacts = useMemo(() => {
    const normalizedQuery = normalizeText(query);
    return contacts.filter((contact) => {
      if (sourceFilter !== 'todos' && contact.source !== sourceFilter) return false;
      if (!normalizedQuery) return true;
      return (
        normalizeText(contact.fullName).includes(normalizedQuery) ||
        normalizeText(contact.email).includes(normalizedQuery) ||
        normalizeText(contact.company).includes(normalizedQuery)
      );
    });
  }, [contacts, query, sourceFilter]);

  const selectedContact = contacts.find((contact) => contact.id === selectedId) ?? null;

  const contactConversations = useMemo(() => {
    if (!selectedContact) return [];
    return conversations
      .filter((conversation) => conversation.contactId === selectedContact.id)
      .sort((a, b) => toTime(b.lastMessageAt) - toTime(a.lastMessageAt));
  }, [conversations, selectedContact]);

  const contactOpportunities = useMemo(() => {
    if (!selectedContact) return [];
    return opportunities.filter((opportunity) => opportunity.contactId === selectedContact.id);
  }, [opportunities, selectedContact]);

  useEffect(() => {
    if (!formOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFormOpen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [formOpen]);

  function updateField(field: keyof ContactFormState, value: string) {
    setForm((previous) => ({ ...previous, [field]: value }));
  }

  function openNewContact() {
    setEditingId(null);
    setForm(emptyForm());
    setFormError(null);
    setFieldErrors({});
    setFormOpen(true);
  }

  function openEditContact(contact: Contact) {
    setEditingId(contact.id);
    setForm({
      fullName: contact.fullName ?? '',
      email: contact.email ?? '',
      phone: contact.phone ?? '',
      company: contact.company ?? '',
      source: contact.source,
      tagsText: (contact.tags ?? []).join(', '),
      notes: contact.notes ?? '',
    });
    setFormError(null);
    setFieldErrors({});
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
  }

  function clearFilters() {
    setQuery('');
    setSourceFilter('todos');
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const fullName = form.fullName.trim();
    const email = form.email.trim();
    const errors: { fullName?: string; email?: string } = {};

    if (!fullName) errors.fullName = 'El nombre completo es obligatorio.';
    if (!email) {
      errors.email = 'El correo es obligatorio.';
    } else if (!EMAIL_REGEX.test(email)) {
      errors.email = 'Escribe un correo válido, por ejemplo nombre@empresa.com.';
    }

    setFieldErrors(errors);
    if (errors.fullName || errors.email) {
      setFormError('Revisa los campos marcados e inténtalo de nuevo.');
      return;
    }

    const input: ContactInput = {
      fullName,
      email,
      phone: form.phone.trim(),
      company: form.company.trim(),
      source: form.source,
      tags: parseTags(form.tagsText),
      notes: form.notes.trim(),
    };

    const result = editingId ? updateContact(editingId, input) : addContact(input);

    if (result && result.ok === false) {
      setFormError(
        result.error || 'No se pudo guardar el contacto. Revisa que el correo no esté duplicado.',
      );
      return;
    }

    showToast(editingId ? 'Contacto actualizado correctamente.' : 'Contacto creado correctamente.');
    setFormOpen(false);
    setFormError(null);
    setFieldErrors({});
    const savedId =
      editingId ??
      (result.ok && 'contact' in result && result.contact ? result.contact.id : null);
    if (savedId) setSelectedId(savedId);
  }

  return (
    <div className="contacts-root">
      <header className="contacts-header">
        <div>
          <p className="contacts-eyebrow">Nexo CRM</p>
          <h1 className="contacts-title">Contactos</h1>
          <p className="contacts-subtitle">
            Busca, crea y consulta el detalle de cada contacto.
            {contacts.length > 0
              ? ` ${contacts.length} ${contacts.length === 1 ? 'contacto registrado' : 'contactos registrados'}.`
              : ''}
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openNewContact}>
          + Nuevo contacto
        </button>
      </header>

      <div
        className={`contacts-layout${selectedContact ? ' contacts-layout--with-detail' : ''}`}
      >
        <section className="card contacts-panel" aria-labelledby="contacts-list-title">
          <h2 id="contacts-list-title" className="contacts-sr-only">
            Lista de contactos
          </h2>

          <div className="toolbar contacts-toolbar">
            <div className="field contacts-search">
              <label htmlFor="contacts-search">Buscar</label>
              <input
                id="contacts-search"
                className="input"
                type="search"
                placeholder="Nombre, correo o empresa…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="contacts-source-filter">Canal de origen</label>
              <select
                id="contacts-source-filter"
                className="select"
                value={sourceFilter}
                onChange={(event) => setSourceFilter(event.target.value)}
              >
                <option value="todos">Todos</option>
                {CONTACT_SOURCES.map((source) => (
                  <option key={String(source)} value={source}>
                    {sourceLabel(source)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <p className="contacts-result-count" aria-live="polite">
            {filteredContacts.length} de {contacts.length}{' '}
            {contacts.length === 1 ? 'contacto' : 'contactos'}
          </p>

          {contacts.length === 0 ? (
            <div className="empty-state">
              <p>
                <strong>Aún no hay contactos registrados.</strong>
              </p>
              <p>Crea el primero para empezar a organizar tu cartera.</p>
              <button type="button" className="btn btn-primary" onClick={openNewContact}>
                + Nuevo contacto
              </button>
            </div>
          ) : filteredContacts.length === 0 ? (
            <div className="empty-state">
              <p>
                <strong>Sin resultados para esta búsqueda.</strong>
              </p>
              <p>Prueba con otro término o limpia los filtros.</p>
              <button type="button" className="btn btn-secondary" onClick={clearFilters}>
                Limpiar búsqueda
              </button>
            </div>
          ) : (
            <div className="contacts-table-wrap">
              <table className="contacts-table">
                <thead>
                  <tr>
                    <th scope="col">Contacto</th>
                    <th scope="col">Empresa</th>
                    <th scope="col">Correo</th>
                    <th scope="col">Teléfono</th>
                    <th scope="col">Canal</th>
                    <th scope="col">Etiquetas</th>
                    <th scope="col">Registro</th>
                    <th scope="col">
                      <span className="contacts-sr-only">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredContacts.map((contact) => {
                    const contactName = contact.fullName?.trim() || 'Sin nombre';
                    const isSelected = selectedContact?.id === contact.id;
                    return (
                      <tr
                        key={contact.id}
                        className={
                          isSelected ? 'contacts-row contacts-row--selected' : 'contacts-row'
                        }
                        onClick={() => setSelectedId(contact.id)}
                        aria-current={isSelected ? 'true' : undefined}
                      >
                        <td>
                          <div className="contacts-contact-cell">
                            <span className="avatar contacts-avatar" aria-hidden="true">
                              {initials(contactName)}
                            </span>
                            <span className="contacts-contact-name">{contactName}</span>
                          </div>
                        </td>
                        <td>{contact.company?.trim() || '—'}</td>
                        <td>{contact.email}</td>
                        <td>{contact.phone?.trim() || '—'}</td>
                        <td>
                          <span className="contacts-channel">{sourceLabel(contact.source)}</span>
                        </td>
                        <td>
                          {contact.tags && contact.tags.length > 0 ? (
                            <span className="contacts-tags">
                              {contact.tags.map((tag) => (
                                <span key={tag} className="contacts-tag">
                                  {tag}
                                </span>
                              ))}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td>{formatDate(contact.createdAt)}</td>
                        <td>
                          <div className="contacts-actions">
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={(event) => {
                                event.stopPropagation();
                                setSelectedId(contact.id);
                              }}
                            >
                              Ver
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost"
                              onClick={(event) => {
                                event.stopPropagation();
                                openEditContact(contact);
                              }}
                            >
                              Editar
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {selectedContact && (
          <aside className="card contacts-detail" aria-labelledby="contacts-detail-title">
            <div className="contacts-detail-head">
              <span
                className="avatar contacts-avatar contacts-avatar--lg"
                aria-hidden="true"
              >
                {initials(selectedContact.fullName?.trim() || 'Sin nombre')}
              </span>
              <div className="contacts-detail-heading">
                <h2 id="contacts-detail-title" className="contacts-detail-title">
                  {selectedContact.fullName?.trim() || 'Sin nombre'}
                </h2>
                {selectedContact.company?.trim() && (
                  <p className="contacts-detail-company">{selectedContact.company}</p>
                )}
              </div>
              <button
                type="button"
                className="btn btn-ghost contacts-close"
                onClick={() => setSelectedId(null)}
                aria-label="Cerrar detalle del contacto"
              >
                ×
              </button>
            </div>

            <div className="contacts-detail-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => openEditContact(selectedContact)}
              >
                Editar contacto
              </button>
              {onNavigate && (
                <>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => onNavigate('conversaciones')}
                  >
                    Ver conversaciones
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => onNavigate('pipeline')}
                  >
                    Ver pipeline
                  </button>
                </>
              )}
            </div>

            <dl className="contacts-dl">
              <div>
                <dt>Correo</dt>
                <dd>
                  <a href={`mailto:${selectedContact.email}`}>{selectedContact.email}</a>
                </dd>
              </div>
              <div>
                <dt>Teléfono</dt>
                <dd>
                  {selectedContact.phone?.trim() ? (
                    <a
                      href={`tel:${selectedContact.phone.replace(/[\s()-]/g, '')}`}
                    >
                      {selectedContact.phone}
                    </a>
                  ) : (
                    '—'
                  )}
                </dd>
              </div>
              <div>
                <dt>Canal de origen</dt>
                <dd>{sourceLabel(selectedContact.source)}</dd>
              </div>
              <div>
                <dt>Fecha de registro</dt>
                <dd>{formatDate(selectedContact.createdAt)}</dd>
              </div>
            </dl>

            <div>
              <h3 className="contacts-detail-subtitle">Etiquetas</h3>
              {selectedContact.tags && selectedContact.tags.length > 0 ? (
                <div className="contacts-tags">
                  {selectedContact.tags.map((tag) => (
                    <span key={tag} className="contacts-tag">
                      {tag}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="contacts-muted">Sin etiquetas.</p>
              )}
            </div>

            <div>
              <h3 className="contacts-detail-subtitle">Notas</h3>
              <p className="contacts-detail-text">
                {selectedContact.notes?.trim() || 'Sin notas registradas.'}
              </p>
            </div>

            <section aria-labelledby="contacts-detail-conversations-title">
              <h3
                id="contacts-detail-conversations-title"
                className="contacts-detail-subtitle"
              >
                Conversaciones asociadas ({contactConversations.length})
              </h3>
              {contactConversations.length === 0 ? (
                <p className="contacts-muted">
                  Este contacto no tiene conversaciones registradas.
                </p>
              ) : (
                <ul className="contacts-related-list">
                  {contactConversations.map((conversation) => {
                    const lastMessage =
                      conversation.messages.length > 0
                        ? conversation.messages[conversation.messages.length - 1].text
                        : 'Sin mensajes todavía';
                    return (
                      <li key={conversation.id} className="contacts-related-item">
                        <div className="contacts-related-head">
                          <strong>{sourceLabel(conversation.channel)}</strong>
                          <span className="contacts-related-badges">
                            <span
                              className={`badge ${statusBadgeClass(conversation.status)}`.trim()}
                            >
                              {statusLabel(conversation.status)}
                            </span>
                            <span
                              className={`badge ${priorityBadgeClass(conversation.priority)}`.trim()}
                            >
                              {priorityLabel(conversation.priority)}
                            </span>
                          </span>
                        </div>
                        <p className="contacts-related-meta">
                          Último mensaje: {formatDate(conversation.lastMessageAt)}
                        </p>
                        <p className="contacts-related-message">{lastMessage}</p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section aria-labelledby="contacts-detail-opportunities-title">
              <h3
                id="contacts-detail-opportunities-title"
                className="contacts-detail-subtitle"
              >
                Oportunidades asociadas ({contactOpportunities.length})
              </h3>
              {contactOpportunities.length === 0 ? (
                <p className="contacts-muted">
                  Este contacto no tiene oportunidades registradas.
                </p>
              ) : (
                <ul className="contacts-related-list">
                  {contactOpportunities.map((opportunity) => (
                    <li key={opportunity.id} className="contacts-related-item">
                      <div className="contacts-related-head">
                        <strong>{opportunity.name}</strong>
                        <span className="badge">{stageLabel(opportunity.stage)}</span>
                      </div>
                      <span className="contacts-related-value">
                        {formatMoney(Number(opportunity.estimatedValue) || 0)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </aside>
        )}
      </div>

      {formOpen && (
        <div
          className="contacts-modal-overlay"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeForm();
          }}
        >
          <div
            className="contacts-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="contacts-form-title"
          >
            <div className="contacts-modal-header">
              <div>
                <h2 id="contacts-form-title" className="contacts-modal-title">
                  {editingId ? 'Editar contacto' : 'Nuevo contacto'}
                </h2>
                <p className="contacts-muted">Los campos marcados con * son obligatorios.</p>
              </div>
              <button
                type="button"
                className="btn btn-ghost contacts-close"
                onClick={closeForm}
                aria-label="Cerrar formulario"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit} noValidate>
              {formError && (
                <p className="contacts-form-error" role="alert">
                  {formError}
                </p>
              )}

              <div className="contacts-form-grid">
                <div className="field contacts-field--full">
                  <label htmlFor="contact-fullname">Nombre completo *</label>
                  <input
                    id="contact-fullname"
                    className="input"
                    type="text"
                    autoFocus
                    autoComplete="name"
                    placeholder="Nombre y apellido"
                    value={form.fullName}
                    onChange={(event) => updateField('fullName', event.target.value)}
                    aria-invalid={fieldErrors.fullName ? true : undefined}
                    aria-describedby={
                      fieldErrors.fullName ? 'contact-fullname-error' : undefined
                    }
                  />
                  {fieldErrors.fullName && (
                    <span className="contacts-field-error" id="contact-fullname-error">
                      {fieldErrors.fullName}
                    </span>
                  )}
                </div>

                <div className="field">
                  <label htmlFor="contact-email">Correo *</label>
                  <input
                    id="contact-email"
                    className="input"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    placeholder="nombre@empresa.com"
                    value={form.email}
                    onChange={(event) => updateField('email', event.target.value)}
                    aria-invalid={fieldErrors.email ? true : undefined}
                    aria-describedby={fieldErrors.email ? 'contact-email-error' : undefined}
                  />
                  {fieldErrors.email && (
                    <span className="contacts-field-error" id="contact-email-error">
                      {fieldErrors.email}
                    </span>
                  )}
                </div>

                <div className="field">
                  <label htmlFor="contact-phone">Teléfono</label>
                  <input
                    id="contact-phone"
                    className="input"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="55 0000 0000"
                    value={form.phone}
                    onChange={(event) => updateField('phone', event.target.value)}
                  />
                </div>

                <div className="field">
                  <label htmlFor="contact-company">Empresa</label>
                  <input
                    id="contact-company"
                    className="input"
                    type="text"
                    autoComplete="organization"
                    placeholder="Nombre de la empresa"
                    value={form.company}
                    onChange={(event) => updateField('company', event.target.value)}
                  />
                </div>

                <div className="field">
                  <label htmlFor="contact-source">Canal de origen</label>
                  <select
                    id="contact-source"
                    className="select"
                    value={form.source}
                    onChange={(event) =>
                      updateField('source', event.target.value as ContactSource)
                    }
                  >
                    {CONTACT_SOURCES.map((source) => (
                      <option key={String(source)} value={source}>
                        {sourceLabel(source)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field contacts-field--full">
                  <label htmlFor="contact-tags">Etiquetas</label>
                  <input
                    id="contact-tags"
                    className="input"
                    type="text"
                    placeholder="VIP, Cliente frecuente, Interesado en…"
                    value={form.tagsText}
                    onChange={(event) => updateField('tagsText', event.target.value)}
                  />
                  <span className="contacts-field-hint">
                    Separa las etiquetas con comas.
                  </span>
                </div>

                <div className="field contacts-field--full">
                  <label htmlFor="contact-notes">Notas</label>
                  <textarea
                    id="contact-notes"
                    className="textarea"
                    rows={3}
                    placeholder="Contexto, preferencias o próximos pasos…"
                    value={form.notes}
                    onChange={(event) => updateField('notes', event.target.value)}
                  />
                </div>
              </div>

              <div className="contacts-form-actions">
                <button type="button" className="btn btn-secondary" onClick={closeForm}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingId ? 'Guardar cambios' : 'Crear contacto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
