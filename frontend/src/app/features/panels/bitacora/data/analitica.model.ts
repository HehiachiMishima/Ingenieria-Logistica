import { CeldaMatriz } from '../../../../core/models';

/** Analítica del dashboard de Bitácora. */
export interface AnaliticaBitacora {
  kpis: {
    total: number;
    resueltas: number;
    segundosSolucion: number;
    mttrSegundos: number;
    sistemasAfectados: number;
    centrosAfectados: number;
    totalPeriodoAnterior: number | null;
  };
  tendencia: TendenciaBitacora;
  causas: CausasBitacora;
  /** Las cerradas de mayor duración con los filtros aplicados. */
  casosLargos: CasoLargo[];
  tipos: { tipo: string; sistema: string; total: number; mttrSegundos: number }[];
  centroSistema: CeldaMatriz[];
  /** Cuadro ejecutivo: una fila por sistema, ordenadas por horas. */
  ejecutivo: FilaEjecutiva[];
  /** Abiertas ahora con los filtros (se calcula en cada petición, no se cachea). */
  abiertas: AbiertasBitacora;
}

/** Incidencias abiertas por antigüedad (calculada en el servidor al pedir la analítica). */
export interface AbiertasBitacora {
  total: number;
  menosDeUnaHora: number;
  deUnaACuatroHoras: number;
  masDeCuatroHoras: number;
  /** Inicio (instante UTC) de la abierta más antigua; null si no hay. */
  desdeMasAntigua: string | null;
  ticketMasAntiguo: string | null;
}

export interface FilaEjecutiva {
  /** Id del sistema (para pedir sus casos más largos). */
  id: number;
  etiqueta: string;
  total: number;
  segundos: number;
  mttrSegundos: number;
  maxSegundos: number;
}

/** Incidencias por mes; el último se cuenta hasta el día `corte` (YYYY-MM-DD). */
export interface TendenciaBitacora {
  corte: string;
  /** `mes` en YYYY-MM; `elegido` = está dentro del filtro de fechas. */
  meses: { mes: string; total: number; elegido: boolean }[];
}

/** Causa de fondo, deducida en el servidor del texto de la incidencia. */
export type Casuistica =
  | 'SERVIDOR_RED_DISCO'
  | 'PEDIDOS_NO_MIGRAN'
  | 'GTP_ADAPTO_AMR'
  | 'AFRAME'
  | 'MALLA_PMM'
  | 'OTROS';

export interface CausasBitacora {
  /** Meses con los que se compara (YYYY-MM); null si el filtro no tiene fecha de inicio. */
  anteriorDesde: string | null;
  anteriorHasta: string | null;
  /** Casos analizados: menos que los del filtro si supera el tope de lectura del servidor. */
  total: number;
  totalAnterior: number;
  /** De la más frecuente a la menos; «Otros» al final. */
  detalle: { casuistica: Casuistica; total: number; totalAnterior: number }[];
}

/** Incidencia resuelta con su duración («Casos más largos» y detalle del cuadro ejecutivo). */
export interface CasoLargo {
  ticket: string;
  descripcion: string;
  tipo: string;
  sistema: string;
  centro: string;
  responsable: string;
  casuistica: Casuistica;
  /** Día del negocio, YYYY-MM-DD. */
  fecha: string;
  horaInicio: string;
  horaFin: string;
  /** Día del fin (YYYY-MM-DD): puede ser posterior a `fecha`. */
  fechaFin: string;
  segundos: number;
}
