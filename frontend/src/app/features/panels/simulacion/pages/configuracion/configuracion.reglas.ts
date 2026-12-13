import { ConfiguracionSimulacion, DATA_ID, RutaSimulacion } from '../../data/simulacion.model';
import { VELOCIDAD_INICIAL } from '../../simulacion-formato';
import { ResumenCluster } from './configuracion.logica';
import type {
  PestanaFrecuencia,
  PosicionDetalle,
  PosicionMenu,
  VistaCluster,
} from './configuracion.tipos';

/**
 * Filas de cada bloque: también su alto visible (el SCSS lo toma de
 * --mz-filas). Con más rutas, la tabla crece y se recorre con scroll vertical.
 */
export const MIN_FILAS = 3;

/** Clusters del escenario (CL1…CL30), como el servidor. */
export const MAX_CLUSTERS = 30;

/** Número más alto de un cluster (CL999), como el servidor. */
export const MAX_NUMERO_CLUSTER = 999;

/** Número de «CL7» (0 si el nombre no tiene esa forma), como el servidor. */
export function numeroCluster(nombre: string): number {
  const m = /^CL\s*(\d+)$/i.exec(nombre.trim());
  return m ? Number(m[1]) : 0;
}

/** Topes del servidor: rutas por movimiento y por asignación (tipo, frecuencia, grupo). */
export const MAX_MOVER = 500;

export const MAX_ASIGNAR = 5_000;

/** Ancho de la ficha con la letra normal (en el SCSS, en rem) y margen con el borde de la ventana. */
export const ANCHO_DETALLE = 320;

/** La ficha de una ruta lleva la cuadrícula de sus locales: es más ancha (en el SCSS, en rem). */
export const ANCHO_DETALLE_RUTA = 420;

export const MARGEN_DETALLE = 12;

export function posicionDetalle(
  ancla: HTMLElement,
  altoEstimado: number,
  anchoDetalle = ANCHO_DETALLE,
): PosicionDetalle {
  const caja = ancla.getBoundingClientRect();
  const ancho = window.innerWidth;
  // La ficha se mide en rem: con la letra del navegador agrandada es más ancha.
  const letra = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;
  const alto = window.innerHeight;
  const abajo = alto - caja.bottom - MARGEN_DETALLE - 6;
  const arriba = caja.top - MARGEN_DETALLE - 6;
  const hoja = { hoja: true, left: null, top: null, bottom: null, maxAlto: null };
  if (ancho < 640 || Math.max(abajo, arriba) < 220) {
    return hoja;
  }
  const left = Math.min(
    Math.max(MARGEN_DETALLE, caja.left),
    ancho - Math.min(anchoDetalle * letra, ancho - MARGEN_DETALLE * 2) - MARGEN_DETALLE,
  );
  if (abajo >= altoEstimado || abajo >= arriba) {
    return { hoja: false, left, top: caja.bottom + 6, bottom: null, maxAlto: abajo };
  }
  return { hoja: false, left, top: null, bottom: alto - caja.top + 6, maxAlto: arriba };
}

/**
 * Menú flotante junto a su botón: debajo o, si no cabe y arriba hay más sitio, encima; siempre dentro
 * de la ventana. `altoEstimado` solo decide el lado: con `maxAlto`, lo que no entra se desplaza dentro.
 */
export function posicionMenu(
  boton: HTMLElement,
  {
    ancho: anchoMaximo,
    altoEstimado,
    alinear,
  }: { ancho: number; altoEstimado: number; alinear: 'izquierda' | 'derecha' },
): PosicionMenu {
  const caja = boton.getBoundingClientRect();
  const ancho = Math.min(anchoMaximo, window.innerWidth - 32);
  const inicio = alinear === 'izquierda' ? caja.left : caja.right - ancho;
  const left = Math.min(Math.max(16, inicio), window.innerWidth - ancho - 16);
  const abajo = window.innerHeight - caja.bottom - 16;
  const arriba = caja.top - 16;
  const encima = abajo < altoEstimado && arriba > abajo;
  return {
    left,
    top: encima ? null : caja.bottom + 6,
    bottom: encima ? window.innerHeight - caja.top + 6 : null,
    maxAlto: Math.max(120, (encima ? arriba : abajo) - 6),
  };
}

/** Motivo interno: soltar la ruta en su misma celda no hace nada (y no avisa). */
export const SIN_CAMBIO = 'sin-cambio';

/** Mac: Ctrl+clic es el clic derecho, así que la selección usa ⌘ (y Ctrl llega como menú). */
export const ES_MAC =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** Etiqueta de la columna: el nombre del chute con el prefijo del Excel. */
export function etiquetaChute(nombre: string): string {
  return /^chute\b/i.test(nombre.trim()) ? nombre : `CHUTE ${nombre}`;
}

/** Parámetros tal como se editan: velocidad válida y 0/nulo = sin tope por chute. */
export function equipoNormalizado(config: ConfiguracionSimulacion): {
  velocidad: number;
  porChute: number | null;
} {
  const porChute = Number(config.operariosPorChute);
  return {
    velocidad: Number(config.velocidadBase) || VELOCIDAD_INICIAL,
    porChute: config.operariosPorChute === null || !(porChute > 0) ? null : porChute,
  };
}

/** Días de la ruta: los del Excel («L-X») o, en rutas antiguas, los de su frecuencia. */
export function textoFrecuencia(
  frecuencia: string | null | undefined,
  dias?: string | null,
): string {
  if (dias) {
    return dias;
  }
  return frecuencia === 'LXV' ? 'L-X-V' : frecuencia === 'MJS' ? 'M-J-S' : 'L-M-X-J-V-S';
}

/** La ruta es diaria (aparece en Diarias, L-X-V y M-J-S). */
export function esDiaria(ruta: RutaSimulacion): boolean {
  return !ruta.frecuencia || ruta.frecuencia === 'DIARIA';
}

export function pestanaFrecuencia(ruta: RutaSimulacion): PestanaFrecuencia {
  // En DATA puede no tener frecuencia todavía.
  if (!ruta.frecuencia && ruta.clusterId === DATA_ID) {
    return { dias: '—', tipo: 'SIN', titulo: 'Sin frecuencia', fija: false };
  }
  const dias = textoFrecuencia(ruta.frecuencia, ruta.dias);
  const diaria = esDiaria(ruta);
  // Toda diaria (también la de días mezclados, p. ej. L-M) se lee «Diaria»; sus días van en el
  // título de la ruta.
  const fija = diaria && !!ruta.diariaFija;
  return {
    dias: diaria ? 'Diaria' : dias,
    tipo: diaria ? 'D' : ruta.frecuencia === 'MJS' ? 'MJS' : 'LXV',
    titulo: `Frecuencia ${dias}${diaria ? ' (diaria' + (fija ? ', ya balanceada)' : ')') : ''}`,
    fija,
  };
}

/**
 * Rutas propias del cluster por frecuencia. Un cluster nunca queda sin rutas: sin el dato
 * (respuesta anterior al cambio) no se omite nada, igual que el servidor.
 */
export function rutasPorFrecuencia(
  avance: { rutasDiarias?: number; rutasLxv?: number; rutasMjs?: number } | undefined,
): { dia: number; lxv: number; mjs: number } {
  const dia = avance?.rutasDiarias ?? 0;
  const lxv = avance?.rutasLxv ?? 0;
  const mjs = avance?.rutasMjs ?? 0;
  return dia + lxv + mjs === 0 ? { dia: 1, lxv: 1, mjs: 1 } : { dia, lxv, mjs };
}

/**
 * Vista que se puede mostrar: cada frecuencia (L-X-V, M-J-S o Diarias) solo si el cluster tiene
 * rutas propias de ella; Ambos, solo si tiene rutas de L-X-V y de M-J-S.
 */
export function vistaValida(
  vista: VistaCluster,
  rutas: { dia: number; lxv: number; mjs: number },
): boolean {
  const lxv = rutas.lxv > 0;
  const mjs = rutas.mjs > 0;
  switch (vista) {
    case 'LXV':
      return lxv;
    case 'MJS':
      return mjs;
    case 'DIA':
      return rutas.dia > 0;
    default:
      return lxv && mjs;
  }
}

/**
 * Vista con que abre un cluster: la primera frecuencia con rutas propias (L-X-V, M-J-S, Diarias).
 * Un cluster con solo diarias abre en D, que muestra los operarios del día que más tiene.
 */
export function vistaInicial(rutas: { dia: number; lxv: number; mjs: number }): VistaCluster {
  return rutas.lxv > 0 ? 'LXV' : rutas.mjs > 0 ? 'MJS' : 'DIA';
}

/** Lo que le falta a una ruta de DATA para pasar a un cluster («tipo y grupo»), o null si nada. */
export function faltaParaCluster(ruta: RutaSimulacion): string | null {
  const falta = [
    !ruta.tipo ? 'tipo' : null,
    !ruta.frecuencia ? 'frecuencia' : null,
    !ruta.grupo ? 'grupo' : null,
  ].filter((campo): campo is string => campo !== null);
  if (falta.length === 0) {
    return null;
  }
  return falta.length === 1
    ? falta[0]
    : `${falta.slice(0, -1).join(', ')} y ${falta[falta.length - 1]}`;
}

/** El bloque DATA como si fuera un cluster: solo su nombre y sus rutas (no se balancea). */
export function bloqueData(rutas: number): ResumenCluster {
  return {
    id: DATA_ID,
    nombre: 'DATA',
    color: 'var(--border-strong)',
    paso: 0,
    pasos: [],
    enCurso: false,
    cerrado: false,
    balanceado: false,
    conOperarios: false,
    rutas,
    bultos: 0,
    chutes: 0,
    dispersion: null,
    diferenciaOriginal: null,
    operarios: 0,
    tiempo: 0,
    limite: 0,
    cumple: true,
    uso: null,
    previo: null,
    siguen: 0,
    siguiente: null,
  };
}

/**
 * Vista de un cluster tras recibir rutas desde DATA: muestra lo que ya mostraba y además la
 * frecuencia de las que llegaron (las diarias se ven en L-X-V y M-J-S).
 */
export function vistaConRutas(
  actual: VistaCluster,
  frecuencias: ReadonlySet<string | null | undefined>,
): VistaCluster {
  const lxv = frecuencias.has('LXV') || actual === 'LXV' || actual === 'AMBOS';
  const mjs = frecuencias.has('MJS') || actual === 'MJS' || actual === 'AMBOS';
  if (frecuencias.has('LXV') || frecuencias.has('MJS')) {
    return lxv && mjs ? 'AMBOS' : lxv ? 'LXV' : 'MJS';
  }
  return actual;
}

/** Primera línea del título de una ruta con nombre: el nombre completo (la cinta puede cortarlo). */
export function nombreEnTitulo(ruta: RutaSimulacion): string {
  return ruta.nombre ? `${ruta.nombre}\n` : '';
}
