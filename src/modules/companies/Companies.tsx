import { useMemo, useState } from 'react';
import { useCrm } from '../../context/CrmContext';
import type { Contact, Conversation, Opportunity, OpportunityStage } from '../../types';
import './Companies.css';

const SIN_EMPRESA_KEY = '__sin_empresa__';
const SIN_EMPRESA_LABEL = 'Sin empresa';

const moneyFormatter = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  maximumFractionDigits: 0,
});

const dateTimeFormatter = new Intl.DateTimeFormat('es-MX', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

interface CompanyTag {
  tag: string;
  count: number;
}

interface CompanyAggregate {
  key: string;
  name: string;
  isSinEmpresa: boolean;
  contacts: Contact[];
  opportunities: Opportunity[];
  conversations: Conversation[];
  activeOpportunities: Opportunity[];
  activeValue: number;
  lastActivityTime: number;
  lastActivity: string | null;
  topTags: CompanyTag[];
}

/** Normaliza una empresa para agrupar: recorta, colapsa espacios y baja a minúsculas. */
function companyKey(rawCompany: string | null | undefined): string {
  const normalized = collapseSpaces(rawCompany ?? '').toLocaleLowerCase('es-MX');
  return normalized === '' ? SIN_EMPRESA_KEY : normalized;
}

function collapseSpaces(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

/** Texto sin acentos y en minúsculas, para buscar sin importar acentos ni mayúsculas. */
function normalizeForSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function displayCompanyName(contacts: Contact[], isSinEmpresa: boolean): string {
  if (isSinEmpresa) return SIN_EMPRESA_LABEL;

  // Se muestra la variante más repetida (p. ej. "ACME" sobre "Acme"); en empate, la primera.
  const variants = new Map<string, number>();
  for (const contact of contacts) {
    const variant = collapseSpaces(contact.company ?? '');
    if (variant === '') continue;
    variants.set(variant, (variants.get(variant) ?? 0) + 1);
  }

  let best = SIN_EMPRESA_LABEL;
  let bestCount = 0;
  for (const [variant, count] of variants.entries()) {
    if (count > bestCount) {
      best = variant;
      bestCount = count;
    }
  }
  return best;
}

function isActiveStage(stage: OpportunityStage): boolean {
  return stage !== 'Ganado' && stage !== 'Perdido';
}

function stageBadgeClass(stage: OpportunityStage): string {
  switch (stage) {
    case 'Ganado':
      return 'badge--won';
    case 'Perdido':
      return 'badge--lost';
    case 'En negociación':
      return 'badge--pending';
    case 'Contactado':
      return 'badge--open';
    default:
      return '';
  }
}

function statusBadgeClass(status: Conversation['status']): string {
  switch (status) {
    case 'Abierta':
      return 'badge--open';
    case 'Pendiente':
      return 'badge--pending';
    case 'Resuelta':
      return 'badge--resolved';
    default:
      return '';
  }
}

function sourceLabel(source: Contact['source']): string {
  if (!source?.trim()) return 'Sin canal de origen';
  return source === 'Correo' ? 'Correo electrónico' : source;
}

function formatMoney(value: number): string {
  return moneyFormatter.format(Number.isFinite(value) ? value : 0);
}

function toTime(value: string | null | undefined): number {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
}

function formatDateTime(value: string | null): string {
  if (!value) return 'Sin actividad registrada';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Sin actividad registrada' : dateTimeFormatter.format(date);
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
}

function summarize(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > 180 ? `${clean.slice(0, 180).trimEnd()}…` : clean;
}

function lastMessageText(conversation: Conversation): string {
  const messages = conversation.messages ?? [];
  const last = messages[messages.length - 1];
  return last?.text?.trim() ? summarize(last.text) : 'Sin mensajes todavía';
}

function topTagsFor(contacts: Contact[], limit: number): CompanyTag[] {
  const counts = new Map<string, CompanyTag>();
  for (const contact of contacts) {
    // Una etiqueta cuenta una sola vez por contacto, aunque se repita en su lista.
    const seenInContact = new Set<string>();
    for (const rawTag of contact.tags ?? []) {
      const tag = rawTag.trim();
      if (tag === '') continue;
      const tagKey = tag.toLocaleLowerCase('es-MX');
      if (seenInContact.has(tagKey)) continue;
      seenInContact.add(tagKey);

      const existing = counts.get(tagKey);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(tagKey, { tag, count: 1 });
      }
    }
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'es-MX'))
    .slice(0, limit);
}

function buildCompanies(
  contacts: Contact[],
  conversations: Conversation[],
  opportunities: Opportunity[],
): CompanyAggregate[] {
  const contactsByKey = new Map<string, Contact[]>();
  for (const contact of contacts) {
    const key = companyKey(contact.company);
    const group = contactsByKey.get(key);
    if (group) {
      group.push(contact);
    } else {
      contactsByKey.set(key, [contact]);
    }
  }

  const companies: CompanyAggregate[] = [];

  for (const [key, companyContacts] of contactsByKey.entries()) {
    const isSinEmpresa = key === SIN_EMPRESA_KEY;
    const contactIds = new Set(companyContacts.map((contact) => contact.id));

    const companyOpportunities = opportunities.filter((opportunity) =>
      contactIds.has(opportunity.contactId),
    );
    const companyConversations = conversations.filter((conversation) =>
      contactIds.has(conversation.contactId),
    );
    const activeOpportunities = companyOpportunities.filter((opportunity) =>
      isActiveStage(opportunity.stage),
    );
    const activeValue = activeOpportunities.reduce(
      (total, opportunity) => total + (Number(opportunity.estimatedValue) || 0),
      0,
    );

    let lastActivityTime = 0;
    for (const contact of companyContacts) {
      lastActivityTime = Math.max(lastActivityTime, toTime(contact.createdAt));
    }
    for (const opportunity of companyOpportunities) {
      lastActivityTime = Math.max(lastActivityTime, toTime(opportunity.createdAt));
    }
    for (const conversation of companyConversations) {
      lastActivityTime = Math.max(
        lastActivityTime,
        toTime(conversation.lastMessageAt),
        toTime(conversation.createdAt),
      );
      for (const message of conversation.messages ?? []) {
        lastActivityTime = Math.max(lastActivityTime, toTime(message.sentAt));
      }
    }

    companies.push({
      key,
      name: displayCompanyName(companyContacts, isSinEmpresa),
      isSinEmpresa,
      contacts: companyContacts,
      opportunities: companyOpportunities,
      conversations: companyConversations,
      activeOpportunities,
      activeValue,
      lastActivityTime,
      lastActivity: lastActivityTime > 0 ? new Date(lastActivityTime).toISOString() : null,
      topTags: topTagsFor(companyContacts, 3),
    });
  }

  return companies.sort(
    (a, b) => b.lastActivityTime - a.lastActivityTime || a.name.localeCompare(b.name, 'es-MX'),
  );
}

export default function Companies({
  onNavigate,
}: {
  onNavigate?: (view: 'contactos' | 'conversaciones' | 'pipeline') => void;
}) {
  const { contacts, conversations, opportunities, getContactById } = useCrm();

  const [query, setQuery] = useState('');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const companies = useMemo(
    () => buildCompanies(contacts, conversations, opportunities),
    [contacts, conversations, opportunities],
  );

  const filteredCompanies = useMemo(() => {
    const normalizedQuery = normalizeForSearch(query);
    if (normalizedQuery === '') return companies;
    return companies.filter((company) =>
      normalizeForSearch(company.name).includes(normalizedQuery),
    );
  }, [companies, query]);

  const hasAnyCompanyName = companies.some((company) => !company.isSinEmpresa);
  const namedCompanyCount = companies.reduce(
    (total, company) => total + (company.isSinEmpresa ? 0 : 1),
    0,
  );

  const selectedCompany = companies.find((company) => company.key === selectedKey) ?? null;

  const detailContacts = useMemo(() => {
    if (!selectedCompany) return [];
    return [...selectedCompany.contacts].sort((a, b) =>
      (a.fullName || 'Sin nombre').localeCompare(b.fullName || 'Sin nombre', 'es-MX'),
    );
  }, [selectedCompany]);

  const detailOpportunities = useMemo(() => {
    if (!selectedCompany) return [];
    return [...selectedCompany.opportunities].sort(
      (a, b) => toTime(b.createdAt) - toTime(a.createdAt),
    );
  }, [selectedCompany]);

  const recentConversations = useMemo(() => {
    if (!selectedCompany) return [];
    return [...selectedCompany.conversations]
      .sort((a, b) => toTime(b.lastMessageAt) - toTime(a.lastMessageAt))
      .slice(0, 5);
  }, [selectedCompany]);

  function clearSearch() {
    setQuery('');
  }

  return (
    <div className="companies-root">
      <header className="page-header companies-header">
        <div>
          <p className="page-header__eyebrow">Nexo CRM</p>
          <h1>Empresas</h1>
          <p>
            Resumen automático a partir de la empresa registrada en cada contacto.
            {companies.length > 0
              ? ` ${companies.length} ${companies.length === 1 ? 'empresa detectada' : 'empresas detectadas'} en ${contacts.length} ${contacts.length === 1 ? 'contacto' : 'contactos'}.`
              : ''}
          </p>
        </div>
        {onNavigate && (
          <button type="button" className="btn btn-secondary" onClick={() => onNavigate('contactos')}>
            Ir a Contactos
          </button>
        )}
      </header>

      {contacts.length === 0 ? (
        <div className="empty-state companies-empty">
          <p>
            <strong>Aún no hay contactos registrados.</strong>
          </p>
          <p>
            Las empresas nacen de los contactos registrados: cuando agregues un contacto y llenes
            su campo de empresa, aquí aparecerá su resumen con sus oportunidades y conversaciones.
          </p>
          {onNavigate && (
            <button type="button" className="btn btn-primary" onClick={() => onNavigate('contactos')}>
              Registrar el primer contacto
            </button>
          )}
        </div>
      ) : (
        <>
          {!hasAnyCompanyName && (
            <p className="companies-notice" role="note">
              Ningún contacto tiene empresa registrada todavía, por eso todo se agrupa como{' '}
              <strong>“Sin empresa”</strong>. Las empresas nacen de los contactos registrados:
              edita un contacto en el módulo de Contactos y completa su empresa para verlo aquí
              agrupado por nombre.
            </p>
          )}

          <div
            className={`companies-layout${selectedCompany ? ' companies-layout--with-detail' : ''}`}
          >
            <section className="card companies-panel" aria-labelledby="companies-list-title">
              <h2 id="companies-list-title" className="companies-sr-only">
                Lista de empresas
              </h2>

              <div className="toolbar companies-toolbar">
                <div className="field companies-search">
                  <label htmlFor="companies-search">Buscar por empresa</label>
                  <input
                    id="companies-search"
                    className="input"
                    type="search"
                    placeholder="Nombre de la empresa…"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </div>
              </div>

              <p className="companies-result-count" aria-live="polite">
                {filteredCompanies.length} de {companies.length}{' '}
                {companies.length === 1 ? 'empresa' : 'empresas'}
                {namedCompanyCount > 0 && companies.length > namedCompanyCount
                  ? ` (${namedCompanyCount} con nombre y ${companies.length - namedCompanyCount} como “Sin empresa”)`
                  : ''}
              </p>

              {filteredCompanies.length === 0 ? (
                <div className="empty-state">
                  <p>
                    <strong>Sin empresas para esta búsqueda.</strong>
                  </p>
                  <p>Prueba con otro nombre o limpia la búsqueda.</p>
                  <button type="button" className="btn btn-secondary" onClick={clearSearch}>
                    Limpiar búsqueda
                  </button>
                </div>
              ) : (
                <div className="table-wrap companies-table-wrap">
                  <table className="table companies-table">
                    <thead>
                      <tr>
                        <th scope="col">Empresa</th>
                        <th scope="col">Contactos</th>
                        <th scope="col">Oportunidades activas</th>
                        <th scope="col">Valor activo</th>
                        <th scope="col">Conversaciones</th>
                        <th scope="col">Última actividad</th>
                        <th scope="col">Etiquetas frecuentes</th>
                        <th scope="col">
                          <span className="companies-sr-only">Acciones</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredCompanies.map((company) => {
                        const isSelected = selectedCompany?.key === company.key;
                        return (
                          <tr
                            key={company.key}
                            className={isSelected ? 'companies-row--selected' : undefined}
                            onClick={() => setSelectedKey(company.key)}
                            aria-current={isSelected ? 'true' : undefined}
                          >
                            <td>
                              <div className="companies-company-cell">
                                <span className="avatar companies-avatar" aria-hidden="true">
                                  {initials(company.name)}
                                </span>
                                <span className="companies-company-text">
                                  <span className="companies-company-name">{company.name}</span>
                                  {company.isSinEmpresa && (
                                    <span className="companies-company-hint">
                                      Contactos sin empresa registrada
                                    </span>
                                  )}
                                </span>
                              </div>
                            </td>
                            <td className="num">{company.contacts.length}</td>
                            <td className="num">{company.activeOpportunities.length}</td>
                            <td className="num companies-value">
                              {formatMoney(company.activeValue)}
                            </td>
                            <td className="num">{company.conversations.length}</td>
                            <td className="companies-nowrap">
                              {formatDateTime(company.lastActivity)}
                            </td>
                            <td>
                              {company.topTags.length > 0 ? (
                                <span className="companies-tags">
                                  {company.topTags.map(({ tag, count }) => (
                                    <span key={tag} className="tag companies-tag">
                                      {tag}
                                      {count > 1 ? ` ×${count}` : ''}
                                    </span>
                                  ))}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setSelectedKey(company.key);
                                }}
                              >
                                Ver
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {selectedCompany && (
              <aside className="card companies-detail" aria-labelledby="companies-detail-title">
                <div className="companies-detail-head">
                  <span className="avatar companies-avatar companies-avatar--lg" aria-hidden="true">
                    {initials(selectedCompany.name)}
                  </span>
                  <div className="companies-detail-heading">
                    <h2 id="companies-detail-title" className="companies-detail-title">
                      {selectedCompany.name}
                    </h2>
                    <p className="companies-detail-subtitle-text">
                      {selectedCompany.isSinEmpresa
                        ? 'Contactos sin empresa registrada'
                        : 'Empresa derivada de sus contactos registrados'}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost companies-close"
                    onClick={() => setSelectedKey(null)}
                    aria-label="Cerrar detalle de la empresa"
                  >
                    ×
                  </button>
                </div>

                <div className="companies-stats">
                  <div className="companies-stat">
                    <span className="companies-stat-label">Contactos</span>
                    <span className="companies-stat-value num">{selectedCompany.contacts.length}</span>
                  </div>
                  <div className="companies-stat">
                    <span className="companies-stat-label">Conversaciones</span>
                    <span className="companies-stat-value num">
                      {selectedCompany.conversations.length}
                    </span>
                  </div>
                  <div className="companies-stat">
                    <span className="companies-stat-label">Oportunidades activas</span>
                    <span className="companies-stat-value num">
                      {selectedCompany.activeOpportunities.length}
                    </span>
                  </div>
                  <div className="companies-stat">
                    <span className="companies-stat-label">Valor activo</span>
                    <span className="companies-stat-value num">
                      {formatMoney(selectedCompany.activeValue)}
                    </span>
                  </div>
                  <div className="companies-stat companies-stat--full">
                    <span className="companies-stat-label">Última actividad</span>
                    <span className="companies-stat-value companies-stat-value--date">
                      {formatDateTime(selectedCompany.lastActivity)}
                    </span>
                  </div>
                </div>

                {selectedCompany.topTags.length > 0 && (
                  <div>
                    <h3 className="companies-section-title">Etiquetas frecuentes</h3>
                    <div className="companies-tags">
                      {selectedCompany.topTags.map(({ tag, count }) => (
                        <span key={tag} className="tag companies-tag">
                          {tag}
                          {count > 1 ? ` ×${count}` : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <section aria-labelledby="companies-detail-contacts-title">
                  <h3 id="companies-detail-contacts-title" className="companies-section-title">
                    Contactos de la empresa ({detailContacts.length})
                  </h3>
                  {detailContacts.length === 0 ? (
                    <p className="companies-muted">
                      Esta empresa no tiene contactos asociados.
                    </p>
                  ) : (
                    <ul className="companies-related-list">
                      {detailContacts.map((contact) => (
                        <li key={contact.id} className="companies-related-item">
                          <div className="companies-related-head">
                            <span className="companies-contact-cell">
                              <span className="avatar companies-avatar companies-avatar--sm" aria-hidden="true">
                                {initials(contact.fullName?.trim() || 'Sin nombre')}
                              </span>
                              <span className="companies-contact-text">
                                <strong>{contact.fullName?.trim() || 'Sin nombre'}</strong>
                                <a href={`mailto:${contact.email}`}>{contact.email}</a>
                              </span>
                            </span>
                          </div>
                          <p className="companies-related-meta">
                            Canal de origen: {sourceLabel(contact.source)}
                          </p>
                          {contact.tags && contact.tags.length > 0 ? (
                            <span className="companies-tags companies-tags--in-item">
                              {contact.tags.map((tag) => (
                                <span key={tag} className="tag companies-tag">
                                  {tag}
                                </span>
                              ))}
                            </span>
                          ) : (
                            <p className="companies-muted">Sin etiquetas.</p>
                          )}
                          {onNavigate && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm companies-item-action"
                              onClick={() => onNavigate('contactos')}
                            >
                              Ver en Contactos
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section aria-labelledby="companies-detail-opportunities-title">
                  <div className="companies-section-head">
                    <h3 id="companies-detail-opportunities-title" className="companies-section-title">
                      Oportunidades ({detailOpportunities.length})
                    </h3>
                    {onNavigate && detailOpportunities.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => onNavigate('pipeline')}
                      >
                        Ver pipeline
                      </button>
                    )}
                  </div>
                  {detailOpportunities.length === 0 ? (
                    <p className="companies-muted">
                      Esta empresa no tiene oportunidades registradas todavía.
                    </p>
                  ) : (
                    <ul className="companies-related-list">
                      {detailOpportunities.map((opportunity) => {
                        const contact = getContactById(opportunity.contactId);
                        return (
                          <li key={opportunity.id} className="companies-related-item">
                            <div className="companies-related-head">
                              <strong className="companies-opportunity-name">
                                {opportunity.name || 'Sin nombre'}
                              </strong>
                              <span className={`badge ${stageBadgeClass(opportunity.stage)}`.trim()}>
                                {opportunity.stage}
                              </span>
                            </div>
                            <p className="companies-related-meta">
                              {contact ? `Contacto: ${contact.fullName}` : 'Sin contacto asociado'}
                            </p>
                            <span className="companies-related-value num">
                              {formatMoney(Number(opportunity.estimatedValue) || 0)}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>

                <section aria-labelledby="companies-detail-conversations-title">
                  <div className="companies-section-head">
                    <h3 id="companies-detail-conversations-title" className="companies-section-title">
                      Conversaciones recientes ({selectedCompany.conversations.length})
                    </h3>
                    {onNavigate && recentConversations.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => onNavigate('conversaciones')}
                      >
                        Ver conversaciones
                      </button>
                    )}
                  </div>
                  {recentConversations.length === 0 ? (
                    <p className="companies-muted">
                      Esta empresa no tiene conversaciones registradas todavía.
                    </p>
                  ) : (
                    <ul className="companies-related-list">
                      {recentConversations.map((conversation) => {
                        const contact = getContactById(conversation.contactId);
                        return (
                          <li key={conversation.id} className="companies-related-item">
                            <div className="companies-related-head">
                              <strong>{conversation.channel}</strong>
                              <span
                                className={`badge ${statusBadgeClass(conversation.status)}`.trim()}
                              >
                                {conversation.status}
                              </span>
                            </div>
                            <p className="companies-related-meta">
                              {contact ? `${contact.fullName} · ` : ''}
                              {formatDateTime(
                                toTime(conversation.lastMessageAt) > 0
                                  ? conversation.lastMessageAt
                                  : conversation.createdAt,
                              )}
                            </p>
                            <p className="companies-related-message">{lastMessageText(conversation)}</p>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              </aside>
            )}
          </div>
        </>
      )}
    </div>
  );
}
