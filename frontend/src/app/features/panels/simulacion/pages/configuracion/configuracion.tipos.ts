import { Balanceo, RutaSimulacion } from '../../data/simulacion.model';
import { ResumenCluster } from './configuracion.logica';

/** Ruta lista para pintar: el título y los permisos ya calculados (sin métodos en la plantilla). */
export interface CeldaRuta {
  ruta: RutaSimulacion;
  titulo: string;
  /** Se puede arrastrar: hay permiso y su cluster no está cerrado (en cualquier vista). */
  movible: boolean;
  /** Ya no está en el chute o cluster del Excel. */
  movida: boolean;
  cambioCluster: boolean;
  /** Grupo de la ruta (null solo si su cluster aún no tiene grupos cargados). */
  grupo: string | null;
  /** Color de la pestaña de su grupo (null si el cluster no tiene grupos). */
  grupoColor: string | null;
  /** Bultos redondeados hacia arriba y con miles («1.250»), para la pastilla. */
  bultos: string;
  /** Su frecuencia: el bloque de días de la ficha y el color del número de ruta. */
  frecuencia: PestanaFrecuencia;
}

/**
 * Lo que muestra un cluster: un balanceo (Diarias, L-X-V o M-J-S) o los dos días
 * apilados («Ambos»). Los filtros son solo de vista: las acciones van por el menú.
 */
export type VistaCluster = Balanceo | 'AMBOS';

/** Filtros del panel: cuáles están pulsados y cuáles bloqueados (frecuencia sin rutas). */
export interface FiltrosCluster {
  lxv: boolean;
  mjs: boolean;
  diaria: boolean;
  sinLxv: boolean;
  sinMjs: boolean;
  sinDiarias: boolean;
}

/** Avance de un cluster en sus tres balanceos y su lugar en el orden de las olas. */
export interface AvanceCluster {
  /** Sin rutas (recién agregado o que devolvió las suyas a DATA): se salta en el balanceo. */
  vacio: boolean;
  dia: string;
  lxv: string;
  mjs: string;
  /** Rutas propias por frecuencia (las diarias no cuentan en los días). */
  rutas: { dia: number; lxv: number; mjs: number };
  /** El día tiene rutas propias: se balancea. Sin ellas no hay nada que mover. */
  requiere: { lxv: boolean; mjs: boolean };
  /** El día tiene carga (rutas propias o diarias): lleva operarios y cierre. */
  participa: { lxv: boolean; mjs: boolean };
  cerrado: boolean;
  enCurso: boolean;
  esperaA: string | null;
  siguiente: string | null;
}

/** Un punto del avance del cluster (panel y ficha). */
export interface PasoAvance {
  clave: 'DIARIAS' | 'LXV' | 'MJS' | 'OPERARIOS' | 'CERRAR';
  etiqueta: string;
  /** Inicial para el riel minimizado. */
  corta: string;
  estado: 'hecho' | 'siguiente' | 'pendiente' | 'omitido';
  titulo: string;
}

/** Un paso del menú «Acciones» del cluster. */
export interface AccionCluster {
  clave: 'DIARIAS' | 'LXV' | 'MJS' | 'OPERARIOS' | 'CERRAR' | 'RESTABLECER' | 'REABRIR';
  titulo: string;
  detalle: string;
  /** hecho = ✓; siguiente = el que toca (resaltado); bloqueado = aún no; libre = se puede. */
  marca: 'hecho' | 'siguiente' | 'bloqueado' | 'libre';
  habilitada: boolean;
  peligro?: boolean;
}

/** Un cluster de la matriz: una fila por nivel de apilado y una celda por chute. */
export interface BloqueMatriz {
  cluster: ResumenCluster;
  /** Es el bloque DATA (rutas que no se balancean): sin pasos, filtros ni cierre. */
  data: boolean;
  /** Lo que muestra el cluster. */
  vista: VistaCluster;
  /** Frecuencias que muestra (filtros del panel). */
  filtros: FiltrosCluster;
  /** El cluster está cerrado (en los tres balanceos). */
  cerrado: boolean;
  /** Estado para el título del cluster. */
  estado: string;
  /** filas[f][c]: ruta en la fila f del chute c (en el orden de `chutesMatriz`), o null. */
  filas: (CeldaRuta | null)[][];
  /** fuera[c]: el chute c es del tramo del cluster pero el día que muestra no lo usa. */
  fuera: boolean[];
}

/**
 * Dónde se dibuja la ficha de detalle: junto a su ancla (abajo o arriba,
 * según el espacio) o, en pantallas angostas o bajas, como hoja inferior.
 */
export interface PosicionDetalle {
  hoja: boolean;
  left: number | null;
  top: number | null;
  bottom: number | null;
  maxAlto: number | null;
}

/** Dónde se dibuja un menú flotante (bajo su botón o encima) y hasta dónde puede crecer sin salirse. */
export interface PosicionMenu {
  left: number;
  top: number | null;
  bottom: number | null;
  maxAlto: number;
}

export interface DetalleAbierto {
  tipo: 'ruta' | 'cluster';
  id: number;
  /** Elemento que la abrió: tocarlo de nuevo la cierra y recibe el foco al salir. */
  ancla: HTMLElement;
  pos: PosicionDetalle;
}

export type CampoCarga = 'rutas' | 'operarios' | 'bultos' | 'unidades' | 'lineas' | 'cod';

/** Un valor por chute, en el orden de las columnas de la matriz. */
export type CampoTotal = 'operarios' | 'bultos' | 'unidades' | 'lineas' | 'cod';

/**
 * Totales por chute y, para colorearlos, el nivel de cada valor dentro de su
 * fila: 0 = el menor (color claro) … 1 = el mayor (color oscuro); null = vacío.
 */
export type TotalesChute = Record<CampoTotal, number[]> & {
  niveles: Record<CampoTotal, (number | null)[]>;
};

export interface MetricasCluster {
  rutas: number;
  bultos: number;
  lineas: number;
  unidades: number;
  cod: number;
  porChute: TotalesChute;
}

/** Progreso de la carga completa de rutas para la matriz. */
export interface EstadoRutasMatriz {
  rutas: RutaSimulacion[];
  total: number;
}

/** Frecuencia de una ruta en su ficha: días, color de su balanceo y título completo. */
export interface PestanaFrecuencia {
  /** «Diaria» (toda diaria, también la de días mezclados) o sus días: «L-X-V», «M-J-S», «L-X»… */
  dias: string;
  tipo: 'D' | 'LXV' | 'MJS' | 'SIN';
  titulo: string;
  /** Diaria ya balanceada (paso Diarias): bloque de días más oscuro. */
  fija: boolean;
}
