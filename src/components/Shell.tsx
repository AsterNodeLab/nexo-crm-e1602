import type { ReactNode } from 'react';
import SessionControls from './SessionControls';

export type View =
  | 'dashboard'
  | 'contactos'
  | 'empresas'
  | 'conversaciones'
  | 'pipeline'
  | 'tareas'
  | 'integraciones'
  | 'agentes'
  | 'chatbot'
  | 'analitica'
  | 'configuracion';

const TITLES: Record<View, { title: string; subtitle: string }> = {
  dashboard: { title: 'Panel general', subtitle: 'Resumen de la operación en tiempo real' },
  contactos: { title: 'Contactos', subtitle: 'Clientes y prospectos registrados' },
  empresas: { title: 'Empresas', subtitle: 'Organizaciones derivadas de tus contactos y actividad' },
  tareas: { title: 'Tareas', subtitle: 'Seguimientos y pendientes del equipo' },
  conversaciones: { title: 'Conversaciones', subtitle: 'Bandeja de mensajes simulada por canal' },
  pipeline: { title: 'Pipeline comercial', subtitle: 'Oportunidades por etapa de venta' },
  integraciones: { title: 'Integraciones', subtitle: 'Canales de comunicación y webhook con n8n' },
  agentes: { title: 'Agentes IA', subtitle: 'Muse (Meta), Claude y ChatGPT conectados a tu CRM' },
  chatbot: { title: 'Chatbot IA', subtitle: 'Responde solo con los datos de tu CRM' },
  analitica: { title: 'Analítica IA', subtitle: 'Control Tower: ejecuciones y consumo de IA' },
  configuracion: { title: 'Configuración', subtitle: 'Diagnósticos, seguridad y checklist de inicio' },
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
  { view: 'empresas', label: 'Empresas', icon: 'M3 21h18M5 21V7l7-4v18M12 21V11l7 4v6M8 7h1M8 11h1M8 15h1M15 13h1M15 17h1' },
  { view: 'pipeline', label: 'Pipeline', icon: 'M4 4h16l-6 8v6l-4 2v-8L4 4z' },
  { view: 'tareas', label: 'Tareas', icon: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11' },
  { view: 'integraciones', label: 'Integraciones', icon: 'M9 17H7A5 5 0 0 1 7 7h2M15 7h2a5 5 0 1 1 0 10h-2M8 12h8' },
  { view: 'agentes', label: 'Agentes IA', icon: 'M12 2a4 4 0 0 1 4 4c2.5.5 4 2.5 4 5a5 5 0 0 1-2 4v3H6v-3a5 5 0 0 1-2-4c0-2.5 1.5-4.5 4-5a4 4 0 0 1 4-4zM9 22v-4M15 22v-4' },
  { view: 'chatbot', label: 'Chatbot IA', icon: 'M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z' },
  { view: 'analitica', label: 'Analítica IA', icon: 'M3 3v18h18M18 17V9M13 17V5M8 17v-6' },
  { view: 'configuracion', label: 'Configuración', icon: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z' },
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
            <span className="brand__sub" style={{ display: 'block' }}>Datos en la nube</span>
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
          <strong>Guardado en la nube</strong>
          Tus datos se guardan en tu cuenta y solo tú puedes verlos con tu sesión iniciada.
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div>
            <div className="topbar__title">{title}</div>
            <div className="topbar__subtitle">{subtitle}</div>
          </div>
          <SessionControls />
        </header>
        <main className="page">{children}</main>
      </div>
    </div>
  );
}
