import type { Conversation } from '../types';

/**
 * Clasificación de conversaciones por reglas (palabras clave).
 *
 * Honesto por diseño: NO usa IA externa ni modelos de lenguaje. Es un
 * sistema de reglas simple y explicable: cada categoría suma un punto por
 * cada grupo de palabras clave distinto que aparece, gana la dominante y
 * los `motivos` dicen qué se encontró. Si no hay señales claras, devuelve
 * una categoría de respaldo con confianza «baja» en vez de inventar.
 *
 * Multi-etiqueta simple: se elige UNA categoría dominante. Para desempatar
 * se usa el orden Quejas > Facturación > Soporte > Ventas > Información
 * general (lo más urgente de atender va primero).
 *
 * Urgencia: las frases fuertes («urgente», «asap», «de inmediato»…) pueden
 * volver la categoría «Urgencias» cuando pesan tanto o más que la dominante;
 * el «ya» suelto y la prioridad Alta de la conversación solo suben un nivel
 * la confianza, sin cambiar la categoría.
 */

export type CategoriaConversacion =
  | 'Ventas'
  | 'Soporte'
  | 'Facturación'
  | 'Quejas'
  | 'Información general'
  | 'Urgencias'
  | 'Otros';

export type NivelConfianza = 'alta' | 'media' | 'baja';

export interface ClasificacionConversacion {
  categoria: CategoriaConversacion;
  confianza: NivelConfianza;
  motivos: string[];
}

type CategoriaConPatrones = Extract<CategoriaConversacion, 'Ventas' | 'Soporte' | 'Facturación' | 'Quejas' | 'Información general'>;

interface GrupoPatron {
  categoria: CategoriaConPatrones;
  etiqueta: string;
  /** Términos ya normalizados (minúsculas, sin acentos). */
  terminos: string[];
}

// Cada grupo vale 1 punto si cualquiera de sus términos aparece. Agrupar por
// intención (no por palabra suelta) evita que repetir «precio precio precio»
// infle el puntaje.
const PATRONES: readonly GrupoPatron[] = [
  // Ventas
  { categoria: 'Ventas', etiqueta: 'Pide una cotización', terminos: ['cotiz'] },
  { categoria: 'Ventas', etiqueta: 'Pregunta por el precio o costo', terminos: ['precio', 'cuesta', 'cuanto vale'] },
  { categoria: 'Ventas', etiqueta: 'Pide un presupuesto', terminos: ['presupuesto'] },
  { categoria: 'Ventas', etiqueta: 'Muestra intención de compra o contratación', terminos: ['comprar', 'compra', 'adquirir', 'contratar'] },
  { categoria: 'Ventas', etiqueta: 'Pregunta por ofertas, descuentos o promociones', terminos: ['oferta', 'descuento', 'promocion'] },
  { categoria: 'Ventas', etiqueta: 'Menciona un paquete', terminos: ['paquete'] },
  { categoria: 'Ventas', etiqueta: 'Muestra interés en vender o contratar', terminos: ['me interesa', 'quiero contratar', 'vender', 'venta de'] },
  // Facturación
  { categoria: 'Facturación', etiqueta: 'Menciona facturación', terminos: ['factura'] },
  { categoria: 'Facturación', etiqueta: 'Menciona un pago', terminos: ['pago', 'pagar'] },
  { categoria: 'Facturación', etiqueta: 'Menciona un cobro', terminos: ['cobro', 'cobrar'] },
  { categoria: 'Facturación', etiqueta: 'Menciona un recibo o comprobante', terminos: ['recibo', 'comprobante'] },
  { categoria: 'Facturación', etiqueta: 'Pide datos fiscales o método de pago', terminos: ['datos fiscales', 'datos de facturacion', 'metodo de pago', 'forma de pago'] },
  // Quejas
  { categoria: 'Quejas', etiqueta: 'Expresa una queja', terminos: ['queja'] },
  { categoria: 'Quejas', etiqueta: 'Hace un reclamo', terminos: ['reclam'] },
  { categoria: 'Quejas', etiqueta: 'Muestra molestia o enojo', terminos: ['molest', 'enojad', 'irritad'] },
  { categoria: 'Quejas', etiqueta: 'Califica el servicio como muy malo', terminos: ['pesimo', 'terrible', 'inaceptable', 'horrible'] },
  { categoria: 'Quejas', etiqueta: 'Se declara insatisfecho, decepcionado o frustrado', terminos: ['insatisfech', 'decepcion', 'frustrad'] },
  { categoria: 'Quejas', etiqueta: 'Critica la atención o los tiempos de respuesta', terminos: ['mal servicio', 'nunca responden', 'nunca me respond', 'tardan mucho', 'mucho tiempo esperando'] },
  // Soporte
  { categoria: 'Soporte', etiqueta: 'Reporta que algo no funciona', terminos: ['no funciona', 'no anda', 'funciona mal', 'dejo de funcionar', 'dejo de andar'] },
  { categoria: 'Soporte', etiqueta: 'Reporta una falla', terminos: ['falla', 'fallo'] },
  { categoria: 'Soporte', etiqueta: 'Menciona un error', terminos: ['error'] },
  { categoria: 'Soporte', etiqueta: 'Menciona un problema', terminos: ['problema'] },
  { categoria: 'Soporte', etiqueta: 'Reporta algo roto o caído', terminos: ['roto', 'se rompio', 'no sirve', 'se cayo'] },
  { categoria: 'Soporte', etiqueta: 'No puede acceder o está bloqueado', terminos: ['no puedo ingresar', 'no puedo acceder', 'no puedo entrar', 'bloquead'] },
  { categoria: 'Soporte', etiqueta: 'Pide soporte o ayuda técnica', terminos: ['soporte tecnico', 'ayuda tecnica'] },
  // Información general
  { categoria: 'Información general', etiqueta: 'Pregunta por horarios', terminos: ['horario'] },
  { categoria: 'Información general', etiqueta: 'Pregunta por ubicación o dirección', terminos: ['ubicacion', 'donde estan', 'donde queda', 'direccion'] },
  { categoria: 'Información general', etiqueta: 'Pregunta cómo funciona o qué ofrecen', terminos: ['como funciona', 'que hacen', 'que servicios', 'que ofrecen'] },
  { categoria: 'Información general', etiqueta: 'Pregunta por requisitos o por saber algo', terminos: ['requisitos', 'que necesito', 'necesito saber'] },
  { categoria: 'Información general', etiqueta: 'Pide información', terminos: ['informacion'] },
  { categoria: 'Información general', etiqueta: 'Pregunta por datos de contacto', terminos: ['telefono', 'correo de contacto', 'numero de telefono'] },
  { categoria: 'Información general', etiqueta: 'Pregunta por tiempos', terminos: ['cuanto tardan', 'cuanto tiempo', 'tiempo de entrega', 'cuando entregan'] },
];

/** Orden de desempate entre categorías con el mismo puntaje. */
const ORDEN_DESEMPATE: readonly CategoriaConPatrones[] = [
  'Quejas',
  'Facturación',
  'Soporte',
  'Ventas',
  'Información general',
];

const TERMINOS_URGENCIA_FUERTE: readonly string[] = [
  'urgente',
  'urgencia',
  'asap',
  'de inmediato',
  'inmediatamente',
  'lo antes posible',
  'ahora mismo',
  'ya mismo',
  'con urgencia',
];

/** Minúsculas, sin acentos y espacios colapsados, para comparar texto. */
function normalizeText(value: string): string {
  const withoutMarks = value
    .normalize('NFD')
    .split('')
    .filter((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      return code < 0x0300 || code > 0x036f;
    })
    .join('');
  return withoutMarks.toLowerCase().trim().replace(/\s+/g, ' ');
}

function subirUnNivel(confianza: NivelConfianza): NivelConfianza {
  if (confianza === 'baja') return 'media';
  if (confianza === 'media') return 'alta';
  return 'alta';
}

// `ya` como palabra suelta (no dentro de «playa», «mayo»…).
const YA_RE = /\bya\b/;

interface ContextoClasificacion {
  contactoNombre?: string;
  prioridadAlta?: boolean;
}

function clasificar(textoCrudo: string, contexto: ContextoClasificacion): ClasificacionConversacion {
  const norm = normalizeText(textoCrudo ?? '');

  if (!norm) {
    const quien = contexto.contactoNombre?.trim()
      ? ` de ${contexto.contactoNombre.trim()}`
      : '';
    return {
      categoria: 'Información general',
      confianza: 'baja',
      motivos: [
        `Sin texto suficiente${quien} para clasificar; se deja como «Información general» con confianza baja.`,
      ],
    };
  }

  const puntaje = new Map<CategoriaConPatrones, number>();
  const motivosPorCategoria = new Map<CategoriaConPatrones, string[]>();
  for (const patron of PATRONES) {
    if (patron.terminos.some((termino) => norm.includes(termino))) {
      puntaje.set(patron.categoria, (puntaje.get(patron.categoria) ?? 0) + 1);
      const lista = motivosPorCategoria.get(patron.categoria) ?? [];
      lista.push(patron.etiqueta);
      motivosPorCategoria.set(patron.categoria, lista);
    }
  }

  const ordenadas = [...puntaje.entries()].sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return ORDEN_DESEMPATE.indexOf(a[0]) - ORDEN_DESEMPATE.indexOf(b[0]);
  });
  const [ganadora, puntosGanador] = ordenadas[0] ?? [undefined, 0];
  const segundoPuntaje = ordenadas[1]?.[1] ?? 0;

  const urgenciasFuertes = TERMINOS_URGENCIA_FUERTE.filter((termino) => norm.includes(termino));
  const urgenciaDebil = YA_RE.test(norm);

  const motivosUrgencia: string[] = [];
  if (urgenciasFuertes.length > 0) {
    motivosUrgencia.push(`Expresa urgencia («${urgenciasFuertes.slice(0, 3).join('», «')}»)`);
  } else if (urgenciaDebil) {
    motivosUrgencia.push('Expresa urgencia («ya»)');
  }
  if (contexto.prioridadAlta) {
    motivosUrgencia.push('La conversación está marcada con prioridad Alta');
  }

  // Sin ninguna señal de categoría: respaldo honesto, nunca inventar.
  if (!ganadora) {
    if (urgenciasFuertes.length > 0) {
      return {
        categoria: 'Urgencias',
        confianza: urgenciasFuertes.length >= 2 ? 'alta' : 'media',
        motivos: [...motivosUrgencia, 'Sin señales de otra categoría; se clasifica como «Urgencias» por la urgencia expresada.'],
      };
    }
    return {
      categoria: 'Otros',
      confianza: 'baja',
      motivos: [
        'Sin palabras clave claras para clasificar; se deja como «Otros» con confianza baja.',
        ...motivosUrgencia,
      ],
    };
  }

  let confianza: NivelConfianza;
  if (puntosGanador >= 3 || (puntosGanador >= 2 && puntosGanador - segundoPuntaje >= 2)) {
    confianza = 'alta';
  } else if (puntosGanador >= 2) {
    confianza = 'media';
  } else if (segundoPuntaje === 0) {
    confianza = 'media';
  } else {
    confianza = 'baja';
  }

  // Urgencia fuerte tan presente como la categoría dominante: manda Urgencias.
  if (urgenciasFuertes.length > 0 && urgenciasFuertes.length >= puntosGanador) {
    const motivos = [
      ...(motivosPorCategoria.get(ganadora) ?? []),
      ...motivosUrgencia,
      `La urgencia pesa tanto como la categoría «${ganadora}»; se clasifica como «Urgencias».`,
    ];
    return {
      categoria: 'Urgencias',
      confianza: urgenciasFuertes.length >= 2 || contexto.prioridadAlta ? 'alta' : 'media',
      motivos: motivos.slice(0, 6),
    };
  }

  // Urgencia débil, urgencia fuerte menor o prioridad Alta: suben un nivel.
  if (urgenciaDebil || urgenciasFuertes.length > 0 || contexto.prioridadAlta) {
    confianza = subirUnNivel(confianza);
  }

  const motivos = [...(motivosPorCategoria.get(ganadora) ?? [])];
  const segunda = ordenadas[1]?.[0];
  if (segunda && (ordenadas[1][1] ?? 0) > 0) {
    motivos.push(`También hay señales de «${segunda}»`);
  }
  motivos.push(...motivosUrgencia);

  return { categoria: ganadora, confianza, motivos: motivos.slice(0, 6) };
}

/** Clasifica un texto suelto (por ejemplo, un solo mensaje). Nunca devuelve vacío. */
export function clasificarTexto(texto: string): ClasificacionConversacion {
  return clasificar(texto, {});
}

/**
 * Clasifica una conversación completa.
 *
 * Se usa el texto de los mensajes del contacto; si no hay ninguno (por
 * ejemplo, solo mensajes del agente), se usan todos los mensajes. El nombre
 * del contacto solo se usa para explicar el respaldo cuando no hay texto.
 * La prioridad Alta suma un nivel de confianza y se anota en los motivos.
 */
export function clasificarConversacion(
  conv: Conversation,
  contactoNombre?: string,
): ClasificacionConversacion {
  const mensajes = conv?.messages ?? [];
  const delContacto = mensajes.filter((message) => message.sender === 'contact');
  const fuente = delContacto.length > 0 ? delContacto : mensajes;
  const texto = fuente.map((message) => message.text).join('\n');
  return clasificar(texto, {
    contactoNombre,
    prioridadAlta: conv?.priority === 'Alta',
  });
}
