import { useCallback, useEffect, useMemo, useState } from 'react';
import { useCrm } from '../../context/CrmContext';
import { getSupabase, supabaseConfig } from '../../lib/supabase';
import './Insights.css';

/**
 * Control Tower (Fase 3): observabilidad de las ejecuciones de agentes.
 *
 * Lee `agent_runs` con la llave publicable; las políticas RLS filtran las
 * filas al usuario con sesión, por eso no se envía ningún filtro de dueño.
 * Solo se recuperan las últimas 100 ejecuciones: las estadísticas y la
 * gráfica son honestas sobre esa ventana, no sobre todo el historial.
 */

interface AgentRun {
  id: string;
  provider: string | null;
  model: string | null;
  kind: string | null;
  status: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  latencyMs: number | null;
  errorMessage: string | null;
  createdAt: string;
}

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; runs: AgentRun[] }
  | { status: 'error'; message: string };

const RUN_COLUMNS =
  'id, provider, model, kind, status, input_tokens, output_tokens, total_tokens, latency_ms, error_message, created_at';

const KIND_LABELS: Record<string, string> = {
  chat: 'Chat',
  classify: 'Clasificación',
  draft: 'Borrador',
  summary: 'Resumen',
};

const STATUS_LABELS: Record<string, string> = {
  ok: 'Completada',
  error: 'Error',
  blocked: 'Bloqueada',
  pending_approval: 'Pendiente de aprobación',
};

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function formatInt(value: number): string {
  return new Intl.NumberFormat('es-MX').format(Math.round(value));
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('es-MX', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function dayKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDayLabel(key: string): string {
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
  return new Intl.DateTimeFormat('es-MX', { day: '2-digit', month: 'short' }).format(date);
}

function kindLabel(kind: string | null): string {
  if (!kind) return '—';
  return KIND_LABELS[kind] ?? kind;
}

function statusLabel(status: string | null): string {
  if (!status) return '—';
  return STATUS_LABELS[status] ?? status;
}

function statusBadgeClass(status: string | null): string {
  switch (status) {
    case 'ok':
      return 'badge badge--resolved insights-badge';
    case 'error':
      return 'badge badge--lost insights-badge';
    case 'blocked':
      return 'badge badge--high insights-badge';
    case 'pending_approval':
      return 'badge badge--pending insights-badge';
    default:
      return 'badge insights-badge';
  }
}

function rowTokens(run: AgentRun): string {
  if (run.totalTokens !== null) return formatInt(run.totalTokens);
  if (run.inputTokens !== null || run.outputTokens !== null) {
    return formatInt((run.inputTokens ?? 0) + (run.outputTokens ?? 0));
  }
  return '—';
}

export default function Insights() {
  const { showToast } = useCrm();
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  const loadRuns = useCallback(async () => {
    if (!supabaseConfig.ok) return;
    setState({ status: 'loading' });
    try {
      const { data, error } = await getSupabase()
        .from('agent_runs')
        .select(RUN_COLUMNS)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;

      const runs: AgentRun[] = (data ?? []).map((row: Record<string, unknown>) => ({
        id: String(row.id),
        provider: typeof row.provider === 'string' ? row.provider : null,
        model: typeof row.model === 'string' ? row.model : null,
        kind: typeof row.kind === 'string' ? row.kind : null,
        status: typeof row.status === 'string' ? row.status : null,
        inputTokens: toNullableNumber(row.input_tokens),
        outputTokens: toNullableNumber(row.output_tokens),
        totalTokens: toNullableNumber(row.total_tokens),
        latencyMs: toNullableNumber(row.latency_ms),
        errorMessage: typeof row.error_message === 'string' ? row.error_message : null,
        createdAt: typeof row.created_at === 'string' ? row.created_at : '',
      }));
      setState({ status: 'ready', runs });
    } catch (error) {
      console.error('No se pudieron cargar las ejecuciones de agentes:', error);
      const message =
        error instanceof Error && error.message
          ? error.message
          : 'No se pudieron cargar las ejecuciones de agentes.';
      setState({ status: 'error', message });
    }
  }, []);

  useEffect(() => {
    if (!supabaseConfig.ok) return;
    void loadRuns();
  }, [loadRuns]);

  const runs = state.status === 'ready' ? state.runs : [];

  const stats = useMemo(() => {
    const ok = runs.filter((run) => run.status === 'ok').length;
    const errors = runs.filter((run) => run.status === 'error').length;
    const blocked = runs.filter((run) => run.status === 'blocked').length;
    const pending = runs.filter((run) => run.status === 'pending_approval').length;

    let inputTokens = 0;
    let outputTokens = 0;
    let totalTokens = 0;
    let hasTokenData = false;
    for (const run of runs) {
      if (run.inputTokens !== null) {
        inputTokens += run.inputTokens;
        hasTokenData = true;
      }
      if (run.outputTokens !== null) {
        outputTokens += run.outputTokens;
        hasTokenData = true;
      }
      if (run.totalTokens !== null) {
        totalTokens += run.totalTokens;
        hasTokenData = true;
      } else if (run.inputTokens !== null || run.outputTokens !== null) {
        totalTokens += (run.inputTokens ?? 0) + (run.outputTokens ?? 0);
      }
    }

    const latencies = runs
      .map((run) => run.latencyMs)
      .filter((value): value is number => value !== null);
    const avgLatency =
      latencies.length > 0
        ? latencies.reduce((sum, value) => sum + value, 0) / latencies.length
        : null;

    return { total: runs.length, ok, errors, blocked, pending, inputTokens, outputTokens, totalTokens, hasTokenData, avgLatency };
  }, [runs]);

  const dailyCounts = useMemo(() => {
    const days: { key: string; label: string; count: number }[] = [];
    const today = new Date();
    for (let offset = 13; offset >= 0; offset -= 1) {
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
      const key = dayKey(date);
      days.push({ key, label: formatDayLabel(key), count: 0 });
    }
    const byDay = new Map(days.map((day) => [day.key, day]));
    for (const run of runs) {
      const date = new Date(run.createdAt);
      if (Number.isNaN(date.getTime())) continue;
      const entry = byDay.get(dayKey(date));
      if (entry) entry.count += 1;
    }
    return days;
  }, [runs]);

  const chartMax = useMemo(
    () => dailyCounts.reduce((max, day) => Math.max(max, day.count), 0),
    [dailyCounts],
  );

  if (!supabaseConfig.ok) {
    return (
      <section className="insights" aria-label="Control Tower de agentes">
        <header className="insights-header">
          <h2 className="insights-title">Control Tower</h2>
          <p className="insights-subtitle">
            Ejecuciones, tokens y latencia de los agentes IA de tu cuenta.
          </p>
        </header>
        <div className="empty-state insights-empty" role="status">
          <strong>Supabase no configurado en este entorno</strong>
          <p>
            La Control Tower lee las ejecuciones guardadas en tu nube con Supabase y este entorno
            no tiene la configuración necesaria (
            {supabaseConfig.missing.length > 0
              ? `faltan: ${supabaseConfig.missing.join(', ')}`
              : 'configuración inválida'}
            ). No se mostrarán datos inventados.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="insights" aria-label="Control Tower de agentes">
      <header className="insights-header">
        <div>
          <h2 className="insights-title">Control Tower</h2>
          <p className="insights-subtitle">
            Ejecuciones, tokens y latencia de los agentes IA de tu cuenta.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={state.status === 'loading'}
          onClick={() => {
            void loadRuns().then(() => showToast('Historial de agentes actualizado.'));
          }}
        >
          {state.status === 'loading' ? 'Cargando…' : 'Actualizar'}
        </button>
      </header>

      {state.status === 'loading' && (
        <div className="empty-state insights-empty" role="status">
          <strong>Cargando ejecuciones…</strong>
          <p>Estamos leyendo el historial reciente de agentes en tu cuenta.</p>
        </div>
      )}

      {state.status === 'error' && (
        <div className="empty-state insights-empty" role="status">
          <strong>No se pudo cargar el historial</strong>
          <p>{state.message}</p>
          <p>
            Revisa tu conexión e inténtalo de nuevo. Si la tabla aún no existe en tu nube, aplica
            la migración de agentes (agent_runs) en Supabase.
          </p>
          <button type="button" className="btn btn-primary btn-sm insights-retry" onClick={() => void loadRuns()}>
            Reintentar
          </button>
        </div>
      )}

      {state.status === 'ready' && runs.length === 0 && (
        <div className="empty-state insights-empty" role="status">
          <strong>Sin ejecuciones registradas todavía</strong>
          <p>
            Aquí aparecerán las ejecuciones cuando uses el copiloto con la Edge Function de agentes
            desplegada: cada chat, clasificación, borrador o resumen ejecutado en el servidor deja
            una fila en este historial.
          </p>
          <p>
            Mientras tanto, los borradores locales de Conversaciones no generan filas porque no
            llaman a ningún modelo.
          </p>
        </div>
      )}

      {state.status === 'ready' && runs.length > 0 && (
        <>
          <p className="insights-note" role="note">
            Resumen sobre las últimas {runs.length} ejecuciones recuperadas (máximo 100). El costo
            no se calcula: no hay lista de precios configurada.
          </p>

          <div className="insights-cards" aria-label="Resumen de ejecuciones">
            <div className="card insights-card">
              <span className="insights-card-label">Ejecuciones</span>
              <strong className="insights-card-value num">{formatInt(stats.total)}</strong>
              <span className="insights-card-detail">
                {formatInt(stats.ok)} completadas · {formatInt(stats.errors)} con error
                {stats.blocked > 0 ? ` · ${formatInt(stats.blocked)} bloqueadas` : ''}
                {stats.pending > 0 ? ` · ${formatInt(stats.pending)} pendientes` : ''}
              </span>
            </div>
            <div className="card insights-card">
              <span className="insights-card-label">Tokens totales</span>
              <strong className="insights-card-value num">
                {stats.hasTokenData ? formatInt(stats.totalTokens) : '—'}
              </strong>
              <span className="insights-card-detail num">
                Entrada {stats.hasTokenData ? formatInt(stats.inputTokens) : '—'} · Salida{' '}
                {stats.hasTokenData ? formatInt(stats.outputTokens) : '—'}
              </span>
            </div>
            <div className="card insights-card">
              <span className="insights-card-label">Latencia promedio</span>
              <strong className="insights-card-value num">
                {stats.avgLatency !== null ? `${formatInt(stats.avgLatency)} ms` : '—'}
              </strong>
              <span className="insights-card-detail">Solo ejecuciones con latencia registrada.</span>
            </div>
            <div className="card insights-card">
              <span className="insights-card-label">Gasto estimado</span>
              <strong className="insights-card-value insights-card-value--text">
                Costo no disponible
              </strong>
              <span className="insights-card-detail">
                Sin lista de precios configurada; no se inventan tarifas.
              </span>
            </div>
          </div>

          <div className="card insights-chart-card">
            <h3 className="insights-section-title">Ejecuciones por día (últimos 14 días)</h3>
            <div className="insights-chart" role="img" aria-label="Gráfica de ejecuciones por día de los últimos 14 días">
              {dailyCounts.map((day) => {
                const heightPercent = chartMax > 0 ? Math.max((day.count / chartMax) * 100, day.count > 0 ? 4 : 0) : 0;
                return (
                  <div key={day.key} className="insights-chart-column" title={`${day.label}: ${day.count} ejecuciones`}>
                    <span className="insights-chart-count num">{day.count > 0 ? day.count : ''}</span>
                    <div className="insights-chart-track">
                      <div className="insights-chart-bar" style={{ height: `${heightPercent}%` }} />
                    </div>
                    <span className="insights-chart-label">{day.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card insights-table-card">
            <h3 className="insights-section-title">Historial reciente</h3>
            <div className="table-wrap insights-table-wrap">
              <table className="table insights-table">
                <thead>
                  <tr>
                    <th scope="col">Fecha</th>
                    <th scope="col">Proveedor</th>
                    <th scope="col">Modelo</th>
                    <th scope="col">Tipo</th>
                    <th scope="col">Estado</th>
                    <th scope="col">Tokens</th>
                    <th scope="col">Latencia</th>
                    <th scope="col">Error</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((run) => (
                    <tr key={run.id}>
                      <td className="num">{formatDateTime(run.createdAt)}</td>
                      <td>{run.provider ?? '—'}</td>
                      <td>{run.model ?? '—'}</td>
                      <td>{kindLabel(run.kind)}</td>
                      <td>
                        <span className={statusBadgeClass(run.status)} title={run.status ?? undefined}>
                          {statusLabel(run.status)}
                        </span>
                      </td>
                      <td className="num">{rowTokens(run)}</td>
                      <td className="num">{run.latencyMs !== null ? `${formatInt(run.latencyMs)} ms` : '—'}</td>
                      <td>
                        {run.errorMessage ? (
                          <span className="insights-error" title={run.errorMessage}>
                            {run.errorMessage}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
