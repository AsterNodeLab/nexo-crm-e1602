import { useEffect, useMemo, useState } from 'react';
import { useCrm } from '../../context/CrmContext';
import { OPPORTUNITY_STAGES } from '../../types';
import type { Opportunity, OpportunityStage } from '../../types';
import './Pipeline.css';

type FormErrors = Partial<Record<'name' | 'contactId' | 'estimatedValue', string>>;

interface OpportunityFormState {
  name: string;
  contactId: string;
  estimatedValue: string;
  stage: OpportunityStage;
  notes: string;
}

const VALOR_VACIO: OpportunityFormState = {
  name: '',
  contactId: '',
  estimatedValue: '',
  stage: 'Nuevo prospecto',
  notes: '',
};

function formatoMXN(valor: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: Number.isInteger(valor) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(valor);
}

function formatoFecha(fecha: string): string {
  const fechaReal = new Date(fecha);
  if (Number.isNaN(fechaReal.getTime())) return fecha;
  return new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(fechaReal);
}

function clasePorEtapa(stage: OpportunityStage): string {
  if (stage === 'Ganado') return ' pipe-card--ganado';
  if (stage === 'Perdido') return ' pipe-card--perdido';
  if (stage === 'En negociación') return ' pipe-card--negociacion';
  return '';
}

function esActiva(stage: OpportunityStage): boolean {
  return stage !== 'Ganado' && stage !== 'Perdido';
}

export default function Pipeline() {
  const {
    contacts,
    opportunities,
    getContactById,
    addOpportunity,
    updateOpportunity,
    moveOpportunity,
    showToast,
  } = useCrm();

  const [formularioAbierto, setFormularioAbierto] = useState(false);
  const [oportunidadEnEdicion, setOportunidadEnEdicion] = useState<Opportunity | null>(null);
  const [formulario, setFormulario] = useState<OpportunityFormState>(VALOR_VACIO);
  const [errores, setErrores] = useState<FormErrors>({});

  const oportunidadesPorEtapa = useMemo(() => {
    const mapa = new Map<OpportunityStage, Opportunity[]>();
    for (const etapa of OPPORTUNITY_STAGES) mapa.set(etapa, []);
    for (const oportunidad of opportunities) {
      const lista = mapa.get(oportunidad.stage);
      if (lista) lista.push(oportunidad);
      else mapa.set(oportunidad.stage, [oportunidad]);
    }
    return mapa;
  }, [opportunities]);

  const { totalActivas, valorActivas } = useMemo(() => {
    const activas = opportunities.filter((oportunidad) => esActiva(oportunidad.stage));
    return {
      totalActivas: activas.length,
      valorActivas: activas.reduce((total, oportunidad) => total + oportunidad.estimatedValue, 0),
    };
  }, [opportunities]);

  const cerrarFormulario = () => {
    setFormularioAbierto(false);
    setOportunidadEnEdicion(null);
    setFormulario(VALOR_VACIO);
    setErrores({});
  };

  useEffect(() => {
    if (!formularioAbierto) return;
    const manejarTecla = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') cerrarFormulario();
    };
    document.addEventListener('keydown', manejarTecla);
    return () => document.removeEventListener('keydown', manejarTecla);
  }, [formularioAbierto]);

  const abrirCrear = () => {
    setOportunidadEnEdicion(null);
    setFormulario(VALOR_VACIO);
    setErrores({});
    setFormularioAbierto(true);
  };

  const abrirEditar = (oportunidad: Opportunity) => {
    setOportunidadEnEdicion(oportunidad);
    setFormulario({
      name: oportunidad.name,
      contactId: oportunidad.contactId,
      estimatedValue: String(oportunidad.estimatedValue),
      stage: oportunidad.stage,
      notes: oportunidad.notes,
    });
    setErrores({});
    setFormularioAbierto(true);
  };

  const actualizarCampo = (campo: keyof OpportunityFormState, valor: string) => {
    setFormulario((anterior) => ({ ...anterior, [campo]: valor }));
    if (campo === 'name' || campo === 'contactId' || campo === 'estimatedValue') {
      setErrores((anterior) => ({ ...anterior, [campo]: undefined }));
    }
  };

  const manejarCambioEtapa = (oportunidad: Opportunity, etapa: OpportunityStage) => {
    moveOpportunity(oportunidad.id, etapa);
    showToast(`"${oportunidad.name}" se movió a ${etapa}.`);
  };

  const manejarEnvio = (evento: React.FormEvent<HTMLFormElement>) => {
    evento.preventDefault();

    const nuevosErrores: FormErrors = {};
    const nombre = formulario.name.trim();
    const valor = Number(formulario.estimatedValue);

    if (!nombre) nuevosErrores.name = 'Escribe el nombre de la oportunidad.';
    if (!formulario.contactId) nuevosErrores.contactId = 'Selecciona el contacto asociado.';
    if (
      formulario.estimatedValue.trim() === '' ||
      !Number.isFinite(valor) ||
      valor < 0
    ) {
      nuevosErrores.estimatedValue = 'Escribe un valor estimado válido, mayor o igual a 0.';
    }

    if (Object.keys(nuevosErrores).length > 0) {
      setErrores(nuevosErrores);
      return;
    }

    const datos = {
      name: nombre,
      contactId: formulario.contactId,
      estimatedValue: valor,
      stage: formulario.stage,
      notes: formulario.notes.trim(),
    };

    if (oportunidadEnEdicion) {
      updateOpportunity(oportunidadEnEdicion.id, datos);
      showToast('Oportunidad actualizada correctamente.');
    } else {
      addOpportunity(datos);
      showToast('Oportunidad creada correctamente.');
    }

    cerrarFormulario();
  };

  return (
    <section className="pipe">
      <header className="pipe-header">
        <div className="pipe-header-texto">
          <h2 className="pipe-title">Pipeline de oportunidades</h2>
          <p className="pipe-subtitle">
            Avanza cada oportunidad por etapa y mantén visible el valor que sigue en negociación.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary pipe-new-btn"
          onClick={abrirCrear}
          disabled={contacts.length === 0}
        >
          Nueva oportunidad
        </button>
      </header>

      <div className="pipe-summary" aria-label="Resumen del pipeline">
        <article className="card pipe-stat">
          <span className="pipe-stat-label">Oportunidades activas</span>
          <strong className="pipe-stat-value">{totalActivas}</strong>
          <small className="pipe-stat-detail">
            En Nuevo prospecto, Contactado o En negociación
          </small>
        </article>
        <article className="card pipe-stat">
          <span className="pipe-stat-label">Valor total en activas</span>
          <strong className="pipe-stat-value">{formatoMXN(valorActivas)}</strong>
          <small className="pipe-stat-detail">Suma del valor estimado de las oportunidades activas</small>
        </article>
      </div>

      {contacts.length === 0 && (
        <div className="empty-state pipe-empty" role="status">
          <h3 className="pipe-empty-title">Primero necesitas un contacto</h3>
          <p>
            Una oportunidad siempre está asociada a un contacto. Crea uno primero en el módulo de
            Contactos y después podrás registrar oportunidades desde aquí.
          </p>
        </div>
      )}

      <div className="pipe-board" aria-label="Tablero de oportunidades por etapa">
        {OPPORTUNITY_STAGES.map((etapa) => {
          const lista = oportunidadesPorEtapa.get(etapa) ?? [];
          const sumaEtapa = lista.reduce(
            (total, oportunidad) => total + oportunidad.estimatedValue,
            0,
          );

          return (
            <section key={etapa} className="pipe-column" aria-label={`${etapa}: ${lista.length}`}>
              <header className="pipe-column-head">
                <div className="pipe-column-top">
                  <h3 className="pipe-column-stage">{etapa}</h3>
                  <span className="pipe-count" aria-label={`${lista.length} oportunidades`}>
                    {lista.length}
                  </span>
                </div>
                <p className="pipe-column-total">{formatoMXN(sumaEtapa)}</p>
              </header>

              <div className="pipe-column-body">
                {lista.length === 0 ? (
                  <p className="pipe-column-empty">Sin oportunidades en esta etapa.</p>
                ) : (
                  lista.map((oportunidad) => {
                    const contacto = getContactById(oportunidad.contactId);

                    return (
                      <article
                        key={oportunidad.id}
                        className={`card pipe-card${clasePorEtapa(oportunidad.stage)}`}
                      >
                        <h4 className="pipe-card-name">{oportunidad.name}</h4>

                        <p className="pipe-card-contact">
                          {contacto
                            ? `${contacto.fullName}${contacto.company ? ` · ${contacto.company}` : ''}`
                            : 'Contacto no encontrado'}
                        </p>

                        <p className="pipe-card-value">{formatoMXN(oportunidad.estimatedValue)}</p>
                        <p className="pipe-card-date">
                          Creada el {formatoFecha(oportunidad.createdAt)}
                        </p>

                        {oportunidad.notes.trim() !== '' && (
                          <p className="pipe-card-notes" title={oportunidad.notes}>
                            {oportunidad.notes}
                          </p>
                        )}

                        <div className="pipe-card-actions">
                          <label className="pipe-stage-label" htmlFor={`etapa-${oportunidad.id}`}>
                            Etapa
                          </label>
                          <select
                            id={`etapa-${oportunidad.id}`}
                            className="select pipe-stage-select"
                            value={oportunidad.stage}
                            onChange={(evento) =>
                              manejarCambioEtapa(
                                oportunidad,
                                evento.target.value as OpportunityStage,
                              )
                            }
                            aria-label={`Cambiar etapa de ${oportunidad.name}`}
                          >
                            {OPPORTUNITY_STAGES.map((opcionEtapa) => (
                              <option key={opcionEtapa} value={opcionEtapa}>
                                {opcionEtapa}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className="btn btn-ghost pipe-edit-btn"
                            onClick={() => abrirEditar(oportunidad)}
                          >
                            Editar
                          </button>
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            </section>
          );
        })}
      </div>

      {formularioAbierto && (
        <div
          className="pipe-modal-backdrop"
          onMouseDown={(evento) => {
            if (evento.target === evento.currentTarget) cerrarFormulario();
          }}
        >
          <div
            className="card pipe-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pipe-form-title"
          >
            <header className="pipe-modal-head">
              <div>
                <h3 id="pipe-form-title" className="pipe-modal-title">
                  {oportunidadEnEdicion ? 'Editar oportunidad' : 'Nueva oportunidad'}
                </h3>
                <p className="pipe-modal-subtitle">
                  {oportunidadEnEdicion
                    ? 'Actualiza los datos y guarda los cambios.'
                    : 'Registra el nombre, el contacto y el valor estimado.'}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost pipe-close-btn"
                onClick={cerrarFormulario}
                aria-label="Cerrar formulario"
              >
                ×
              </button>
            </header>

            {contacts.length === 0 ? (
              <div className="empty-state pipe-empty" role="status">
                <h4 className="pipe-empty-title">Sin contactos disponibles</h4>
                <p>Crea primero un contacto para poder registrar una oportunidad.</p>
              </div>
            ) : (
              <form className="pipe-form" onSubmit={manejarEnvio} noValidate>
                <div className="field">
                  <label htmlFor="pipe-name">Nombre *</label>
                  <input
                    id="pipe-name"
                    className="input"
                    type="text"
                    value={formulario.name}
                    onChange={(evento) => actualizarCampo('name', evento.target.value)}
                    placeholder="Ej. Contrato anual de servicios"
                    aria-invalid={Boolean(errores.name)}
                    aria-describedby={errores.name ? 'pipe-name-error' : undefined}
                    autoFocus
                  />
                  {errores.name && (
                    <p id="pipe-name-error" className="pipe-error" role="alert">
                      {errores.name}
                    </p>
                  )}
                </div>

                <div className="field">
                  <label htmlFor="pipe-contact">Contacto *</label>
                  <select
                    id="pipe-contact"
                    className="select"
                    value={formulario.contactId}
                    onChange={(evento) => actualizarCampo('contactId', evento.target.value)}
                    aria-invalid={Boolean(errores.contactId)}
                    aria-describedby={errores.contactId ? 'pipe-contact-error' : undefined}
                  >
                    <option value="">Selecciona un contacto</option>
                    {contacts.map((contacto) => (
                      <option key={contacto.id} value={contacto.id}>
                        {contacto.fullName}
                        {contacto.company ? ` · ${contacto.company}` : ''}
                      </option>
                    ))}
                  </select>
                  {errores.contactId && (
                    <p id="pipe-contact-error" className="pipe-error" role="alert">
                      {errores.contactId}
                    </p>
                  )}
                </div>

                <div className="pipe-form-grid">
                  <div className="field">
                    <label htmlFor="pipe-value">Valor estimado (MXN) *</label>
                    <input
                      id="pipe-value"
                      className="input"
                      type="number"
                      min="0"
                      step="any"
                      inputMode="decimal"
                      value={formulario.estimatedValue}
                      onChange={(evento) =>
                        actualizarCampo('estimatedValue', evento.target.value)
                      }
                      placeholder="Ej. 25000"
                      aria-invalid={Boolean(errores.estimatedValue)}
                      aria-describedby={
                        errores.estimatedValue ? 'pipe-value-error' : undefined
                      }
                    />
                    {errores.estimatedValue && (
                      <p id="pipe-value-error" className="pipe-error" role="alert">
                        {errores.estimatedValue}
                      </p>
                    )}
                  </div>

                  <div className="field">
                    <label htmlFor="pipe-stage">Etapa</label>
                    <select
                      id="pipe-stage"
                      className="select"
                      value={formulario.stage}
                      onChange={(evento) =>
                        actualizarCampo('stage', evento.target.value)
                      }
                    >
                      {OPPORTUNITY_STAGES.map((etapa) => (
                        <option key={etapa} value={etapa}>
                          {etapa}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="pipe-notes">Notas</label>
                  <textarea
                    id="pipe-notes"
                    className="textarea"
                    value={formulario.notes}
                    onChange={(evento) => actualizarCampo('notes', evento.target.value)}
                    placeholder="Contexto, próximos pasos o detalles importantes…"
                    rows={3}
                  />
                </div>

                <div className="pipe-form-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={cerrarFormulario}
                  >
                    Cancelar
                  </button>
                  <button type="submit" className="btn btn-primary">
                    {oportunidadEnEdicion ? 'Guardar cambios' : 'Crear oportunidad'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
