/**
 * Mezanine de Santa Anita: su definición (datos) y su geometría. Panel propio, aparte de «Mezanine».
 *
 * Dos filas de rack deslizante enfrentadas, con el pasillo de picking al medio. Las bahías impares
 * quedan en z < 0 y las pares en z > pasillo, numeradas desde el frente, como en los letreros
 * amarillos. Fuente: «plantilla mezanine santa anita.xlsx» y fotos; una fila de la hoja es un módulo.
 *
 * Ejes: x = largo (0 en el frente), y = alto, z = ancho (pasillo en 0…pasillo). Unidades en metros.
 * Sin three.js: se calcula y se prueba aparte.
 */

export type NombreFila = 'impar' | 'par';

/** Módulos contados desde el frente: del primero al último, ambos incluidos. */
export interface Tramo {
  readonly desde: number;
  readonly hasta: number;
}

export interface EstructuraDef {
  /** Pisos: el suelo más las losas. */
  readonly pisos: number;
  /** Módulos de cada fila: canales y escalera. */
  readonly modulos: number;
  /** Hueco de escalera de cada fila. */
  readonly escaleras: Readonly<Record<NombreFila, Tramo>>;
  /** Franja amarilla del piso, una por piso (del suelo a la última losa). */
  readonly franjas: readonly Tramo[];
  readonly medidas: Medidas;
}

export interface Medidas {
  /** Ancho de la losa, de borde a borde. */
  readonly pasillo: number;
  /** De una losa a la siguiente (y del suelo a la primera). */
  readonly alturaPiso: number;
  /** Ancho de un canal a lo largo del pasillo. */
  readonly modulo: number;
  /** Fondo del rack. */
  readonly fondo: number;
  /** Ancho de la franja amarilla. */
  readonly franja: number;
  /** Alto de los rodillos sobre el suelo y sobre cada losa. */
  readonly rodillosSuelo: number;
  readonly rodillosLosa: number;
  /** Lo que el canal sube por cada metro de fondo. */
  readonly pendiente: number;
  /** Lo que los parantes suben sobre la última losa. */
  readonly remate: number;
  readonly baranda: number;
  /** Módulos entre columnas de la losa. */
  readonly columnasCada: number;
}

/**
 * Lo que dice la plantilla. Las medidas son ESTIMADAS con las fotos (pasillo, altura, módulo y
 * fondo): al medirlas en el almacén se cambian aquí y el modelo se rehace solo.
 */
export const SANTA_ANITA: EstructuraDef = {
  pisos: 4,
  modulos: 45,
  escaleras: { impar: { desde: 12, hasta: 13 }, par: { desde: 34, hasta: 35 } },
  franjas: [
    { desde: 2, hasta: 44 },
    { desde: 4, hasta: 42 },
    { desde: 4, hasta: 42 },
    { desde: 4, hasta: 42 },
  ],
  medidas: {
    pasillo: 6,
    alturaPiso: 2.9,
    modulo: 1.35,
    fondo: 6.8,
    franja: 1.6,
    rodillosSuelo: 0.45,
    rodillosLosa: 0.1,
    pendiente: 0.03,
    remate: 1.25,
    baranda: 1.1,
    columnasCada: 3,
  },
};

export interface Fila {
  readonly nombre: NombreFila;
  /** −1: la fila está en z < 0; +1: en z > pasillo. */
  readonly lado: -1 | 1;
  /** Borde de la losa de su lado y cara de picking, en z. */
  readonly zLosa: number;
  readonly zFrente: number;
  readonly escalera: Tramo;
}

/** Un canal en un piso: el sitio que recibirá su código de ubicación cuando esté mapeado. */
export interface Canal {
  readonly fila: NombreFila;
  /** Desde el frente, empezando en 1. */
  readonly modulo: number;
  /** Número del letrero amarillo. */
  readonly bahia: number;
  /** 1 = suelo. */
  readonly piso: number;
}

export interface Estructura {
  readonly def: EstructuraDef;
  readonly m: Medidas;
  /** Losas elevadas. */
  readonly losas: number;
  readonly largo: number;
  /** Alto de los parantes. */
  readonly alto: number;
  /** Extremos del rack a lo ancho. */
  readonly zMin: number;
  readonly zMax: number;
  /** Ejes de columnas a lo largo de x. */
  readonly ejes: readonly number[];
  readonly filas: readonly Fila[];
  readonly canales: readonly Canal[];
}

/** Separación entre el borde de la losa y la cara del rack. */
const SEPARACION = 0.15;
/** Del frente al eje de la primera columna. */
const RETIRO_COLUMNA = 0.13;

export const contiene = (t: Tramo, modulo: number): boolean => modulo >= t.desde && modulo <= t.hasta;

/** Lo que impide armar la estructura, en palabras; vacío si está bien. */
export function validarEstructura(def: EstructuraDef): string[] {
  const errores: string[] = [];
  const cabe = (t: Tramo): boolean => t.desde >= 1 && t.desde <= t.hasta && t.hasta <= def.modulos;
  if (!Number.isInteger(def.pisos) || def.pisos < 1) errores.push('Los pisos tienen que ser un número entero desde 1.');
  if (!Number.isInteger(def.modulos) || def.modulos < 1) errores.push('Los módulos tienen que ser un número entero desde 1.');
  if (def.franjas.length !== def.pisos) errores.push(`Hay ${def.franjas.length} franjas y ${def.pisos} pisos: va una por piso.`);
  def.franjas.forEach((t, i) => {
    if (!cabe(t)) errores.push(`La franja del piso ${i + 1} se sale de los ${def.modulos} módulos.`);
  });
  for (const fila of ['impar', 'par'] as const) {
    const t = def.escaleras[fila];
    if (!cabe(t)) errores.push(`La escalera de la fila ${fila} se sale de los ${def.modulos} módulos.`);
    // El dibujo de la escalera (dos tramos lado a lado) ocupa dos módulos.
    else if (t.hasta - t.desde !== 1) errores.push(`La escalera de la fila ${fila} tiene que ocupar 2 módulos.`);
  }
  return errores;
}

export function calcularEstructura(def: EstructuraDef): Estructura {
  const errores = validarEstructura(def);
  if (errores.length) throw new Error(`Santa Anita no se puede armar:\n- ${errores.join('\n- ')}`);
  const m = def.medidas;
  const losas = def.pisos - 1;
  const largo = def.modulos * m.modulo;
  const filas: Fila[] = [
    { nombre: 'impar', lado: -1, zLosa: 0, zFrente: -SEPARACION, escalera: def.escaleras.impar },
    { nombre: 'par', lado: 1, zLosa: m.pasillo, zFrente: m.pasillo + SEPARACION, escalera: def.escaleras.par },
  ];
  const ejes = [RETIRO_COLUMNA];
  for (let i = m.columnasCada; i < def.modulos; i += m.columnasCada) ejes.push(i * m.modulo);
  ejes.push(largo - RETIRO_COLUMNA);
  return {
    def,
    m,
    losas,
    largo,
    alto: losas * m.alturaPiso + m.remate,
    zMin: -SEPARACION - m.fondo,
    zMax: m.pasillo + SEPARACION + m.fondo,
    ejes,
    filas,
    canales: canalesDe(def, filas),
  };
}

/** Las escaleras consumen número de bahía, así las enfrentadas quedan seguidas (11|12). Por confirmar. */
function canalesDe(def: EstructuraDef, filas: readonly Fila[]): Canal[] {
  const canales: Canal[] = [];
  for (const f of filas) {
    for (let modulo = 1; modulo <= def.modulos; modulo++) {
      if (contiene(f.escalera, modulo)) continue;
      const bahia = 2 * modulo - (f.nombre === 'impar' ? 1 : 0);
      for (let piso = 1; piso <= def.pisos; piso++) canales.push({ fila: f.nombre, modulo, bahia, piso });
    }
  }
  return canales;
}

/** Alto del eje de los rodillos en un piso (1 = suelo), a `d` metros de la cara de picking. */
export function alturaRodillos(e: Estructura, piso: number, d: number): number {
  const { m } = e;
  const base = piso === 1 ? m.rodillosSuelo : (piso - 1) * m.alturaPiso + m.rodillosLosa;
  return base + m.pendiente * d;
}
