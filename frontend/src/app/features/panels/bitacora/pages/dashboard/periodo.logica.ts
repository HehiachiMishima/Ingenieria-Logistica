import { MESES } from '../../../../../shared/ui/charts/formato';

const MESES_LARGOS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

/**
 * Textos de fechas del dashboard. Reciben días del negocio («2026-12-21») o
 * meses («2026-12») y no pasan por Date, así la zona horaria no corre el día.
 */

/** «2026-12» o «2026-12-21» → «dic». */
export function mesCorto(fecha: string): string {
  return MESES[Number(fecha.slice(5, 7)) - 1] ?? fecha;
}

/** «2026-12-09» → «9 dic»; con año, «9 dic 2026». */
export function diaCorto(fecha: string, conAnio = false): string {
  return `${numeroDia(fecha)} ${mesCorto(fecha)}${conAnio ? ` ${anio(fecha)}` : ''}`;
}

/** Mes de una barra; si se cuenta solo hasta el día `corte`, lo dice: «Dic 1–21». */
export function etiquetaMes(mes: string, corte: string): string {
  const nombre = capital(mesCorto(mes));
  if (!corte.startsWith(mes) || esFinDeMes(corte)) {
    return nombre;
  }
  return numeroDia(corte) === 1 ? `${nombre} 1` : `${nombre} 1–${numeroDia(corte)}`;
}

/** «2026-07», «2026-11» → «Jul–nov»; entre dos años, «Sep 2025–ene 2026»; de otro año que `enAnio`, «Ago–dic 2025». */
export function rangoMeses(desde: string, hasta: string, enAnio = anio(hasta)): string {
  if (anio(desde) === anio(hasta) && anio(hasta) !== enAnio) {
    return `${rangoMeses(desde, hasta)} ${anio(hasta)}`;
  }
  if (desde === hasta) {
    return capital(mesCorto(desde));
  }
  const conAnio = anio(desde) !== anio(hasta);
  const texto = (mes: string) => mesCorto(mes) + (conAnio ? ` ${anio(mes)}` : '');
  return capital(`${texto(desde)}–${texto(hasta)}`);
}

/** Nombre corto del periodo elegido: «Dic» si son meses completos (o va hasta hoy), si no «10–21 dic». */
export function periodoElegido(desde: string, corte: string, hoy: string): string {
  if (numeroDia(desde) === 1 && (esFinDeMes(corte) || corte === hoy)) {
    return rangoMeses(desde.slice(0, 7), corte.slice(0, 7));
  }
  if (desde === corte) {
    return diaCorto(desde);
  }
  return desde.slice(0, 7) === corte.slice(0, 7)
    ? `${numeroDia(desde)}–${diaCorto(corte)}`
    : `${diaCorto(desde)}–${diaCorto(corte)}`;
}

/** Periodo completo para el pie de una imagen: «1 al 21 dic 2026». */
export function periodoLargo(desde: string, hasta: string): string {
  if (!desde && !hasta) {
    return 'Todo el historial';
  }
  if (!desde) {
    return `Hasta el ${diaCorto(hasta, true)}`;
  }
  if (!hasta) {
    return `Desde el ${diaCorto(desde, true)}`;
  }
  if (desde === hasta) {
    return diaCorto(desde, true);
  }
  const mismoMes = desde.slice(0, 7) === hasta.slice(0, 7);
  const inicio = mismoMes ? `${numeroDia(desde)}` : diaCorto(desde, anio(desde) !== anio(hasta));
  return `${inicio} al ${diaCorto(hasta, true)}`;
}

/** Mes del filtro si abarca justo uno (completo o hasta hoy): «diciembre». Vacío si es otro periodo. */
export function mesElegido(desde: string, corte: string, hoy: string): string {
  const unMes = desde.slice(0, 7) === corte.slice(0, 7) && numeroDia(desde) === 1;
  return unMes && (esFinDeMes(corte) || corte === hoy) ? (MESES_LARGOS[Number(desde.slice(5, 7)) - 1] ?? '') : '';
}

export function anio(fecha: string): string {
  return fecha.slice(0, 4);
}

function numeroDia(fecha: string): number {
  return Number(fecha.slice(8, 10));
}

function esFinDeMes(fecha: string): boolean {
  return numeroDia(fecha) === new Date(Number(anio(fecha)), Number(fecha.slice(5, 7)), 0).getDate();
}

export function capital(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
