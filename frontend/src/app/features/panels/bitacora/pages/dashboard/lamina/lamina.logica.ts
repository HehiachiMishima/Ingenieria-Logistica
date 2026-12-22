import { entero } from '../../../../../../shared/ui/charts/formato';
import { AnaliticaBitacora, CasoLargo, Casuistica, CausasBitacora } from '../../../data/analitica.model';
import { horas } from '../cuadro-ejecutivo/cuadro-ejecutivo.logica';
import {
  BarraMes,
  CasoTabla,
  ComparacionCausas,
  barrasMes,
  casosTabla,
  causaPrincipal,
  centroCorto,
  compararCausas,
  duracionTexto,
  porciento,
} from '../dashboard.logica';
import { capital, diaCorto, mesElegido, periodoLargo } from '../periodo.logica';

/** Textos y datos de la lámina del periodo, la que se copia completa. Lógica pura, sin DOM. */

export interface IndicadorLamina {
  etiqueta: string;
  valor: string;
  /** Acompaña al número en pequeño: «h», «de 8». */
  unidad: string;
  nota: string;
  /** Va en rojo: la causa principal, solo si hay una. */
  destacado?: boolean;
}

export interface Lamina {
  titulo: string;
  /** De qué datos es: al pegarla fuera de la app no se ven los filtros. */
  subtitulo: string;
  indicadores: IndicadorLamina[];
  meses: BarraMes[];
  causas: ComparacionCausas;
  tituloCasos: string;
  casos: CasoTabla[];
  /** «y 13 casos más, que suman 20 h»; vacío si se ven todos. */
  resto: string;
}

export interface FiltroLamina {
  /** Filtros aplicados, sin las fechas; vacío si no hay. */
  alcance: string;
  desde: string;
  hoy: string;
}

interface TextoCausa {
  /** Sujeto del título: «… predominan las caídas de servidor, red y disco». */
  sujeto: string;
  indicador: string;
  /** Nota del centro que concentra todos los casos de la causa principal. */
  todos: string;
}

const TEXTOS: Record<Casuistica, TextoCausa> = {
  SERVIDOR_RED_DISCO: {
    sujeto: 'las caídas de servidor, red y disco',
    indicador: 'Caídas de servidor, red y disco',
    todos: 'Incluye todas las caídas',
  },
  PEDIDOS_NO_MIGRAN: {
    sujeto: 'los pedidos que no migran',
    indicador: 'Pedidos que no migran',
    todos: 'Incluye todos los que no migran',
  },
  GTP_ADAPTO_AMR: {
    sujeto: 'las fallas de GTP, Adapto y AMR',
    indicador: 'Fallas de GTP, Adapto y AMR',
    todos: 'Incluye todas las de GTP, Adapto y AMR',
  },
  AFRAME: {
    sujeto: 'las fallas de Aframe',
    indicador: 'Fallas de Aframe',
    todos: 'Incluye todas las de Aframe',
  },
  MALLA_PMM: {
    sujeto: 'los problemas con la malla de PMM',
    indicador: 'Problemas con la malla de PMM',
    todos: 'Incluye todos los de la malla',
  },
  OTROS: {
    sujeto: 'otras causas',
    indicador: 'Otras causas',
    todos: 'Incluye todos los de otras causas',
  },
};

export function armarLamina(datos: AnaliticaBitacora, filtro: FiltroLamina): Lamina {
  const { kpis, causas, tendencia, casosLargos } = datos;
  const { corte } = tendencia;
  const mes = mesElegido(filtro.desde, corte, filtro.hoy);
  const principal = causaPrincipal(causas);
  const comparacion = compararCausas(causas, { ...filtro, corte, total: kpis.total });
  return {
    titulo: titulo(datos, mes, principal, corte === filtro.hoy),
    subtitulo: `${filtro.alcance || 'Incidencias en centros de distribución'}, ${fechas(filtro.desde, corte, mes)}`,
    indicadores: [
      {
        etiqueta: mes ? `Incidencias en ${mes}` : 'Incidencias',
        valor: entero(kpis.total),
        unidad: '',
        nota: notaEstado(kpis.total, kpis.total - kpis.resueltas),
      },
      indicadorHoras(kpis.segundosSolucion, casosLargos),
      indicadorCausa(causas, principal, comparacion.anterior),
      indicadorCentro(datos, principal),
    ],
    meses: barrasMes(tendencia),
    causas: comparacion,
    tituloCasos: tituloCasos(kpis.total, casosLargos.length, mes),
    casos: casosTabla(casosLargos, principal),
    resto: resto(datos),
  };
}

function titulo(datos: AnaliticaBitacora, mes: string, principal: Casuistica | null, enCurso: boolean): string {
  const { total } = datos.kpis;
  if (total === 1) {
    return mes ? `En ${mes} hubo una sola incidencia` : 'Una sola incidencia';
  }
  if (!principal) {
    return mes
      ? `En ${mes} hubo ${entero(total)} incidencias, sin una causa principal`
      : `${entero(total)} incidencias, sin una causa principal`;
  }
  const { sujeto } = TEXTOS[principal];
  const casos = casosDe(datos.causas, principal);
  return casos * 2 >= datos.causas.total
    ? capital(`${mes ? `en ${mes} ` : ''}${enCurso ? 'predominan' : 'predominaron'} ${sujeto}`)
    : capital(`${mes ? `en ${mes}, ` : ''}lo más frecuente ${enCurso ? 'son' : 'fueron'} ${sujeto}`);
}

/** Mes completo o sin fecha de inicio, «al 21 dic 2026»; otro rango, «del 1 al 15 dic 2026». */
function fechas(desde: string, corte: string, mes: string): string {
  if (!desde || mes) {
    return `al ${diaCorto(corte, true)}`;
  }
  return desde === corte ? diaCorto(corte, true) : `del ${periodoLargo(desde, corte)}`;
}

function notaEstado(total: number, abiertas: number): string {
  if (abiertas === 0) {
    return total === 1 ? 'Cerrada' : 'Todas cerradas';
  }
  return abiertas === 1 ? '1 sigue abierta' : `${entero(abiertas)} siguen abiertas`;
}

function indicadorHoras(segundos: number, casos: readonly CasoLargo[]): IndicadorLamina {
  const [valor, unidad = ''] = horas(segundos).split(' ');
  const [larga] = casos;
  return {
    etiqueta: 'Horas de afectación',
    valor,
    unidad,
    nota: larga ? `La más larga, ${duracionTexto(larga.segundos)} en ${larga.sistema}` : 'Sin casos cerrados',
  };
}

function indicadorCausa(causas: CausasBitacora, principal: Casuistica | null, anterior: string): IndicadorLamina {
  const causa = causas.detalle.find((c) => c.casuistica === principal) ?? causas.detalle[0];
  if (!causa) {
    return { etiqueta: 'Causa principal', valor: '0', unidad: '', nota: 'Sin registros' };
  }
  return {
    etiqueta: TEXTOS[causa.casuistica].indicador,
    valor: entero(causa.total),
    unidad: `de ${entero(causas.total)}`,
    nota: anterior
      ? `${anterior}: ${entero(causa.totalAnterior)} de ${entero(causas.totalAnterior)}`
      : `${porciento(causa.total, causas.total)}% de los casos`,
    destacado: principal !== null,
  };
}

function indicadorCentro(datos: AnaliticaBitacora, principal: Casuistica | null): IndicadorLamina {
  const porCentro = new Map<string, number>();
  for (const { fila, valor } of datos.centroSistema) {
    porCentro.set(fila, (porCentro.get(fila) ?? 0) + valor);
  }
  const [primero, segundo] = [...porCentro].sort((a, b) => b[1] - a[1]);
  if (!primero) {
    return { etiqueta: 'Centro más afectado', valor: '0', unidad: '', nota: 'Sin registros' };
  }
  const [centro, casos] = primero;
  let nota = 'Único centro con incidencias';
  if (segundo) {
    nota =
      principal && concentraLaCausa(datos, principal, centro)
        ? TEXTOS[principal].todos
        : `${centroCorto(segundo[0])}: ${entero(segundo[1])}`;
  }
  return { etiqueta: `En ${centroCorto(centro)}`, valor: entero(casos), unidad: `de ${entero(datos.kpis.total)}`, nota };
}

/** Solo se afirma cuando la lista trae todos los casos del periodo: con una parte no se puede saber. */
function concentraLaCausa(datos: AnaliticaBitacora, principal: Casuistica, centro: string): boolean {
  const casos = datos.casosLargos.filter((c) => c.casuistica === principal);
  return (
    datos.casosLargos.length === datos.kpis.total && casos.length > 1 && casos.every((c) => c.centro === centro)
  );
}

function tituloCasos(total: number, visibles: number, mes: string): string {
  const deMes = mes ? ` de ${mes}` : '';
  if (visibles === 0) {
    return `Casos más largos${deMes}`;
  }
  if (visibles === 1) {
    return total === 1 ? `El caso${deMes || ' registrado'}` : `El caso cerrado${deMes}`;
  }
  return visibles === total ? `Los ${visibles} casos${deMes}` : `Los ${visibles} casos más largos${deMes}`;
}

function resto({ kpis, casosLargos }: AnaliticaBitacora): string {
  const faltan = kpis.total - casosLargos.length;
  if (faltan <= 0 || casosLargos.length === 0) {
    return '';
  }
  const segundos = kpis.segundosSolucion - casosLargos.reduce((suma, c) => suma + c.segundos, 0);
  // Con minutos si es poco: «suma 25 min» y no «0.4 h».
  const tiempo = segundos < 36_000 ? duracionTexto(segundos) : horas(segundos);
  const suman = segundos > 0 ? `, que ${faltan === 1 ? 'suma' : 'suman'} ${tiempo}` : '';
  return `y ${entero(faltan)} ${faltan === 1 ? 'caso' : 'casos'} más${suman}`;
}

function casosDe(causas: CausasBitacora, casuistica: Casuistica): number {
  return causas.detalle.find((c) => c.casuistica === casuistica)?.total ?? 0;
}
