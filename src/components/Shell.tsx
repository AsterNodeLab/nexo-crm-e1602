import type { ReactNode } from 'react';

export type View = 'dashboard' | 'contactos' | 'conversaciones' | 'pipeline';

const TITLES: Record<View, { title: string; subtitle: string }> = {
  dashboard: { title: 'Panel general', subtitle: 'Resumen de la operación en tiempo real' },
  contactos: { title: 'Contactos', subtitle: 'Clientes y prospectos registrados' },
  conversaciones: { title: 'Conversaciones', subtitle: 'Bandeja de mensajes simulada por canal' },
  pipeline: { title: 'Pipeline comercial', subtitle: 'Oportunidades por etapa de venta' },
};

function Icon({ d }: { d: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

const NAV: { view: View; label: string; icon: string }[] = [
  { view: 'dashboard', label: 'Dashboard', icon: 'M3 3v18h18M7 15l4-5 3 3 5-6' },
  { view: 'contactos', label: 'Contactos', icon: 'M17 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75' },
  { view: 'conversaciones', label: 'Conversaciones', icon: 'M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z' },
  { view: 'pipeline', label: 'Pipeline', icon: 'M4 4h16l-6 8v6l-4 2v-8L4 4z' },
];

interface ShellProps {
  view: View;
  onNavigate: (view: View) => void;
  children: ReactNode;
}

export default function Shell({ view, onNavigate, children }: ShellProps) {
  const { title, subtitle } = TITLES[view];
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand__mark" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
              <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
            </svg>
          </span>
          <span>
            <span className="brand__name">Nexo CRM</span>
            <span className="brand__sub" style={{ display: 'block' }}>Fase 01 · Local</span>
          </span>
        </div>

        <nav className="sidebar__nav" aria-label="Navegación principal">
          {NAV.map((item) => (
            <button
              key={item.view}
              type="button"
              className={`nav-item${view === item.view ? ' is-active' : ''}`}
              aria-current={view === item.view ? 'page' : undefined}
              onClick={() => onNavigate(item.view)}
            >
              <Icon d={item.icon} />
              {item.label}
            </button>
          ))}
        </nav>

        <div className="sidebar__foot">
          <strong>Modo demostración local</strong>
          Los datos viven solo en este navegador. No se conectan servicios externos.
        </div>
      </aside>

      <div className="main-area">
        <span className="demo-banner-mobile">Modo demostración local — sin conexión a servicios externos</span>
        <header className="topbar">
          <div>
            <div className="topbar__title">{title}</div>
            <div className="topbar__subtitle">{subtitle}</div>
          </div>
          <span className="demo-badge">Demo local</span>
        </header>
        <main>{children}</main>
      </div>
    </div>
  );
}
