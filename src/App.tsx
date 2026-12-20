import { useState } from 'react';
import { CrmProvider, useCrm } from './context/CrmContext';
import Shell, { type View } from './components/Shell';
import Dashboard from './modules/dashboard/Dashboard';
import Contacts from './modules/contacts/Contacts';
import Conversations from './modules/conversations/Conversations';
import Pipeline from './modules/opportunities/Pipeline';

/**
 * Raíz de la aplicación. El estado (vista actual) vive aquí; los datos
 * viven en CrmProvider para que cualquier módulo los lea sin prop drilling.
 */
function CrmApp() {
  const [view, setView] = useState<View>('dashboard');
  const { toast, storageError } = useCrm();

  const navigate = (next: View) => {
    setView(next);
    window.scrollTo({ top: 0 });
  };

  return (
    <Shell view={view} onNavigate={navigate}>
      {storageError && (
        <p className="storage-alert" role="alert">
          No se pudo guardar en el almacenamiento local del navegador. Tus cambios
          seguirán visibles en esta pestaña, pero podrían perderse al cerrar. Revisa el
          espacio disponible o los permisos del navegador.
        </p>
      )}

      {view === 'dashboard' && <Dashboard onNavigate={navigate} />}
      {view === 'contactos' && <Contacts onNavigate={navigate} />}
      {view === 'conversaciones' && <Conversations />}
      {view === 'pipeline' && <Pipeline />}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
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
