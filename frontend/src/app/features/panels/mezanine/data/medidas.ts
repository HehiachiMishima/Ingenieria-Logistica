/**
 * Catálogo de medidas de la torre de picking: lo que se elige (paleta, canal, losa, escalera,
 * puerta y perfiles). Lo demás se calcula a partir de aquí en `calcularTorre`: el módulo, el
 * fondo del canal, el alto del rack, los peldaños y el tamaño de la escalera. Unidades en metros.
 */

/** Sección de un perfil: alto y ancho (o ala). */
export interface Perfil {
  readonly alto: number;
  readonly ancho: number;
}

export interface Medidas {
  readonly paleta: {
    /** Lado que da al pasillo. */
    readonly frente: number;
    readonly fondo: number;
    /** Holgura lateral del canal: módulo = frente + holgura. */
    readonly holgura: number;
    /** Separación entre paletas a lo largo del canal. */
    readonly separacion: number;
    /** Alto de la paleta cargada: cambia de un canal a otro entre estos dos. */
    readonly altoMin: number;
    readonly altoMax: number;
  };
  readonly canal: {
    readonly pendiente: number;
    /** Fondo que se suma al de las paletas (entrada y tope). */
    readonly margen: number;
    /** Alto del primer nivel de rodillos sobre el piso. */
    readonly nivelSuelo: number;
    /** Lo que el rack sube por encima del último nivel. */
    readonly remate: number;
    /** Separación entre el frente del rack y el borde de la losa. */
    readonly separacionLosa: number;
    /** Radio de los rodillos: la paleta apoya sobre ellos. */
    readonly radioRodillo: number;
    /** Lo que el centro de cada larguero queda bajo el eje de los rodillos. */
    readonly bajoLarguero: number;
  };
  readonly losa: {
    /** Altura entre losas (y del suelo a la primera). */
    readonly altura: number;
    readonly espesor: number;
    readonly baranda: number;
  };
  readonly escalera: {
    readonly anchoTramo: number;
    readonly huella: number;
    readonly contrahuellaMax: number;
    /** Fondo de la plataforma de llegada a cada losa. */
    readonly llegada: number;
  };
  /** Puerta de paletas (basculante) de cada vano del frente. */
  readonly puerta: {
    readonly ancho: number;
    /** Lo que entra en la losa, de la hoja exterior a la interior. */
    readonly fondo: number;
    readonly alto: number;
  };
  readonly perfiles: {
    /** Columnas cuadradas de la losa y de los cortes. */
    readonly columna: number;
    readonly columnaEscalera: number;
    readonly placa: number;
    readonly vigaBorde: Perfil;
    readonly vigaCorte: Perfil;
    /** Una correa por módulo bajo la losa. */
    readonly correa: Perfil;
    /** Parante del deslizante: `ancho` en el largo, `alto` en el fondo. */
    readonly parante: Perfil;
    readonly larguero: Perfil;
  };
  /** Las columnas de la losa van en tres líneas (los dos bordes y el centro), una cada tantos módulos. */
  readonly columnasCada: number;
  /** Ancho de la franja amarilla del piso que encierra las paletas del centro del pasillo. */
  readonly franja: number;
  /**
   * Placa de ubicación. En el deslizante va por el lado de carga: centrada en su bahía y al medio
   * del espacio libre entre la paleta más alta y el larguero de arriba; en el último nivel, bajo su
   * larguero. En el pasillo va echada en el piso, junto a la franja.
   */
  readonly etiqueta: Perfil;
}

/** Medidas de la torre de «Preparación de pañales» (fotos y Excel «plantilla mezanine»). */
export const MEDIDAS: Medidas = {
  paleta: { frente: 1.0, fondo: 1.2, holgura: 0.35, separacion: 0.1, altoMin: 1.2, altoMax: 1.65 },
  canal: {
    pendiente: 0.045,
    margen: 0.3,
    nivelSuelo: 0.1,
    remate: 0.5,
    separacionLosa: 0.15,
    radioRodillo: 0.026,
    bajoLarguero: 0.11,
  },
  losa: { altura: 3.6, espesor: 0.06, baranda: 1.1 },
  escalera: { anchoTramo: 1.1, huella: 0.27, contrahuellaMax: 0.185, llegada: 1.2 },
  puerta: { ancho: 1.8, fondo: 1.45, alto: 1.2 },
  perfiles: {
    columna: 0.2,
    columnaEscalera: 0.14,
    placa: 0.42,
    vigaBorde: { alto: 0.36, ancho: 0.17 },
    vigaCorte: { alto: 0.3, ancho: 0.15 },
    correa: { alto: 0.2, ancho: 0.05 },
    parante: { alto: 0.075, ancho: 0.09 },
    larguero: { alto: 0.12, ancho: 0.05 },
  },
  columnasCada: 3,
  franja: 0.08,
  etiqueta: { alto: 0.5, ancho: 0.8 },
};
