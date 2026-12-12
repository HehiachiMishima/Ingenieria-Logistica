import { MEDIDAS, Medidas } from './medidas';

/**
 * Torre de picking del Mezanine: su definición (datos), sus reglas y su geometría.
 *
 * Dos filas de rack deslizante (B y H) enfrentadas; entre ellas, el pasillo de picking, que es
 * la losa del mezanine. Cada fila se escribe como en el Excel «plantilla mezanine», un módulo por
 * fila del Excel, con bloques:
 *   C  canal (1 módulo)
 *   K  corte entre bloques: columna de la estructura (1 módulo)
 *   E  hueco de escalera: arranca junto al pasillo y crece hacia afuera (los módulos que pida la
 *      escalera; 2 con el catálogo base)
 *   V  vacío (1 módulo)
 * Un número delante repite el bloque: «13C K 15C» son 13 canales, un corte y 15 canales.
 *
 * Por el centro del pasillo corre una línea de columnas con una fila de paletas en el piso a cada
 * lado. Una franja amarilla las encierra y separa los dos corredores, uno junto a cada fila.
 *
 * Ejes: x = largo (del inicio al fin), y = alto, z = ancho (pasillo en 0…A). Como en el Excel
 * mirado desde fuera del inicio: la fila H queda a la izquierda (z < 0) y la B a la derecha
 * (z > A). Unidades en metros. Sin three.js: se puede calcular y probar aparte.
 */

export type Bloque = 'C' | 'K' | 'E' | 'V';
export type Extremo = 'inicio' | 'fin';
export type NombreFila = 'B' | 'H';

/** Módulos que cubre la franja del piso en un nivel, contados desde el inicio: del 1 al último, ambos incluidos. */
export interface TramoFranja {
  readonly desde: number;
  readonly hasta: number;
}

export interface TorreDef {
  /** Nombre de la zona: va en el letrero que cuelga sobre la entrada del pasillo. */
  readonly nombre: string;
  /** Niveles de canal: el suelo más las losas. */
  readonly niveles: number;
  /** Ancho de la losa, de borde a borde. */
  readonly pasillo: number;
  readonly paletasPorCanal: number;
  /** Bloques de cada fila, del inicio al fin (por ejemplo «13C K 15C K 10C E»). */
  readonly filaB: string;
  readonly filaH: string;
  /** Franja de ubicaciones en el piso del pasillo, una por nivel (del suelo al último). */
  readonly franjas: readonly TramoFranja[];
  /** Dos puertas de paletas en cada frente y losa, una a cada lado de la columna del centro. */
  readonly puertas: boolean;
  /** Fracción de posiciones con paleta, solo visual: 0 deja solo la estructura. */
  readonly ocupacion: number;
  /** Código de las etiquetas de ubicación (área-pasillo-bahía-nivel): el área y el pasillo de cada fila. */
  readonly ubicacion: { readonly area: string; readonly pasilloB: number; readonly pasilloH: number };
}

/**
 * Estado base: el Excel «plantilla mezanine». 76 canales por piso, 3 niveles, 5 paletas por canal y
 * 218 ubicaciones en la franja del piso. En las losas la franja empieza pasadas las puertas.
 */
export const TORRE_BASE: TorreDef = {
  nombre: 'Preparación de pañales',
  niveles: 3,
  pasillo: 8.0,
  paletasPorCanal: 5,
  filaB: '13C K 15C K 10C E',
  filaH: 'E 11C K 15C K 12C',
  franjas: [
    { desde: 1, hasta: 42 },
    { desde: 4, hasta: 39 },
    { desde: 3, hasta: 39 },
  ],
  puertas: true,
  ocupacion: 0,
  ubicacion: { area: 'MZ', pasilloB: 32, pasilloH: 27 },
};

/**
 * Líneas de marcos (parantes) y bahías de una fila, en número de módulo. Cada canal es su propia
 * bahía, con un marco a cada lado, como en el lado de carga real; los marcos se comparten entre
 * canales vecinos.
 */
export interface LineasFila {
  readonly lineas: readonly number[];
  readonly bahias: readonly (readonly [number, number])[];
}

export interface FilaTorre extends LineasFila {
  readonly nombre: NombreFila;
  /** −1: la fila está en z < 0; +1: en z > A. */
  readonly lado: -1 | 1;
  readonly celdas: readonly Bloque[];
  /** Borde de la losa de su lado (0 o A), cara de picking y cara de carga, en z. */
  readonly zLosa: number;
  readonly zFrente: number;
  readonly zFondo: number;
  readonly canales: number;
}

/**
 * Escalera de tramos con descanso, en coordenadas locales: la llegada a cada losa ocupa
 * z ∈ [zF, zP], la escalera crece hacia −z y su ancho `Ut` hacia −x.
 */
export interface DatosEscalera {
  /** Ancho de cada tramo. */
  readonly sw: number;
  /** Contrahuellas por piso, de alto `r`; `n1` por tramo; huella `t`. */
  readonly n: number;
  readonly r: number;
  readonly n1: number;
  readonly t: number;
  /** Ancho de la escalera (dos tramos y el ojo). */
  readonly Ut: number;
  readonly zP: number;
  readonly zF: number;
  readonly zLf: number;
  readonly zLb: number;
  /** Fondo total, de la llegada al descanso. */
  readonly largo: number;
}

/** Hueco de escalera (bloque E) en un extremo de una fila: la escalera llega al borde de la losa. */
export interface HuecoEscalera {
  readonly ext: Extremo;
  readonly fila: NombreFila;
  /** Tramo del hueco a lo largo de x. */
  readonly x0: number;
  readonly x1: number;
  /** Grupo de la escalera: giro en y y origen, donde cae su llegada local (z = 0). */
  readonly rot: number;
  readonly ox: number;
  readonly oz: number;
}

export interface GeometriaTorre {
  readonly def: TorreDef;
  readonly m: Medidas;
  /** Losas elevadas, altura entre losas y ancho del pasillo. */
  readonly N: number;
  readonly h: number;
  readonly A: number;
  /** Paleta en planta: `w` en x (frente), `d` en z (fondo). */
  readonly pal: { readonly w: number; readonly d: number };
  /** Módulo: ancho de cada canal a lo largo de x. */
  readonly pitch: number;
  /** Módulos por fila. */
  readonly n: number;
  /** Largo total, fondo del canal, pendiente y alto del rack. */
  readonly Lt: number;
  readonly Dr: number;
  readonly pend: number;
  readonly Hr: number;
  readonly esc: DatosEscalera;
  /** Ejes de las columnas de la losa a lo largo de x; en cada uno va una por línea (bordes y centro). */
  readonly ejes: readonly number[];
  /** Del centro del pasillo al eje de la franja del piso, a cada lado. */
  readonly zFranja: number;
  /** Fila B y fila H. */
  readonly filas: readonly FilaTorre[];
  readonly huecos: readonly HuecoEscalera[];
  /** Caras de carga de las dos filas: el ancho total va de `zMin` a `zMax`. */
  readonly zMin: number;
  readonly zMax: number;
}

export interface ResumenTorre {
  readonly canalesB: number;
  readonly canalesH: number;
  readonly canalesPorPiso: number;
  readonly niveles: number;
  readonly canalesTotales: number;
  readonly posiciones: number;
  /** Ubicaciones en la franja del piso del pasillo, en todos los niveles. */
  readonly ubicacionesFranja: number;
  readonly largo: number;
  readonly ancho: number;
  readonly losaPorPiso: number;
  readonly alturaTotal: number;
}

/* ---------- Medidas que se calculan ---------- */

/** Holgura de la escalera dentro de su hueco, a lo largo de x. */
const HOLGURA_HUECO = 0.2;
/** Del borde de la losa al eje de sus columnas: en las líneas de los bordes (z) y en los frentes (x). */
export const RETIRO_COLUMNA = 0.16;
const RETIRO_FRENTE = 0.12;

/** Ancho de cada canal (módulo). */
export function modulo(m: Medidas): number {
  return m.paleta.frente + m.paleta.holgura;
}

/** Fondo del canal: las paletas, sus separaciones y el margen. */
export function fondoCanal(paletas: number, m: Medidas): number {
  return paletas * (m.paleta.fondo + m.paleta.separacion) + m.canal.margen;
}

/** Peldaños (en número par, dos tramos por piso) y tamaño de la escalera. */
export function datosEscalera(m: Medidas): DatosEscalera {
  const h = m.losa.altura;
  const sw = m.escalera.anchoTramo;
  let n = Math.ceil(h / m.escalera.contrahuellaMax - 1e-9);
  if (n % 2) n++;
  const r = h / n;
  const n1 = n / 2;
  const t = m.escalera.huella;
  const Ut = 0.3 + 2 * sw;
  const zP = 0;
  const zF = -m.escalera.llegada;
  const zLf = zF - (n1 - 1) * t;
  const zLb = zLf - (sw + 0.1);
  return { sw, n, r, n1, t, Ut, zP, zF, zLf, zLb, largo: -zLb };
}

/** Paso libre de cada medio pasillo: entre la columna del centro y la del borde. */
function medioPasillo(pasillo: number, m: Medidas): number {
  return pasillo / 2 - RETIRO_COLUMNA - m.perfiles.columna;
}

/** Módulos que ocupa un hueco de escalera (bloque E). */
export function modulosEscalera(m: Medidas): number {
  return Math.ceil((datosEscalera(m).Ut + HOLGURA_HUECO) / modulo(m) - 1e-9);
}

/* ---------- Lectura de las filas y reglas ---------- */

const BLOQUE = /^(\d*)([CKEV])$/;

interface Lectura {
  readonly celdas: Bloque[];
  readonly errores: string[];
}

/** Convierte «13C K 15C K 10C E» en un bloque por módulo. */
function leerFila(nombre: NombreFila, texto: string, modE: number): Lectura {
  const celdas: Bloque[] = [];
  const errores: string[] = [];
  for (const pieza of texto.trim().split(/\s+/).filter(Boolean)) {
    const m = BLOQUE.exec(pieza.toUpperCase());
    const veces = m?.[1] ? Number(m[1]) : 1;
    if (!m || veces < 1) {
      errores.push(`Fila ${nombre}: «${pieza}» no es un bloque (C, K, E o V, con un número delante para repetirlo: 13C).`);
      continue;
    }
    const bloque = m[2] as Bloque;
    const modulos = bloque === 'E' ? modE : 1;
    for (let i = 0; i < veces * modulos; i++) celdas.push(bloque);
  }
  return { celdas, errores };
}

/** Tramos seguidos de un mismo bloque: [desde, hasta) en número de módulo. */
function tramosDe(celdas: readonly Bloque[], bloque: Bloque): [number, number][] {
  const out: [number, number][] = [];
  let p = 0;
  while (p < celdas.length) {
    if (celdas[p] !== bloque) {
      p++;
      continue;
    }
    let q = p;
    while (q < celdas.length && celdas[q] === bloque) q++;
    out.push([p, q]);
    p = q;
  }
  return out;
}

const metros = (n: number): string =>
  n.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Reglas de la torre. Devuelve lo que está mal, en palabras; vacío si la torre se puede armar:
 * B y H miden lo mismo, sus cortes caen en el mismo módulo, cada escalera va en un extremo y
 * cabe en su hueco, las puertas y los corredores entran en el pasillo, cada nivel tiene su franja y
 * la placa de ubicación cabe sobre la paleta.
 */
export function validarTorre(def: TorreDef, m: Medidas = MEDIDAS): string[] {
  const errores: string[] = [];
  if (!Number.isInteger(def.niveles) || def.niveles < 1) errores.push('Los niveles tienen que ser un número entero desde 1 (el suelo).');
  if (!(def.pasillo > 0)) errores.push('El pasillo tiene que medir más de 0 m.');
  if (!Number.isInteger(def.paletasPorCanal) || def.paletasPorCanal < 1) {
    errores.push('Las paletas por canal tienen que ser un número entero desde 1.');
  }
  const u = def.ubicacion;
  if (!/^[A-Z0-9]{1,4}$/.test(u.area)) errores.push(`El área «${u.area}» tiene que ser de 1 a 4 letras o números (por ejemplo MZ).`);
  for (const [fila, p] of [['B', u.pasilloB], ['H', u.pasilloH]] as const) {
    if (!Number.isInteger(p) || p < 0 || p > 99) {
      errores.push(`El pasillo de la fila ${fila} tiene que ser un número entero de 0 a 99: va con 2 cifras en la etiqueta.`);
    }
  }
  const modE = modulosEscalera(m);
  const B = leerFila('B', def.filaB, modE);
  const H = leerFila('H', def.filaH, modE);
  errores.push(...B.errores, ...H.errores);
  if (errores.length) return errores;

  const filas = [
    ['B', B.celdas],
    ['H', H.celdas],
  ] as const;
  for (const [nombre, celdas] of filas) {
    if (!celdas.includes('C')) errores.push(`Fila ${nombre}: no tiene canales (C).`);
  }
  if (B.celdas.length !== H.celdas.length) {
    errores.push(`La fila B mide ${B.celdas.length} módulos y la H ${H.celdas.length}: tienen que medir lo mismo.`);
  }
  // La bahía más alta es 2 × los módulos sin cortes (ver ubicacionesTorre) y va con 3 cifras.
  if (2 * B.celdas.filter((c) => c !== 'K').length > 999) {
    errores.push('La torre es tan larga que sus bahías pasan de 999: no caben en las 3 cifras de la etiqueta.');
  }
  const cortes = (celdas: readonly Bloque[]): string =>
    celdas.flatMap((c, i) => (c === 'K' ? [i + 1] : [])).join(', ') || 'ninguno';
  if (cortes(B.celdas) !== cortes(H.celdas)) {
    errores.push(
      `Los cortes no caen en el mismo módulo: fila B en ${cortes(B.celdas)} y fila H en ${cortes(H.celdas)} ` +
        '(módulos contados desde el inicio).',
    );
  }

  let escaleras = 0;
  for (const [nombre, celdas] of filas) {
    for (const [a, b] of tramosDe(celdas, 'E')) {
      escaleras++;
      if ((a !== 0 && b !== celdas.length) || b - a !== modE) {
        errores.push(`Fila ${nombre}: la escalera (E) va solo al inicio o al fin, una por extremo.`);
      }
    }
  }
  const esc = datosEscalera(m);
  const Dr = fondoCanal(def.paletasPorCanal, m);
  if (!escaleras) errores.push('La torre necesita al menos una escalera (E).');
  else if (esc.largo > Dr) {
    errores.push(`La escalera mide ${metros(esc.largo)} m de fondo y el canal ${metros(Dr)} m: no cabe en el hueco.`);
  }
  // Cada medio pasillo lleva una puerta en el frente y, a lo largo, una fila de paletas y un corredor.
  const medio = medioPasillo(def.pasillo, m);
  if (def.puertas && m.puerta.ancho + 2 * HOLGURA_PUERTA > medio) {
    errores.push(
      `Las dos puertas de paletas (${metros(m.puerta.ancho)} m cada una) no entran en el pasillo de ${metros(def.pasillo)} m.`,
    );
  }
  const corredor = medio - m.paleta.fondo;
  if (corredor < m.paleta.fondo) {
    errores.push(
      `Junto a la franja del piso quedan ${metros(Math.max(0, corredor))} m de corredor: no pasa una paleta de ${metros(m.paleta.fondo)} m.`,
    );
  }
  if (def.franjas.length !== def.niveles) {
    errores.push(`Hay ${def.franjas.length} franjas de piso y ${def.niveles} niveles: va una por nivel.`);
  }
  const n = B.celdas.length;
  def.franjas.forEach(({ desde, hasta }, i) => {
    if (!Number.isInteger(desde) || !Number.isInteger(hasta) || desde < 1 || hasta > n || desde > hasta) {
      errores.push(`La franja del nivel ${i + 1} va del módulo ${desde} al ${hasta}: tiene que quedar entre el 1 y el ${n}.`);
    }
  });
  // Bajo el último nivel, la placa va entre la paleta y el larguero de arriba.
  const libre = libreSobreCarga(m);
  if (def.niveles > 1 && libre < m.etiqueta.alto) {
    errores.push(`La placa de ubicación mide ${metros(m.etiqueta.alto)} m de alto y sobre la paleta quedan ${metros(libre)} m: no cabe.`);
  }
  return errores;
}

/** Espacio libre a cada lado de una puerta de paletas. */
export const HOLGURA_PUERTA = 0.1;

/**
 * Lo que queda libre en cada nivel entre lo alto de la paleta más alta y lo bajo del larguero de
 * arriba. Ahí va la placa de ubicación, para no tapar la entrada de las paletas.
 */
export function libreSobreCarga(m: Medidas): number {
  const { canal, perfiles, paleta } = m;
  return m.losa.altura - canal.bajoLarguero - perfiles.larguero.alto / 2 - canal.radioRodillo - paleta.altoMax;
}

/* ---------- Geometría ---------- */

/** Alto del eje de los rodillos del nivel `l` (0 = suelo) a `dz` del frente: el canal sube hacia la carga. */
export function alturaRodillos(g: GeometriaTorre, l: number, dz: number): number {
  return g.m.canal.nivelSuelo + l * g.h + g.pend * dz;
}

/** Módulos (desde 0) con ubicación en la franja del piso del nivel `l`: los que cubre, menos los cortes. */
export function modulosFranja(g: GeometriaTorre, l: number): number[] {
  const { desde, hasta } = g.def.franjas[l];
  // Los cortes caen en el mismo módulo en las dos filas (ver validarTorre).
  return g.filas[0].celdas.flatMap((c, p) => (c !== 'K' && p >= desde - 1 && p < hasta ? [p] : []));
}

/** Ejes de columnas: uno en cada frente y, entre ellos, uno cada `columnasCada` módulos. */
function ejesColumnas(n: number, pitch: number, cada: number): number[] {
  const ejes = [RETIRO_FRENTE];
  for (let p = cada; p < n; p += cada) ejes.push(p * pitch);
  ejes.push(n * pitch - RETIRO_FRENTE);
  return ejes;
}

function lineasFila(celdas: readonly Bloque[]): LineasFila {
  const lineas = new Set<number>();
  const bahias: [number, number][] = [];
  celdas.forEach((c, p) => {
    if (c !== 'C') return;
    bahias.push([p, p + 1]);
    lineas.add(p).add(p + 1);
  });
  return { lineas: [...lineas], bahias }; // ya en orden: se recorren de inicio a fin
}

/** Geometría de la torre a partir de su definición y del catálogo de medidas. */
export function calcularTorre(def: TorreDef, m: Medidas = MEDIDAS): GeometriaTorre {
  const errores = validarTorre(def, m);
  if (errores.length) throw new Error(`La torre «${def.nombre}» no se puede armar:\n- ${errores.join('\n- ')}`);
  const N = def.niveles - 1;
  const h = m.losa.altura;
  const A = def.pasillo;
  const pitch = modulo(m);
  const Dr = fondoCanal(def.paletasPorCanal, m);
  const pend = m.canal.pendiente;
  const Hr = m.canal.nivelSuelo + N * h + pend * Dr + m.canal.remate;
  const esc = datosEscalera(m);
  const modE = modulosEscalera(m);

  const fila = (nombre: NombreFila, texto: string, lado: -1 | 1): FilaTorre => {
    const celdas = leerFila(nombre, texto, modE).celdas;
    const zLosa = lado < 0 ? 0 : A;
    const zFrente = zLosa + lado * m.canal.separacionLosa;
    return {
      nombre,
      lado,
      celdas,
      zLosa,
      zFrente,
      zFondo: zFrente + lado * Dr,
      canales: celdas.filter((c) => c === 'C').length,
      ...lineasFila(celdas),
    };
  };
  const filas = [fila('B', def.filaB, 1), fila('H', def.filaH, -1)];
  const n = filas[0].celdas.length;
  const Lt = n * pitch;

  const huecos: HuecoEscalera[] = [];
  const w = modE * pitch;
  for (const f of filas) {
    for (const ext of ['inicio', 'fin'] as const) {
      const ini = ext === 'inicio';
      if (f.celdas[ini ? 0 : n - 1] !== 'E') continue;
      const x0 = ini ? 0 : Lt - w;
      const base = { ext, fila: f.nombre, x0, x1: x0 + w, oz: f.zLosa };
      huecos.push(
        f.lado < 0 ? { ...base, rot: 0, ox: x0 + (w + esc.Ut) / 2 } : { ...base, rot: Math.PI, ox: x0 + (w - esc.Ut) / 2 },
      );
    }
  }

  return {
    def,
    m,
    N,
    h,
    A,
    pal: { w: m.paleta.frente, d: m.paleta.fondo },
    pitch,
    n,
    Lt,
    Dr,
    pend,
    Hr,
    esc,
    ejes: ejesColumnas(n, pitch, m.columnasCada),
    // Las paletas van de la columna del centro a la franja.
    zFranja: m.perfiles.columna / 2 + m.paleta.fondo,
    filas,
    huecos,
    zMin: Math.min(...filas.map((f) => f.zFondo)),
    zMax: Math.max(...filas.map((f) => f.zFondo)),
  };
}

/** Cifras de la torre: canales, posiciones y medidas. */
export function resumenTorre(g: GeometriaTorre): ResumenTorre {
  const canales = (nombre: NombreFila): number => g.filas.find((f) => f.nombre === nombre)?.canales ?? 0;
  const canalesB = canales('B');
  const canalesH = canales('H');
  const canalesPorPiso = canalesB + canalesH;
  const niveles = g.N + 1;
  return {
    canalesB,
    canalesH,
    canalesPorPiso,
    niveles,
    canalesTotales: canalesPorPiso * niveles,
    posiciones: canalesPorPiso * niveles * g.def.paletasPorCanal,
    ubicacionesFranja: g.def.franjas.reduce((s, _, l) => s + 2 * modulosFranja(g, l).length, 0),
    largo: g.Lt,
    ancho: g.zMax - g.zMin,
    losaPorPiso: g.Lt * g.A,
    alturaTotal: g.N * g.h + g.m.losa.baranda,
  };
}
