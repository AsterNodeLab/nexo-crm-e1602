import { useMemo } from 'react';
import { OPPORTUNITY_STAGES } from '../../types';
import { useCrm } from '../../context/CrmContext';
import './Dashboard.css';

type DashboardView = 'contactos' | 'conversaciones' | 'pipeline';

interface Kpi {
  label: string;
  value: string;
  hint: string;
  actionLabel: string;
  view: DashboardView;
  money?: boolean;
}

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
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

function channelLabel(channel: unknown): string {
  const raw = String(channel ?? '').trim();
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
  if (value.includes('otro') || value.includes('other')) return 'Otro';
  return raw || 'Sin canal';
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

function isFinalStage(stage: unknown): boolean {
  const value = normalizeText(stage);
  return value.includes('ganado') || value.includes('perdido') || value.includes('won') || value.includes('lost');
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

export default function Dashboard({
  onNavigate,
}: {
  onNavigate: (view: 'contactos' | 'conversaciones' | 'pipeline') => void;
}) {
  const { contacts, conversations, opportunities, getContactById } = useCrm();

  const stats = useMemo(() => {
    const openConversations = conversations.filter((c) => statusKind(c.status) === 'open').length;
    const pendingConversations = conversations.filter(
      (c) => statusKind(c.status) === 'pending',
    ).length;
    const resolvedConversations = conversations.filter(
      (c) => statusKind(c.status) === 'resolved',
    ).length;
    const activeOpportunities = opportunities.filter((o) => !isFinalStage(o.stage));
    const activeValue = activeOpportunities.reduce(
      (sum, opportunity) => sum + (Number(opportunity.estimatedValue) || 0),
      0,
    );

    return {
      openConversations,
      pendingConversations,
      resolvedConversations,
      activeOpportunities: activeOpportunities.length,
      activeValue,
    };
  }, [conversations, opportunities]);

  const recentConversations = useMemo(
    () =>
      [...conversations]
        .sort((a, b) => toTime(b.lastMessageAt) - toTime(a.lastMessageAt))
        .slice(0, 5),
    [conversations],
  );

  const pipelineSummary = useMemo(() => {
    const stages = OPPORTUNITY_STAGES.map((stage) => {
      const inStage = opportunities.filter((opportunity) => opportunity.stage === stage);
      const total = inStage.reduce(
        (sum, opportunity) => sum + (Number(opportunity.estimatedValue) || 0),
        0,
      );
      return { stage, label: stageLabel(stage), count: inStage.length, total };
    });
    const maxTotal = stages.reduce((max, item) => Math.max(max, item.total), 0);
    return { stages, maxTotal };
  }, [opportunities]);

  const kpis: Kpi[] = [
    {
      label: 'Contactos totales',
      value: String(contacts.length),
      hint: contacts.length === 1 ? 'persona registrada' : 'personas registradas',
      actionLabel: 'Ver contactos',
      view: 'contactos',
    },
    {
      label: 'Conversaciones abiertas',
      value: String(stats.openConversations),
      hint: 'conversaciones en curso',
      actionLabel: 'Ver conversaciones',
      view: 'conversaciones',
    },
    {
      label: 'Pendientes',
      value: String(stats.pendingConversations),
      hint: 'conversaciones por atender',
      actionLabel: 'Ver pendientes',
      view: 'conversaciones',
    },
    {
      label: 'Resueltas',
      value: String(stats.resolvedConversations),
      hint: 'conversaciones atendidas',
      actionLabel: 'Ver resueltas',
      view: 'conversaciones',
    },
    {
      label: 'Oportunidades activas',
      value: String(stats.activeOpportunities),
      hint: 'en el pipeline comercial',
      actionLabel: 'Ver pipeline',
      view: 'pipeline',
    },
    {
      label: 'Valor estimado (activas)',
      value: formatMoney(stats.activeValue),
      hint: 'MXN en oportunidades activas',
      actionLabel: 'Ver pipeline',
      view: 'pipeline',
      money: true,
    },
  ];

  return (
    <div className="dash-root">
      <header className="dash-header">
        <div>
          <p className="dash-eyebrow">Nexo CRM</p>
          <h1 className="dash-title">Panel general</h1>
          <p className="dash-subtitle">
            Resumen de contactos, conversaciones y oportunidades comerciales.
          </p>
        </div>
      </header>

      <section className="dash-kpi-grid" aria-label="Indicadores principales">
        {kpis.map((kpi) => (
          <article key={kpi.label} className="card dash-kpi">
            <p className="dash-kpi-label">{kpi.label}</p>
            <p className={kpi.money ? 'dash-kpi-value dash-kpi-value--money' : 'dash-kpi-value'}>
              {kpi.value}
            </p>
            <p className="dash-kpi-hint">{kpi.hint}</p>
            <button
              type="button"
              className="btn btn-ghost dash-kpi-action"
              onClick={() => onNavigate(kpi.view)}
            >
              {kpi.actionLabel} →
            </button>
          </article>
        ))}
      </section>

      <div className="dash-sections">
        <section className="card dash-panel" aria-labelledby="dash-recent-title">
          <div className="dash-panel-head">
            <div>
              <h2 id="dash-recent-title">Conversaciones recientes</h2>
              <p className="dash-panel-subtitle">Últimas conversaciones por actividad.</p>
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onNavigate('conversaciones')}
            >
              Ver todas
            </button>
          </div>

          {recentConversations.length === 0 ? (
            <div className="empty-state">
              <p>
                <strong>Aún no hay conversaciones.</strong>
              </p>
              <p>Cuando registres la primera conversación, aparecerá aquí.</p>
            </div>
          ) : (
            <ul className="dash-recent-list">
              {recentConversations.map((conversation) => {
                const contact =
                  getContactById(conversation.contactId) ??
                  contacts.find((item) => item.id === conversation.contactId);
                const contactName = contact?.fullName?.trim() || 'Contacto sin nombre';
                const lastMessage =
                  conversation.messages.length > 0
                    ? conversation.messages[conversation.messages.length - 1].text
                    : 'Sin mensajes todavía';

                return (
                  <li key={conversation.id} className="dash-recent-item">
                    <span className="avatar dash-avatar" aria-hidden="true">
                      {initials(contactName)}
                    </span>
                    <div className="dash-recent-main">
                      <div className="dash-recent-top">
                        <strong>{contactName}</strong>
                        <time
                          dateTime={
                            typeof conversation.lastMessageAt === 'string'
                              ? conversation.lastMessageAt
                              : undefined
                          }
                        >
                          {formatDate(conversation.lastMessageAt)}
                        </time>
                      </div>
                      <p className="dash-recent-message">{lastMessage}</p>
                      <div className="dash-recent-meta">
                        <span>{channelLabel(conversation.channel)}</span>
                        <span className={`badge ${statusBadgeClass(conversation.status)}`.trim()}>
                          {statusLabel(conversation.status)}
                        </span>
                        <span
                          className={`badge ${priorityBadgeClass(conversation.priority)}`.trim()}
                        >
                          {priorityLabel(conversation.priority)}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary dash-recent-action"
                      onClick={() => onNavigate('conversaciones')}
                    >
                      Ver conversaciones
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="card dash-panel" aria-labelledby="dash-pipeline-title">
          <div className="dash-panel-head">
            <div>
              <h2 id="dash-pipeline-title">Pipeline comercial</h2>
              <p className="dash-panel-subtitle">Conteo y valor por etapa.</p>
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onNavigate('pipeline')}
            >
              Ver pipeline
            </button>
          </div>

          {opportunities.length === 0 || pipelineSummary.stages.length === 0 ? (
            <div className="empty-state">
              <p>
                <strong>Aún no hay oportunidades.</strong>
              </p>
              <p>El resumen por etapa aparecerá en cuanto agregues la primera oportunidad.</p>
            </div>
          ) : (
            <ul className="dash-stage-list">
              {pipelineSummary.stages.map((item) => {
                const percent =
                  pipelineSummary.maxTotal > 0
                    ? Math.round((item.total / pipelineSummary.maxTotal) * 100)
                    : 0;
                return (
                  <li key={String(item.stage)} className="dash-stage">
                    <div className="dash-stage-head">
                      <span>{item.label}</span>
                      <span className="dash-stage-meta">
                        {item.count} {item.count === 1 ? 'oportunidad' : 'oportunidades'} ·{' '}
                        {formatMoney(item.total)}
                      </span>
                    </div>
                    <div className="dash-bar" aria-hidden="true">
                      <div className="dash-bar-fill" style={{ width: `${percent}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
