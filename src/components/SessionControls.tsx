import { useAuth } from '../context/authContext';
import { useCrm } from '../context/CrmContext';
import SignOutButton from './SignOutButton';

/** Correo del usuario con sesión iniciada + botón "Cerrar sesión" (barra superior). */
export default function SessionControls() {
  const { user } = useAuth();
  const { waitForPendingWrites } = useCrm();
  const email = user?.email ?? 'Usuario sin correo';

  return (
    <div className="session" role="group" aria-label="Sesión iniciada">
      <span className="session__avatar" aria-hidden="true">
        {email.charAt(0).toUpperCase()}
      </span>
      <span className="session__email" title={email}>
        {email}
      </span>
      <SignOutButton className="btn btn-secondary btn-sm" beforeSignOut={waitForPendingWrites} />
    </div>
  );
}
