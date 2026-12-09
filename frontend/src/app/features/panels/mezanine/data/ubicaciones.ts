import { GeometriaTorre, NombreFila, alturaRodillos, libreSobreCarga } from './torre';

/**
 * Ubicación de picking: una por bahía (canal) y nivel, con el código de sus etiquetas reales,
 * MZ-27-076-01 = área, pasillo, bahía y nivel (01 = suelo).
 */
export interface Ubicacion {
  readonly codigo: string;
  readonly fila: NombreFila;
  readonly bahia: number;
  readonly nivel: number;
  /** Módulo del canal, contado desde el inicio (0 = primera fila del Excel). */
  readonly modulo: number;
  /** Centro de la placa, en la cara de carga (m). */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Sentido en z hacia el que mira la placa: hacia afuera, al lado de carga. */
  readonly mira: -1 | 1;
  /** Largo de la barra entre parantes de la que cuelga la placa; 0 si cuelga del larguero. */
  readonly barra: number;
}

/** Separación entre la placa y la cara del larguero, para que no se pisen al dibujarse. */
const SOBRE_LARGUERO = 0.003;

const cifras = (n: number, largo: number): string => String(n).padStart(largo, '0');

/**
 * Ubicaciones de la torre, como en el Excel «deslizante». Las bahías se cuentan por módulo desde
 * el fin de la torre: los cortes no cuentan y las escaleras sí (sus números quedan sin canal). La
 * fila B lleva los impares y la H los pares, así las bahías enfrentadas quedan seguidas (075|076).
 *
 * Cada bahía lleva su placa en cada nivel, por el lado de carga y centrada en la bahía. Va al medio
 * de lo que queda libre entre la paleta más alta y el larguero de arriba, colgada de una barra entre
 * los parantes, para no tapar la entrada. El último nivel no tiene nada encima: ahí cuelga de su
 * larguero de entrada.
 */
export function ubicacionesTorre(g: GeometriaTorre): Ubicacion[] {
  const { area, pasilloB, pasilloH } = g.def.ubicacion;
  const { m, pitch, N, Dr } = g;
  const lg = m.perfiles.larguero;
  // Lo alto del larguero de entrada y lo alto de la paleta más alta, sobre el eje de los rodillos.
  const topeLarguero = lg.alto / 2 - m.canal.bajoLarguero;
  const topeCarga = m.canal.radioRodillo + m.paleta.altoMax;
  const out: Ubicacion[] = [];
  for (const f of g.filas) {
    // Módulos sin cortes contados desde el fin: el último módulo es el 1.
    const desdeFin: number[] = [];
    for (let p = f.celdas.length - 1, k = 0; p >= 0; p--) {
      if (f.celdas[p] !== 'K') k++;
      desdeFin[p] = k;
    }
    const pasillo = f.nombre === 'B' ? pasilloB : pasilloH;
    const mira = f.lado;
    const z = f.zFondo + mira * (lg.ancho / 2 + SOBRE_LARGUERO);
    for (const [a, b] of f.bahias) {
      const bahia = f.nombre === 'B' ? 2 * desdeFin[a] - 1 : 2 * desdeFin[a];
      const x = ((a + b) / 2) * pitch;
      const entreParantes = (b - a) * pitch - m.perfiles.parante.ancho;
      for (let l = 0; l <= N; l++) {
        const rodillos = alturaRodillos(g, l, Dr);
        const arriba = l < N;
        const y = arriba ? rodillos + topeCarga + libreSobreCarga(m) / 2 : rodillos + topeLarguero - m.etiqueta.alto / 2;
        const codigo = `${area}-${cifras(pasillo, 2)}-${cifras(bahia, 3)}-${cifras(l + 1, 2)}`;
        out.push({ codigo, fila: f.nombre, bahia, nivel: l + 1, modulo: a, x, y, z, mira, barra: arriba ? entreParantes : 0 });
      }
    }
  }
  return out;
}
