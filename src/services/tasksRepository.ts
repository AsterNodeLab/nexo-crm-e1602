import { getSupabase } from '../lib/supabase';
import type { Priority } from '../types';

/**
 * Acceso a las tareas del usuario en Supabase (tabla `public.tasks`).
 *
 * - Es el ÚNICO lugar donde se traduce snake_case (BD) ↔ camelCase (app) para
 *   tareas, siguiendo el mismo patrón que `crmRepository.ts`.
 * - Nunca se envía `owner_id`: la BD lo llena con `auth.uid()` y las políticas
 *   RLS garantizan que cada usuario solo lea y escriba sus propias filas.
 * - Los errores se relanzan con mensajes legibles en español; nunca se filtra
 *   el mensaje crudo de Postgres/PostgREST al usuario.
 */

export type TaskStatus = 'Pendiente' | 'En progreso' | 'Completada';

export const TASK_STATUSES: readonly TaskStatus[] = [
  'Pendiente',
  'En progreso',
  'Completada',
];

export const TASK_PRIORITIES: readonly Priority[] = ['Baja', 'Media', 'Alta'];

export interface Task {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: Priority;
  /** Fecha límite en formato `AAAA-MM-DD` (columna `date`), o null si no tiene. */
  dueDate: string | null;
  contactId: string | null;
  conversationId: string | null;
  opportunityId: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Datos para crear una tarea (sin id ni marcas de tiempo: los pone la BD). */
export type CreateTaskInput = Omit<Task, 'id' | 'createdAt' | 'updatedAt'>;

/** Cambios parciales para editar una tarea. */
export type TaskPatch = Partial<CreateTaskInput>;

// ---------------------------------------------------------------------------
// Fila de la base de datos
// ---------------------------------------------------------------------------

interface TaskRow {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  due_date: string | null;
  contact_id: string | null;
  conversation_id: string | null;
  opportunity_id: string | null;
  created_at: string;
  updated_at: string;
}

const TASK_COLUMNS =
  'id, title, description, status, priority, due_date, contact_id, conversation_id, opportunity_id, created_at, updated_at';

/** Límite por petición de PostgREST en Supabase (max rows por defecto: 1000). */
const PAGE_SIZE = 1000;

// ---------------------------------------------------------------------------
// Errores (mismo enfoque que crmRepository.describeCloudError)
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function errorCode(error: unknown): string {
  return isRecord(error) && typeof error.code === 'string' ? error.code : '';
}

function isNetworkFailure(error: unknown): boolean {
  if (!isRecord(error)) return false;
  const text = `${String(error.message ?? '')} ${String(error.details ?? '')}`.toLowerCase();
  return (
    text.includes('failed to fetch') ||
    text.includes('networkerror') ||
    text.includes('load failed') ||
    text.includes('network request failed')
  );
}

/** Mensaje en español para un fallo de lectura/escritura de tareas en Supabase. */
function describeTaskError(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message === TASK_NOT_FOUND_MESSAGE) {
    return error.message;
  }
  if (isNetworkFailure(error)) {
    return 'No hay conexión con la nube. Revisa tu internet e inténtalo de nuevo.';
  }
  switch (errorCode(error)) {
    case '23503':
      return 'El contacto, la conversación o la oportunidad asociada ya no existe en la nube.';
    case '23514':
      return 'Algún dato no cumple las reglas de la base de datos. Revisa el título, el estado o la prioridad.';
    case '23502':
    case '42501':
      return 'Tu sesión no tiene permiso para guardar esta tarea. Cierra sesión y vuelve a entrar.';
    case 'PGRST301':
    case 'PGRST303':
      return 'Tu sesión expiró. Cierra sesión y vuelve a entrar.';
    case 'PGRST116':
      return TASK_NOT_FOUND_MESSAGE;
    case '42P01':
    case 'PGRST205':
      return 'La base de datos todavía no tiene la tabla de tareas. Revisa que la migración de tareas esté aplicada.';
    default:
      return fallback;
  }
}

const TASK_NOT_FOUND_MESSAGE =
  'La tarea ya no existe en la nube o no tienes permiso para modificarla.';

// ---------------------------------------------------------------------------
// Conversión snake_case ↔ camelCase
// ---------------------------------------------------------------------------

function toIsoString(value: string | null | undefined, fallback: string): string {
  if (!value) return fallback;
  const time = Date.parse(value);
  return Number.isNaN(time) ? fallback : new Date(time).toISOString();
}

function toDueDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  // La columna `date` llega como `AAAA-MM-DD`; si llega vacía se trata como sin fecha.
  return trimmed === '' ? null : trimmed;
}

function taskFromRow(row: TaskRow): Task {
  const now = new Date().toISOString();
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    status: row.status as TaskStatus,
    priority: row.priority as Priority,
    dueDate: toDueDate(row.due_date),
    contactId: row.contact_id ?? null,
    conversationId: row.conversation_id ?? null,
    opportunityId: row.opportunity_id ?? null,
    createdAt: toIsoString(row.created_at, now),
    updatedAt: toIsoString(row.updated_at, now),
  };
}

function taskToFields(input: CreateTaskInput) {
  return {
    title: input.title.trim(),
    description: input.description ?? '',
    status: input.status,
    priority: input.priority,
    due_date: toDueDate(input.dueDate),
    contact_id: input.contactId ?? null,
    conversation_id: input.conversationId ?? null,
    opportunity_id: input.opportunityId ?? null,
  };
}

function taskPatchToRow(patch: TaskPatch): Partial<TaskRow> {
  const row: Partial<TaskRow> = {};
  if (patch.title !== undefined) row.title = patch.title.trim();
  if (patch.description !== undefined) row.description = patch.description ?? '';
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.priority !== undefined) row.priority = patch.priority;
  if (patch.dueDate !== undefined) row.due_date = toDueDate(patch.dueDate);
  if (patch.contactId !== undefined) row.contact_id = patch.contactId ?? null;
  if (patch.conversationId !== undefined) row.conversation_id = patch.conversationId ?? null;
  if (patch.opportunityId !== undefined) row.opportunity_id = patch.opportunityId ?? null;
  return row;
}

function validateTitle(title: string): void {
  if (title.trim() === '') {
    throw new Error('El título de la tarea es obligatorio.');
  }
}

// ---------------------------------------------------------------------------
// Lectura
// ---------------------------------------------------------------------------

/** Trae todas las tareas del usuario con sesión iniciada (RLS filtra por dueño). */
export async function fetchTasks(): Promise<Task[]> {
  const client = getSupabase();
  const rows: TaskRow[] = [];
  try {
    for (let from = 0; ; from += PAGE_SIZE) {
      const { data, error } = await client
        .from('tasks')
        .select(TASK_COLUMNS)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, from + PAGE_SIZE - 1);
      if (error) throw error;
      const page = (data ?? []) as unknown as TaskRow[];
      rows.push(...page);
      if (page.length < PAGE_SIZE) break;
    }
  } catch (error) {
    throw new Error(describeTaskError(error, 'No se pudieron cargar las tareas. Inténtalo de nuevo.'));
  }
  return rows.map(taskFromRow);
}

// ---------------------------------------------------------------------------
// Escritura
// ---------------------------------------------------------------------------

/** Crea una tarea y devuelve la fila ya guardada (con id y marcas de la BD). */
export async function createTask(input: CreateTaskInput): Promise<Task> {
  validateTitle(input.title);
  try {
    const { data, error } = await getSupabase()
      .from('tasks')
      .insert(taskToFields(input))
      .select(TASK_COLUMNS)
      .single();
    if (error) throw error;
    return taskFromRow(data as unknown as TaskRow);
  } catch (error) {
    throw new Error(describeTaskError(error, 'No se pudo crear la tarea. Inténtalo de nuevo.'));
  }
}

/** Actualiza los campos indicados de una tarea y devuelve la fila guardada. */
export async function updateTask(id: string, patch: TaskPatch): Promise<Task> {
  if (patch.title !== undefined) validateTitle(patch.title);
  const fields = taskPatchToRow(patch);
  if (Object.keys(fields).length === 0) {
    throw new Error('No hay cambios para guardar en la tarea.');
  }
  try {
    const { data, error } = await getSupabase()
      .from('tasks')
      .update(fields)
      .eq('id', id)
      .select(TASK_COLUMNS)
      .single();
    if (error) throw error;
    return taskFromRow(data as unknown as TaskRow);
  } catch (error) {
    throw new Error(
      describeTaskError(error, 'No se pudo guardar la tarea. Inténtalo de nuevo.'),
    );
  }
}

/** Borra una tarea del usuario. Falla si ya no existe o no es suya (RLS). */
export async function deleteTask(id: string): Promise<void> {
  try {
    const { data, error } = await getSupabase()
      .from('tasks')
      .delete()
      .eq('id', id)
      .select('id');
    if (error) throw error;
    if (!data || data.length === 0) throw new Error(TASK_NOT_FOUND_MESSAGE);
  } catch (error) {
    throw new Error(describeTaskError(error, 'No se pudo eliminar la tarea. Inténtalo de nuevo.'));
  }
}
