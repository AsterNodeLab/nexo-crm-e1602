import { useState } from 'react';
import { useAuth } from '../context/authContext';

interface SignOutButtonProps {
  className?: string;
  /** Se espera antes de cerrar sesión (por ejemplo, terminar de guardar cambios). */
  beforeSignOut?: () => Promise<void>;
}

export default function SignOutButton({
  className = 'btn btn-secondary',
  beforeSignOut,
}: SignOutButtonProps) {
  const { signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setBusy(true);
    setError(null);
    if (beforeSignOut) {
      await beforeSignOut();
    }
    const result = await signOut();
    // Si salió bien, este componente se desmonta al mostrarse el login.
    if (!result.ok) {
      setBusy(false);
      setError(result.error);
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={() => void handleClick()} disabled={busy}>
        {busy ? 'Cerrando sesión…' : 'Cerrar sesión'}
      </button>
      {error && (
        <span className="session__error" role="alert">
          {error}
        </span>
      )}
    </>
  );
}
