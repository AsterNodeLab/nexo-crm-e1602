import { useEffect, useRef, useState } from 'react';
import { supabaseConfig } from '../lib/supabase';
import { useAuth } from '../context/authContext';

/**
 * Tiempo real del CRM con Supabase Realtime (`postgres_changes`).
 *
 * Flujo, paso a paso:
 * 1. Suscripción: si hay Supabase configurado y un usuario con sesión,
 *    abrimos UN canal y nos suscribimos a los cambios de las tablas del
 *    CRM filtrados por `owner_id` (cada fila guarda el id de su dueño),
 *    para escuchar solo los datos de la persona con sesión iniciada.
 * 2. Evento: cada INSERT / UPDATE / DELETE que pasa ese filtro llega
 *    a nuestro manejador. Puede haber muchos casi a la vez (por ejemplo,
 *    al guardar una conversación llegan varios cambios seguidos).
 * 3. Debounce (agrupación): en vez de avisar al instante por cada evento,
 *    reiniciamos un temporizador de ~400 ms. Solo cuando deja de llegar
 *    actividad llamamos UNA vez a `onRemoteChange`.
 * 4. Recarga: el componente que usa el hook decide qué hacer con ese
 *    aviso (normalmente, volver a cargar los datos desde la nube).
 *    Este hook NO recarga nada por sí mismo: no conoce el estado del CRM.
 *
 * Si Supabase no está configurado o no hay sesión, el hook es un
 * no-op honesto: no se suscribe a nada y `connected` queda en false.
 *
 * Nota de alcance: `postgres_changes` necesita que la tabla esté en la
 * publicación `supabase_realtime` del proyecto. Si eso no está aplicado
 * en la base de datos, el canal puede conectarse pero nunca recibirá
 * eventos; eso se configura en el servidor (migración), no en este hook.
 */

const TABLAS_DEL_CRM = ['contacts', 'conversations', 'messages', 'opportunities'] as const;
const EVENTOS = ['INSERT', 'UPDATE', 'DELETE'] as const;
const DEBOUNCE_MS = 400;

export interface UseCrmRealtimeResult {
  /** true solo cuando Supabase confirma la suscripción (`SUBSCRIBED`). */
  connected: boolean;
}

/**
 * Escucha los cambios remotos de las tablas del CRM del usuario actual
 * y avisa a `onRemoteChange`, agrupando las ráfagas con debounce.
 *
 * @param onRemoteChange se llama una vez por ráfaga de cambios; ahí el
 *   componente debe recargar/refrescar sus datos.
 * @param onStatusChange opcional: recibe `connected` cada vez que cambia.
 */
export function useCrmRealtime(
  onRemoteChange: () => void,
  onStatusChange?: (connected: boolean) => void,
): UseCrmRealtimeResult {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [connected, setConnected] = useState(false);

  // El callback del componente puede cambiar en cada render (una función
  // inline nueva). Lo guardamos en una "referencia espejo" y el efecto de
  // suscripción lee siempre la versión más reciente, sin tener que
  // recrear el canal cada vez que el componente se vuelve a dibujar.
  const onRemoteChangeRef = useRef(onRemoteChange);
  onRemoteChangeRef.current = onRemoteChange;
  const onStatusChangeRef = useRef(onStatusChange);
  onStatusChangeRef.current = onStatusChange;

  useEffect(() => {
    // Sin configuración o sin sesión no hay nada que escuchar: no-op.
    if (!supabaseConfig.ok || !userId) {
      setConnected(false);
      onStatusChangeRef.current?.(false);
      return undefined;
    }

    const supabase = supabaseConfig.client;
    let temporizador: ReturnType<typeof setTimeout> | null = null;

    // Paso 2 + 3: al llegar un evento no avisamos al instante; reiniciamos
    // el temporizador para agrupar la ráfaga en una sola llamada (paso 4).
    function agendarAviso() {
      if (temporizador) clearTimeout(temporizador);
      temporizador = setTimeout(() => {
        temporizador = null;
        onRemoteChangeRef.current();
      }, DEBOUNCE_MS);
    }

    function marcarConnected(valor: boolean) {
      setConnected(valor);
      onStatusChangeRef.current?.(valor);
    }

    // Paso 1: crear el canal con un nombre único (usuario + sufijo) para
    // que dos montajes no choquen, y suscribirnos a cada tabla/evento.
    // El filtro `owner_id=eq.<id>` limita los eventos a las filas del
    // usuario actual (las 4 tablas del CRM tienen columna owner_id).
    const sufijoUnico = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const channel = supabase.channel(`nexo-crm-${userId}-${sufijoUnico}`);

    for (const tabla of TABLAS_DEL_CRM) {
      for (const evento of EVENTOS) {
        channel.on(
          'postgres_changes',
          {
            event: evento,
            schema: 'public',
            table: tabla,
            filter: `owner_id=eq.${userId}`,
          },
          agendarAviso,
        );
      }
    }

    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        marcarConnected(true);
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        marcarConnected(false);
      }
    });

    // Limpieza: al desmontar el componente o al cambiar de usuario,
    // cancelamos cualquier aviso pendiente y cerramos el canal.
    return () => {
      if (temporizador) clearTimeout(temporizador);
      void supabase.removeChannel(channel);
      marcarConnected(false);
    };
  }, [userId]);

  return { connected };
}
