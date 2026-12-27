import { useState } from 'react';
import { CrmProvider, useCrm } from './context/CrmContext';
import Shell, { type View } from './components/Shell';
import EmptyAccountPanel from './components/EmptyAccountPanel';
import Dashboard from './modules/dashboard/Dashboard';
import Contacts from './modules/contacts/Contacts';
import Conversations from './modules/conversations/Conversations';
import Pipeline from './modules/opportunities/Pipeline';
import Companies from './modules/companies/Companies';
import Tasks from './modules/tasks/Tasks';
import Integrations from './modules/integrations/Integrations';
import Agents from './modules/agents/Agents';
import Chatbot from './modules/chatbot/Chatbot';
import Settings from './modules/settings/Settings';
import Insights from './modules/insights/Insights';

/**
 * Raíz del CRM (se monta solo con sesión iniciada; ver AppRoot.tsx). El estado
 * (vista actual) vive aquí; los datos viven en CrmProvider, sincronizados con
 * Supabase, para que cualquier módulo los lea sin prop drilling.
 */
function CrmApp() {
  const [view, setView] = useState<View>('dashboard');
  const { toast, toastTone, storageError, dismissStorageError } = useCrm();

  const navigate = (next: View) => {
    setView(next);
    window.scrollTo({ top: 0 });
  };

  return (
    <Shell view={view} onNavigate={navigate}>
      {storageError && (
        <div className="storage-alert storage-alert--cloud" role="alert">
          <p>
            No se pudo guardar en la nube tu último cambio. Recargamos tus datos guardados
            para que veas la información real; revisa tu conexión e inténtalo de nuevo.
          </p>
          <button type="button" className="btn btn-ghost btn-sm" onClick={dismissStorageError}>
            Cerrar aviso
          </button>
        </div>
      )}

      <EmptyAccountPanel />

      {view === 'dashboard' && <Dashboard onNavigate={navigate} />}
      {view === 'contactos' && <Contacts onNavigate={navigate} />}
      {view === 'empresas' && <Companies onNavigate={navigate} />}
      {view === 'conversaciones' && <Conversations />}
      {view === 'pipeline' && <Pipeline />}
      {view === 'tareas' && <Tasks />}
      {view === 'integraciones' && <Integrations onNavigate={navigate} />}
      {view === 'agentes' && <Agents />}
      {view === 'chatbot' && <Chatbot />}
      {view === 'analitica' && <Insights />}
      {view === 'configuracion' && <Settings />}

      {toast && (
        <div
          className={toastTone === 'error' ? 'toast toast--error' : 'toast'}
          role={toastTone === 'error' ? 'alert' : 'status'}
          aria-live={toastTone === 'error' ? 'assertive' : 'polite'}
        >
          {toast}
        </div>
      )}
    </Shell>
  );
}

export default function App() {
  return (
    <CrmProvider>
      <CrmApp />
    </CrmProvider>
  );
}
