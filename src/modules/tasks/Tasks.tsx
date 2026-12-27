import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../context/authContext';
import { useCrm } from '../../context/CrmContext';
import { supabaseConfig } from '../../lib/supabase';
import {
  createTask,
  deleteTask,
  fetchTasks,
  updateTask,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from '../../services/tasksRepository';
import type { CreateTaskInput, Task, TaskStatus } from '../../services/tasksRepository';
import type { Priority } from '../../types';
import './Tasks.css';

type FiltroEstado = 'Todas' | TaskStatus;
type FiltroPrioridad = 'Todas' | Priority;
type FiltroFecha = 'Todas' | 'Vencidas' | 'Hoy';

interface TaskFormState {
  title: string;
  description: string;
  status: TaskStatus;
  priority: Priority;
  /** Valor del input type="date" (`AAAA-MM-DD`) o '' si no hay fecha. */
  dueDate: string;
  contactId: string;
  conversationId: string;
  opportunityId: string;
}

const FORM_VACIO: TaskFormState = {
  title: '',
  description: '',
  status: 'Pendiente',
  priority: 'Media',
  dueDate: '',
  contactId: '',
  conversationId: '',
  opportunityId: '',
};

/** Hoy en hora local como `AAAA-MM-DD` (comparable con dueDate por texto). */
function hoyLocalISO(): string {
  const ahora = new Date();
  const anio = ahora.getFullYear();
  const mes = String(ahora.getMonth() + 1).padStart(2, '0');
  const dia = String(ahora.getDate()).padStart(2, '0');
  return `${anio}-${mes}-${dia}`;
}

function esVencida(task: Task, hoy: string): boolean {
  return task.dueDate !== null && task.dueDate < hoy && task.status !== 'Completada';
}

function esHoy(task: Task, hoy: string): boolean {
  return task.dueDate === hoy && task.status !== 'Completada';
}

function formatoFecha(dueDate: string): string {
  const fecha = new Date(`${dueDate}T00:00:00`);
  if (Number.isNaN(fecha.getTime())) return dueDate;
  return new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(fecha);
}

function claseBadgePrioridad(priority: Priority): string {
  if (priority === 'Alta') return 'badge--high';
  if (priority === 'Media') return 'badge--medium';
  return 'badge--low';
}

export default function Tasks() {
  const { contacts, getContactById, showToast } = useCrm();
  const { user } = useAuth();

  const [tareas, setTareas] = useState<Task[]>([]);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);

  const [filtroEstado, setFiltroEstado] = useState<FiltroEstado>('Todas');
  const [filtroPrioridad, setFiltroPrioridad] = useState<FiltroPrioridad>('Todas');
  const [filtroFecha, setFiltroFecha] = useState<FiltroFecha>('Todas');

  const [formularioAbierto, setFormularioAbierto] = useState(false);
  const [tareaEnEdicion, setTareaEnEdicion] = useState<Task | null>(null);
  const [formulario, setFormulario] = useState<TaskFormState>(FORM_VACIO);
  const [errorTitulo, setErrorTitulo] = useState<string | null>(null);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const [completandoId, setCompletandoId] = useState<string | null>(null);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);

  const cargarTareas = useCallback(async () => {
    setCargando(true);
    setErrorCarga(null);
    try {
      const datos = await fetchTasks();
      setTareas(datos);
    } catch (error) {
      const mensaje =
        error instanceof Error ? error.message : 'No se pudieron cargar las tareas.';
      setErrorCarga(mensaje);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    if (!supabaseConfig.ok) return;
    let cancelado = false;
    (async () => {
      setCargando(true);
      setErrorCarga(null);
      try {
        const datos = await fetchTasks();
        if (!cancelado) setTareas(datos);
      } catch (error) {
        if (!cancelado) {
          setErrorCarga(
            error instanceof Error ? error.message : 'No se pudieron cargar las tareas.',
          );
        }
      } finally {
        if (!cancelado) setCargando(false);
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [user?.id]);

  const hoy = useMemo(() => hoyLocalISO(), []);

  const tareasFiltradas = useMemo(() => {
    return tareas.filter((task) => {
      if (filtroEstado !== 'Todas' && task.status !== filtroEstado) return false;
      if (filtroPrioridad !== 'Todas' && task.priority !== filtroPrioridad) return false;
      if (filtroFecha === 'Vencidas' && !esVencida(task, hoy)) return false;
      if (filtroFecha === 'Hoy' && !esHoy(task, hoy)) return false;
      return true;
    });
  }, [tareas, filtroEstado, filtroPrioridad, filtroFecha, hoy]);

  const tareasPorEstado = useMemo(() => {
    const mapa = new Map<TaskStatus, Task[]>();
    for (const estado of TASK_STATUSES) mapa.set(estado, []);
    for (const task of tareasFiltradas) {
      const lista = mapa.get(task.status);
      if (lista) lista.push(task);
      else mapa.set(task.status, [task]);
    }
    return mapa;
  }, [tareasFiltradas]);

  const cerrarFormulario = () => {
    setFormularioAbierto(false);
    setTareaEnEdicion(null);
    setFormulario(FORM_VACIO);
    setErrorTitulo(null);
    setErrorEnvio(null);
  };

  useEffect(() => {
    if (!formularioAbierto) return;
    const manejarTecla = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') cerrarFormulario();
    };
    document.addEventListener('keydown', manejarTecla);
    return () => document.removeEventListener('keydown', manejarTecla);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formularioAbierto]);

  const abrirCrear = () => {
    setTareaEnEdicion(null);
    setFormulario(FORM_VACIO);
    setErrorTitulo(null);
    setErrorEnvio(null);
    setFormularioAbierto(true);
  };

  const abrirEditar = (task: Task) => {
    setTareaEnEdicion(task);
    setFormulario({
      title: task.title,
      description: task.description,
      status: task.status,
      priority: task.priority,
      dueDate: task.dueDate ?? '',
      contactId: task.contactId ?? '',
      conversationId: task.conversationId ?? '',
      opportunityId: task.opportunityId ?? '',
    });
    setErrorTitulo(null);
    setErrorEnvio(null);
    setFormularioAbierto(true);
  };

  const manejarEnvio = async (evento: React.FormEvent<HTMLFormElement>) => {
    evento.preventDefault();

    const titulo = formulario.title.trim();
    if (!titulo) {
      setErrorTitulo('Escribe el título de la tarea.');
      return;
    }
    setErrorTitulo(null);
    setErrorEnvio(null);
    setGuardando(true);

    const datos: CreateTaskInput = {
      title: titulo,
      description: formulario.description.trim(),
      status: formulario.status,
      priority: formulario.priority,
      dueDate: formulario.dueDate === '' ? null : formulario.dueDate,
      contactId: formulario.contactId === '' ? null : formulario.contactId,
      conversationId: formulario.conversationId === '' ? null : formulario.conversationId,
      opportunityId: formulario.opportunityId === '' ? null : formulario.opportunityId,
    };

    try {
      if (tareaEnEdicion) {
        const actualizada = await updateTask(tareaEnEdicion.id, datos);
        setTareas((anterior) =>
          anterior.map((task) => (task.id === actualizada.id ? actualizada : task)),
        );
        showToast('Tarea actualizada correctamente.');
      } else {
        const creada = await createTask(datos);
        setTareas((anterior) => [...anterior, creada]);
        showToast('Tarea creada correctamente.');
      }
      cerrarFormulario();
    } catch (error) {
      const mensaje =
        error instanceof Error ? error.message : 'No se pudo guardar la tarea.';
      setErrorEnvio(mensaje);
    } finally {
      setGuardando(false);
    }
  };

  const manejarCompletar = async (task: Task) => {
    setCompletandoId(task.id);
    try {
      const actualizada = await updateTask(task.id, { status: 'Completada' });
      setTareas((anterior) =>
        anterior.map((item) => (item.id === actualizada.id ? actualizada : item)),
      );
      showToast(`"${task.title}" quedó marcada como Completada.`);
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'No se pudo completar la tarea.',
        'error',
      );
    } finally {
      setCompletandoId(null);
    }
  };

  const manejarEliminar = async (task: Task) => {
    const confirmado = window.confirm(
      `¿Eliminar la tarea "${task.title}"? Esta acción no se puede deshacer.`,
    );
    if (!confirmado) return;
    setEliminandoId(task.id);
    try {
      await deleteTask(task.id);
      setTareas((anterior) => anterior.filter((item) => item.id !== task.id));
      showToast('Tarea eliminada correctamente.');
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'No se pudo eliminar la tarea.',
        'error',
      );
    } finally {
      setEliminandoId(null);
    }
  };

  if (!supabaseConfig.ok) {
    return (
      <section className="tasks">
        <header className="tasks-header">
          <h2 className="tasks-title">Tareas</h2>
        </header>
        <div className="empty-state tasks-empty" role="status">
          <strong>Supabase no configurado en este entorno</strong>
          <p>
            Las tareas se guardan en tu nube con Supabase y este entorno no tiene la
            configuración necesaria. No se guardará nada en este navegador.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="tasks">
      <header className="tasks-header">
        <div className="tasks-header-texto">
          <h2 className="tasks-title">Tareas</h2>
          <p className="tasks-subtitle">
            Organiza pendientes, sigue lo que está en curso y cierra lo que ya hiciste.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary tasks-new-btn"
          onClick={abrirCrear}
        >
          Nueva tarea
        </button>
      </header>

      <div className="tasks-filtros" role="group" aria-label="Filtros de tareas">
        <div className="field tasks-filtro">
          <label htmlFor="tasks-filtro-estado">Estado</label>
          <select
            id="tasks-filtro-estado"
            className="select"
            value={filtroEstado}
            onChange={(evento) => setFiltroEstado(evento.target.value as FiltroEstado)}
          >
            <option value="Todas">Todos</option>
            {TASK_STATUSES.map((estado) => (
              <option key={estado} value={estado}>
                {estado}
              </option>
            ))}
          </select>
        </div>
        <div className="field tasks-filtro">
          <label htmlFor="tasks-filtro-prioridad">Prioridad</label>
          <select
            id="tasks-filtro-prioridad"
            className="select"
            value={filtroPrioridad}
            onChange={(evento) =>
              setFiltroPrioridad(evento.target.value as FiltroPrioridad)
            }
          >
            <option value="Todas">Todas</option>
            {TASK_PRIORITIES.map((prioridad) => (
              <option key={prioridad} value={prioridad}>
                {prioridad}
              </option>
            ))}
          </select>
        </div>
        <div className="field tasks-filtro">
          <label htmlFor="tasks-filtro-fecha">Fecha límite</label>
          <select
            id="tasks-filtro-fecha"
            className="select"
            value={filtroFecha}
            onChange={(evento) => setFiltroFecha(evento.target.value as FiltroFecha)}
          >
            <option value="Todas">Todas</option>
            <option value="Vencidas">Vencidas</option>
            <option value="Hoy">Vencen hoy</option>
          </select>
        </div>
      </div>

      {cargando ? (
        <p className="tasks-estado" role="status">
          Cargando tareas…
        </p>
      ) : errorCarga ? (
        <div className="tasks-error-banner" role="alert">
          <p>{errorCarga}</p>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void cargarTareas()}
          >
            Reintentar
          </button>
        </div>
      ) : tareas.length === 0 ? (
        <div className="empty-state tasks-empty" role="status">
          <strong>Aún no tienes tareas</strong>
          <p>
            Crea tu primera tarea con el botón «Nueva tarea» y aparecerá aquí según su
            estado.
          </p>
        </div>
      ) : (
        <div className="tasks-board" aria-label="Tareas agrupadas por estado">
          {TASK_STATUSES.map((estado) => {
            const lista = tareasPorEstado.get(estado) ?? [];
            return (
              <section
                key={estado}
                className="tasks-column"
                aria-label={`${estado}: ${lista.length}`}
              >
                <header className="tasks-column-head">
                  <h3 className="tasks-column-title">{estado}</h3>
                  <span
                    className="tasks-count"
                    aria-label={`${lista.length} tareas`}
                  >
                    {lista.length}
                  </span>
                </header>
                <div className="tasks-column-body">
                  {lista.length === 0 ? (
                    <p className="tasks-column-empty">
                      {tareasFiltradas.length === 0
                        ? 'Ninguna tarea coincide con los filtros.'
                        : `Sin tareas en ${estado}.`}
                    </p>
                  ) : (
                    lista.map((task) => {
                      const contacto = task.contactId
                        ? getContactById(task.contactId)
                        : undefined;
                      const vencida = esVencida(task, hoy);
                      const venceHoy = esHoy(task, hoy);
                      return (
                        <article key={task.id} className="card tasks-card">
                          <h4 className="tasks-card-title">{task.title}</h4>

                          {task.description.trim() !== '' && (
                            <p className="tasks-card-desc" title={task.description}>
                              {task.description}
                            </p>
                          )}

                          <div className="tasks-card-meta">
                            <span
                              className={`badge ${claseBadgePrioridad(task.priority)}`}
                            >
                              Prioridad {task.priority}
                            </span>
                            {task.dueDate && (
                              <span className="tasks-card-due">
                                Vence {formatoFecha(task.dueDate)}
                                {vencida && (
                                  <span className="badge badge--high tasks-due-badge">
                                    Vencida
                                  </span>
                                )}
                                {venceHoy && (
                                  <span className="badge badge--medium tasks-due-badge">
                                    Hoy
                                  </span>
                                )}
                              </span>
                            )}
                          </div>

                          {task.contactId && (
                            <p className="tasks-card-contact">
                              {contacto
                                ? `${contacto.fullName}${contacto.company ? ` · ${contacto.company}` : ''}`
                                : 'Contacto no disponible'}
                            </p>
                          )}

                          <div className="tasks-card-actions">
                            {task.status !== 'Completada' && (
                              <button
                                type="button"
                                className="btn btn-ghost tasks-complete-btn"
                                onClick={() => void manejarCompletar(task)}
                                disabled={completandoId === task.id}
                                aria-label={`Completar la tarea ${task.title}`}
                              >
                                {completandoId === task.id ? 'Completando…' : 'Completar'}
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-ghost tasks-edit-btn"
                              onClick={() => abrirEditar(task)}
                              aria-label={`Editar la tarea ${task.title}`}
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost tasks-delete-btn"
                              onClick={() => void manejarEliminar(task)}
                              disabled={eliminandoId === task.id}
                              aria-label={`Eliminar la tarea ${task.title}`}
                            >
                              {eliminandoId === task.id ? 'Eliminando…' : 'Eliminar'}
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
      )}

      {formularioAbierto && (
        <div
          className="tasks-modal-backdrop"
          onMouseDown={(evento) => {
            if (evento.target === evento.currentTarget && !guardando) cerrarFormulario();
          }}
        >
          <div
            className="card tasks-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tasks-form-title"
          >
            <header className="tasks-modal-head">
              <div>
                <h3 id="tasks-form-title" className="tasks-modal-title">
                  {tareaEnEdicion ? 'Editar tarea' : 'Nueva tarea'}
                </h3>
                <p className="tasks-modal-subtitle">
                  {tareaEnEdicion
                    ? 'Actualiza los datos y guarda los cambios.'
                    : 'Ponle un título claro y, si quieres, una fecha límite.'}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost tasks-close-btn"
                onClick={cerrarFormulario}
                aria-label="Cerrar formulario"
                disabled={guardando}
              >
                ×
              </button>
            </header>

            <form className="tasks-form" onSubmit={manejarEnvio} noValidate>
              {errorEnvio && (
                <p className="tasks-error" role="alert">
                  {errorEnvio}
                </p>
              )}

              <div className="field">
                <label htmlFor="tasks-titulo">Título *</label>
                <input
                  id="tasks-titulo"
                  className="input"
                  type="text"
                  value={formulario.title}
                  onChange={(evento) => {
                    setFormulario((anterior) => ({
                      ...anterior,
                      title: evento.target.value,
                    }));
                    if (evento.target.value.trim() !== '') setErrorTitulo(null);
                  }}
                  placeholder="Ej. Llamar a la clienta por su cotización"
                  aria-invalid={Boolean(errorTitulo)}
                  aria-describedby={errorTitulo ? 'tasks-titulo-error' : undefined}
                  autoFocus
                />
                {errorTitulo && (
                  <p id="tasks-titulo-error" className="tasks-error" role="alert">
                    {errorTitulo}
                  </p>
                )}
              </div>

              <div className="field">
                <label htmlFor="tasks-descripcion">Descripción</label>
                <textarea
                  id="tasks-descripcion"
                  className="textarea"
                  value={formulario.description}
                  onChange={(evento) =>
                    setFormulario((anterior) => ({
                      ...anterior,
                      description: evento.target.value,
                    }))
                  }
                  placeholder="Detalles o contexto importante…"
                  rows={3}
                />
              </div>

              <div className="tasks-form-grid">
                <div className="field">
                  <label htmlFor="tasks-estado">Estado</label>
                  <select
                    id="tasks-estado"
                    className="select"
                    value={formulario.status}
                    onChange={(evento) =>
                      setFormulario((anterior) => ({
                        ...anterior,
                        status: evento.target.value as TaskStatus,
                      }))
                    }
                  >
                    {TASK_STATUSES.map((estado) => (
                      <option key={estado} value={estado}>
                        {estado}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="tasks-prioridad">Prioridad</label>
                  <select
                    id="tasks-prioridad"
                    className="select"
                    value={formulario.priority}
                    onChange={(evento) =>
                      setFormulario((anterior) => ({
                        ...anterior,
                        priority: evento.target.value as Priority,
                      }))
                    }
                  >
                    {TASK_PRIORITIES.map((prioridad) => (
                      <option key={prioridad} value={prioridad}>
                        {prioridad}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="tasks-form-grid">
                <div className="field">
                  <label htmlFor="tasks-fecha">Fecha límite</label>
                  <input
                    id="tasks-fecha"
                    className="input"
                    type="date"
                    value={formulario.dueDate}
                    onChange={(evento) =>
                      setFormulario((anterior) => ({
                        ...anterior,
                        dueDate: evento.target.value,
                      }))
                    }
                  />
                </div>

                <div className="field">
                  <label htmlFor="tasks-contacto">Contacto (opcional)</label>
                  <select
                    id="tasks-contacto"
                    className="select"
                    value={formulario.contactId}
                    onChange={(evento) =>
                      setFormulario((anterior) => ({
                        ...anterior,
                        contactId: evento.target.value,
                      }))
                    }
                  >
                    <option value="">Sin contacto asociado</option>
                    {contacts.map((contacto) => (
                      <option key={contacto.id} value={contacto.id}>
                        {contacto.fullName}
                        {contacto.company ? ` · ${contacto.company}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="tasks-form-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={cerrarFormulario}
                  disabled={guardando}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" disabled={guardando}>
                  {guardando
                    ? 'Guardando…'
                    : tareaEnEdicion
                      ? 'Guardar cambios'
                      : 'Crear tarea'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
