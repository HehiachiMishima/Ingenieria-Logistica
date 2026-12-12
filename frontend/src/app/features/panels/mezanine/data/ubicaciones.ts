import { FilaTorre, GeometriaTorre, NombreFila, alturaRodillos, libreSobreCarga, modulosFranja } from './torre';

/**
 * Ubicación de picking, con el código de sus etiquetas reales: MZ-27-076-01 = área, pasillo, bahía
 * y nivel (01 = suelo). Es un canal del deslizante o una paleta en el piso, dentro de la franja.
 */
export interface Ubicacion {
  readonly codigo: string;
  readonly sitio: 'deslizante' | 'franja';
  /** Fila del deslizante; en la franja, la que queda de su lado del pasillo. */
  readonly fila: NombreFila;
  readonly bahia: number;
  readonly nivel: number;
  /** Módulo, contado desde el inicio (0 = primera fila del Excel). */
  readonly modulo: number;
  /** Centro de la placa (m): en la cara de carga del deslizante o echada en el piso, en el corredor. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Lado (en z) desde el que se lee la placa: el de carga o, en la franja, el corredor. */
  readonly mira: -1 | 1;
  /** Largo de la barra entre parantes de la que cuelga la placa; 0 si no cuelga de una. */
  readonly barra: number;
}

/** Separación entre la placa y la cara del larguero, para que no se pisen al dibujarse. */
const SOBRE_LARGUERO = 0.003;
/** Alto de la placa echada sobre el piso, y su separación de la franja. */
const SOBRE_PISO = 0.006;
const JUNTO_A_FRANJA = 0.04;

const cifras = (n: number, largo: number): string => String(n).padStart(largo, '0');

/** Todas las ubicaciones de la torre, como en el Excel «plantilla mezanine»: deslizante y franja. */
export function ubicacionesTorre(g: GeometriaTorre): Ubicacion[] {
  return g.filas.flatMap((f) => [...enDeslizante(g, f), ...enFranja(g, f)]);
}

/** Código de etiqueta en el pasillo de una fila. */
function codigoDe(g: GeometriaTorre, f: FilaTorre, bahia: number, nivel: number): string {
  const { area, pasilloB, pasilloH } = g.def.ubicacion;
  return `${area}-${cifras(f.nombre === 'B' ? pasilloB : pasilloH, 2)}-${cifras(bahia, 3)}-${cifras(nivel, 2)}`;
}

/**
 * Número de bahía de cada módulo de una fila. Se cuentan desde el fin de la torre: los cortes no
 * cuentan y las escaleras sí (sus números quedan sin canal). La fila B lleva los impares y la H los
 * pares, así las bahías enfrentadas quedan seguidas (075|076).
 */
function numerosDeBahia(f: FilaTorre): number[] {
  const numeros: number[] = [];
  for (let p = f.celdas.length - 1, k = 0; p >= 0; p--) {
    if (f.celdas[p] !== 'K') k++;
    numeros[p] = f.nombre === 'B' ? 2 * k - 1 : 2 * k;
  }
  return numeros;
}

/**
 * Ubicaciones de una fila del deslizante: una por canal y nivel. Su placa va por el lado de carga,
 * centrada en la bahía, al medio de lo que queda libre entre la paleta más alta y el larguero de
 * arriba, colgada de una barra entre los parantes, para no tapar la entrada. El último nivel no
 * tiene nada encima: ahí cuelga de su larguero de entrada.
 */
function enDeslizante(g: GeometriaTorre, f: FilaTorre): Ubicacion[] {
  const { m, pitch, N, Dr } = g;
  const lg = m.perfiles.larguero;
  // Lo alto del larguero de entrada y lo alto de la paleta más alta, sobre el eje de los rodillos.
  const topeLarguero = lg.alto / 2 - m.canal.bajoLarguero;
  const topeCarga = m.canal.radioRodillo + m.paleta.altoMax;
  const numeros = numerosDeBahia(f);
  const mira = f.lado;
  const z = f.zFondo + mira * (lg.ancho / 2 + SOBRE_LARGUERO);
  const out: Ubicacion[] = [];
  for (const [a, b] of f.bahias) {
    const bahia = numeros[a];
    const x = ((a + b) / 2) * pitch;
    const entreParantes = (b - a) * pitch - m.perfiles.parante.ancho;
    for (let l = 0; l <= N; l++) {
      const nivel = l + 1;
      const rodillos = alturaRodillos(g, l, Dr);
      const arriba = l < N;
      const y = arriba ? rodillos + topeCarga + libreSobreCarga(m) / 2 : rodillos + topeLarguero - m.etiqueta.alto / 2;
      const codigo = codigoDe(g, f, bahia, nivel);
      out.push({ codigo, sitio: 'deslizante', fila: f.nombre, bahia, nivel, modulo: a, x, y, z, mira, barra: arriba ? entreParantes : 0 });
    }
  }
  return out;
}

/**
 * Ubicaciones de la franja del piso del lado de una fila: una paleta por módulo, menos en los
 * cortes. Usan los números que esa fila deja libres en su pasillo: el de la bahía de enfrente menos
 * uno. A la última de la fila B le tocaría el 000 y lleva el 001. La placa va echada en el piso del
 * corredor, pegada a la franja, y se lee mirando a la paleta.
 */
function enFranja(g: GeometriaTorre, f: FilaTorre): Ubicacion[] {
  const { m, pitch, N, h } = g;
  const numeros = numerosDeBahia(f);
  const mira = f.lado;
  const z = g.A / 2 + mira * (g.zFranja + m.franja / 2 + JUNTO_A_FRANJA + m.etiqueta.alto / 2);
  const out: Ubicacion[] = [];
  for (let l = 0; l <= N; l++) {
    const nivel = l + 1;
    for (const p of modulosFranja(g, l)) {
      const bahia = Math.max(1, numeros[p] - 1);
      const codigo = codigoDe(g, f, bahia, nivel);
      out.push({ codigo, sitio: 'franja', fila: f.nombre, bahia, nivel, modulo: p, x: (p + 0.5) * pitch, y: l * h + SOBRE_PISO, z, mira, barra: 0 });
    }
  }
  return out;
}
