import type { ReactNode } from 'react';
import BrandMark from './BrandMark';

interface StatusScreenProps {
  tone: 'loading' | 'error';
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}

/** Pantalla completa para estados de carga, error o configuración. */
export default function StatusScreen({ tone, title, children, actions }: StatusScreenProps) {
  return (
    <div className="status-screen">
      <section
        className={`card status-card status-card--${tone}`}
        role={tone === 'loading' ? 'status' : undefined}
        aria-live={tone === 'loading' ? 'polite' : undefined}
        aria-labelledby="status-card-title"
      >
        <div className="status-card__brand">
          <BrandMark />
          <span className="status-card__brand-name">Nexo CRM</span>
        </div>
        <div className="status-card__heading">
          {tone === 'loading' && <span className="nexo-spinner" aria-hidden="true" />}
          <h1 id="status-card-title" className="status-card__title">
            {title}
          </h1>
        </div>
        {children && (
          <div className="status-card__body" role={tone === 'error' ? 'alert' : undefined}>
            {children}
          </div>
        )}
        {actions && <div className="status-card__actions">{actions}</div>}
      </section>
    </div>
  );
}
