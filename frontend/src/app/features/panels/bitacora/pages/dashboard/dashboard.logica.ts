import { duracion, entero, variacion } from '../../../../../shared/ui/charts/formato';
import { TarjetaKpi } from '../../../../../shared/ui/charts/kpi';
import { ItemRanking } from '../../../../../shared/ui/charts/ranking-tiles';
import {
  AnaliticaBitacora,
  CasoLargo,
  Casuistica,
  CausasBitacora,
  TendenciaBitacora,
} from '../../data/analitica.model';
import { anio, capital, diaCorto, etiquetaMes, periodoElegido, rangoMeses } from './periodo.logica';

/**
 * Lógica pura del dashboard de Bitácora: convierte la respuesta de analítica
 * en los datos que pintan tarjetas y gráficos. Sin estado ni inyección: el
 * componente solo la envuelve en `computed`.
 */

export function tarjetasBitacora(k: AnaliticaBitacora['kpis'] | null): TarjetaKpi[] {
  return [
    {
      etiqueta: 'Incidencias',
      valor: k ? entero(k.total) : '—',
      icono: 'incidencias',
      color: 'var(--brand)',
      detalle: 'Registradas en el periodo',
      variacion: k ? variacion(k.total, k.totalPeriodoAnterior) : null,
    },
    {
      etiqueta: 'Tiempo medio de solución',
      valor: k ? duracion(k.mttrSegundos) : '—',
      icono: 'reloj',
      color: 'var(--accent)',
      detalle: k ? `MTTR de ${entero(k.resueltas)} cerradas` : '',
      variacion: null,
    },
    {
      etiqueta: 'Horas invertidas',
      valor: k ? entero(Math.round(k.segundosSolucion / 3600)) + ' h' : '—',
      icono: 'activity',
      color: 'var(--violet)',
      detalle: 'Solo incidencias cerradas',
      variacion: null,
    },
    {
      etiqueta: 'Sistemas afectados',
      valor: k ? entero(k.sistemasAfectados) : '—',
      icono: 'sistema',
      color: 'var(--cyan)',
      detalle: 'Con al menos una incidencia',
      variacion: null,
    },
    {
      etiqueta: 'Centros afectados',
      valor: k ? entero(k.centrosAfectados) : '—',
      icono: 'centro',
      color: 'var(--success)',
      detalle: 'Con al menos una incidencia',
      variacion: null,
    },
  ];
}

/** Tipos más repetidos, con el sistema al que pertenecen. */
export function rankingTipos(tipos: AnaliticaBitacora['tipos']): ItemRanking[] {
  return tipos.map((t) => ({
    etiqueta: t.tipo,
    valor: t.total,
    chip: t.sistema,
    detalle: `MTTR ${duracion(t.mttrSegundos)}`,
  }));
}

// ---------------- Incidencias por mes ----------------

export interface BarraMes {
  mes: string;
  etiqueta: string;
  total: string;
  /** Alto respecto del mes con más incidencias (0 a 1). */
  proporcion: number;
  elegido: boolean;
}

export function barrasMes(t: TendenciaBitacora): BarraMes[] {
  const maximo = Math.max(1, ...t.meses.map((m) => m.total));
  return t.meses.map((m) => ({
    mes: m.mes,
    etiqueta: etiquetaMes(m.mes, t.corte),
    total: entero(m.total),
    proporcion: m.total / maximo,
    elegido: m.elegido,
  }));
}

// ---------------- Causas ----------------

const CAUSAS: Record<Casuistica, string> = {
  SERVIDOR_RED_DISCO: 'Servidor, red y disco',
  PEDIDOS_NO_MIGRAN: 'Pedidos que no migran',
  GTP_ADAPTO_AMR: 'GTP, Adapto y AMR',
  AFRAME: 'Aframe',
  MALLA_PMM: 'Malla de PMM',
  OTROS: 'Otras causas',
};

export interface ComparacionCausas {
  /** Nombre corto del periodo elegido («Dic»); vacío si no se eligió. */
  periodo: string;
  /** Meses con los que se compara («Jul–nov»); vacío si no hay con qué comparar. */
  anterior: string;
  /** Porcentaje más alto, para la escala de las barras. */
  maximo: number;
  /** Porcentajes enteros, del periodo y de los meses anteriores. */
  filas: { nombre: string; actual: number; anterior: number; principal: boolean }[];
  /** «Sin casos en dic: Aframe · Malla de PMM»: van en una línea y no en una fila vacía cada una. */
  sinCasos: string;
  nota: string;
}

/** Causa que va primera sin empate; «Otras causas» no cuenta porque agrupa varias. */
export function causaPrincipal(causas: CausasBitacora): Casuistica | null {
  const mayor = Math.max(0, ...causas.detalle.map((c) => c.total));
  const primeras = causas.detalle.filter((c) => c.total === mayor);
  return mayor > 0 && primeras.length === 1 && primeras[0].casuistica !== 'OTROS'
    ? primeras[0].casuistica
    : null;
}

export function compararCausas(
  causas: CausasBitacora,
  filtro: { desde: string; corte: string; hoy: string; total: number },
): ComparacionCausas {
  const principal = causaPrincipal(causas);
  const meses =
    causas.anteriorDesde && causas.anteriorHasta
      ? rangoMeses(causas.anteriorDesde, causas.anteriorHasta, anio(filtro.corte))
      : '';
  const compara = meses !== '' && causas.totalAnterior > 0;
  const periodo = filtro.desde ? periodoElegido(filtro.desde, filtro.corte, filtro.hoy) : '';
  const vacias = causas.detalle.filter((c) => c.total === 0).map((c) => CAUSAS[c.casuistica]);
  const filas = causas.detalle.filter((c) => c.total > 0).map((c) => ({
    nombre: CAUSAS[c.casuistica],
    actual: porciento(c.total, causas.total),
    anterior: porciento(c.totalAnterior, causas.totalAnterior),
    principal: c.casuistica === principal,
  }));
  return {
    periodo,
    anterior: compara ? meses : '',
    maximo: Math.max(1, ...filas.flatMap((f) => [f.actual, f.anterior])),
    filas,
    sinCasos: vacias.length > 0 ? `Sin casos${periodo ? ` en ${periodo.toLowerCase()}` : ''}: ${vacias.join(' · ')}` : '',
    nota: notaCausas(causas, filtro.total, meses, compara),
  };
}

function notaCausas(causas: CausasBitacora, total: number, meses: string, compara: boolean): string {
  if (causas.total < total) {
    return `Calculado con las ${entero(causas.total)} incidencias más recientes.`;
  }
  return meses && !compara ? `Sin incidencias en ${meses.toLowerCase()} para comparar.` : '';
}

export function porciento(parte: number, total: number): number {
  return total > 0 ? Math.round((parte / total) * 100) : 0;
}

// ---------------- Casos más largos ----------------

/** Columnas que cambian de fila a fila: la que diría siempre lo mismo no se muestra. */
export interface ColumnasCasos {
  lugar: 'Centro' | 'Sistema' | null;
  causa: boolean;
}

export interface CasoTabla {
  ticket: string;
  fecha: string;
  quePaso: string;
  /** Segunda frase de la descripción; si no hay, el sistema (si no tiene ya su columna) y el tipo. */
  queAfecto: string;
  /** Centro o sistema, según la columna que se muestre. */
  lugar: string;
  causa: string;
  /** Es de la causa principal del periodo: va en rojo, como en el gráfico de causas. */
  principal: boolean;
  duracion: string;
  /** Largo de la barra respecto del caso más largo (0 a 1). */
  proporcion: number;
  /** Al pasar el cursor: ticket, sistema, tipo y descripción completa. */
  detalle: string;
}

export function casosTabla(
  casos: readonly CasoLargo[],
  principal: Casuistica | null,
  lugar: ColumnasCasos['lugar'] = 'Centro',
): CasoTabla[] {
  const masLargo = Math.max(1, ...casos.map((c) => c.segundos));
  const variosAnios = new Set(casos.map((c) => anio(c.fecha))).size > 1;
  return casos.map((c) => ({
    ticket: c.ticket,
    fecha: diaCorto(c.fecha, variosAnios),
    ...frases(c, lugar === 'Centro' ? `${c.sistema} · ${c.tipo}` : c.tipo),
    lugar: lugar === 'Sistema' ? c.sistema : centroCorto(c.centro),
    causa: CAUSAS[c.casuistica],
    principal: c.casuistica === principal,
    duracion: duracionTexto(c.segundos),
    proporcion: c.segundos / masLargo,
    detalle: `${c.ticket} · ${c.sistema} · ${c.tipo}\n${c.descripcion}`,
  }));
}

/** Letras que caben en unas dos líneas de la tabla; el texto completo queda en el detalle. */
const LARGO_FRASE = 120;

function frases(c: CasoLargo, sinSegunda: string): Pick<CasoTabla, 'quePaso' | 'queAfecto'> {
  const [primera, segunda] = c.descripcion.replace(/\s+/g, ' ').trim().split(/\.\s/);
  return {
    quePaso: frase(primera),
    queAfecto: segunda ? frase(segunda) : sinSegunda,
  };
}

function frase(texto: string): string {
  const limpia = capital(texto.replace(/\.$/, ''));
  if (limpia.length <= LARGO_FRASE) {
    return limpia;
  }
  // Se corta en la última coma si no queda muy corta; si no, en el último espacio.
  const corta = limpia.slice(0, LARGO_FRASE);
  const corte = [corta.lastIndexOf(','), corta.lastIndexOf(' ')].find((i) => i > LARGO_FRASE / 2);
  return `${corta.slice(0, corte)}…`;
}

/** «Punta Negra - 9040» → «Punta Negra». */
export function centroCorto(centro: string): string {
  return centro.split(' - ')[0].trim() || centro;
}

/** Segundos → «4 h 46 min», «6 h» o «45 min». */
export function duracionTexto(segundos: number): string {
  const minutos = Math.round(segundos / 60);
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  if (h === 0) {
    return `${m} min`;
  }
  return m === 0 ? `${entero(h)} h` : `${entero(h)} h ${m} min`;
}
