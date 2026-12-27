import App from './App';
import ConfigErrorScreen from './components/ConfigErrorScreen';
import LoginScreen from './components/LoginScreen';
import StatusScreen from './components/StatusScreen';
import { AuthProvider } from './context/AuthProvider';
import { useAuth } from './context/authContext';
import { supabaseConfig } from './lib/supabase';
import './styles/auth.css';

/** Muestra el login o el CRM según haya sesión iniciada. */
function AuthGate() {
  const { status, user } = useAuth();

  if (status === 'loading') {
    return (
      <StatusScreen tone="loading" title="Verificando tu sesión…">
        <p>Un momento, estamos revisando si ya habías iniciado sesión.</p>
      </StatusScreen>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  // La key reinicia todo el estado del CRM si cambia el usuario.
  return <App key={user.id} />;
}

/**
 * Punto de entrada visual: 1) revisa la configuración de Supabase,
 * 2) resuelve la sesión y 3) monta el CRM del usuario.
 */
export default function AppRoot() {
  if (!supabaseConfig.ok) {
    return <ConfigErrorScreen missing={supabaseConfig.missing} invalid={supabaseConfig.invalid} />;
  }

  return (
    <AuthProvider>
      <AuthGate />
    </AuthProvider>
  );
}
