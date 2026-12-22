import { BufferAttribute, BufferGeometry, Group, Material, Mesh } from 'three';
import { Canal, Estructura, Fila, alturaRodillos, contiene } from '../data/estructura';
import { Pincel, RODILLO } from './pincel';
import { RectUv, Texturas, UV_ENTERO } from './texturas';

/** Del borde de la losa al eje de sus columnas. */
const RETIRO_COLUMNA = 0.16;
const VIGA = { alto: 0.36, ala: 0.17 } as const;
/** Losa: piso negro sobre tablero de madera. */
const LOSA = { piso: 0.03, tablero: 0.03 } as const;
const ESPESOR = LOSA.piso + LOSA.tablero;
/** Del borde de la losa a las luminarias: más cerca taparían las placas de la viga. */
const LUZ = 1.75;
const PUERTA = { ancho: 1.8, fondo: 1.45, alto: 1.2 } as const;
const HOLGURA_PUERTA = 0.1;
const TUBERIA = { bajo: 0.52, radio: 0.065, zDesdeCentro: 0.35, x: 0.6 } as const;
/**
 * Placas de ubicación [ancho, alto]. En el pasillo, el número de bahía con el código debajo; en el
 * lado de carga, el código corto con el completo debajo. En el último piso no hay viga encima: van
 * en una línea sobre el larguero, a la escala indicada.
 */
const PLACA = { bahia: [0.34, 0.31], codigo: [1.04, 0.19], corto: [0.76, 0.23], separacion: 0.02, enLinea: 0.84 } as const;
const ESCALERA = { ancho: 1.1, huella: 0.27, contrahuellaMax: 0.185, llegada: 1.2, columna: 0.14, ojo: 0.3 } as const;

/** Construye la estructura: losas, racks, escaleras, puertas y señales. Sin paletas ni nave. */
export function construirSantaAnita(e: Estructura, P: Pincel, tex: Texturas): Group {
  const grupo = new Group();
  columnas(e, P);
  for (let i = 1; i <= e.losas; i++) losa(e, P, i * e.m.alturaPiso);
  for (const f of e.filas) {
    rack(e, f, P);
    escalera(e, f, P);
  }
  pintura(e, P);
  P.volcar(grupo);
  grupo.add(
    placasBahia(e, P.M.bahia, tex),
    placasCodigo(e, P.M.codigo, tex),
    placasCortas(e, P.M.corto, tex),
    flechasSalida(e, P.M.salida),
  );
  if (e.losas > 0) grupo.add(letrerosMerma(e, P.M.merma));
  return grupo;
}

/* ---------- Mezanine: columnas y losas ---------- */
function columnas(e: Estructura, P: Pincel): void {
  const { estructura, placa } = P.M;
  const { pasillo, alturaPiso } = e.m;
  const alto = e.losas * alturaPiso - ESPESOR;
  if (alto <= 0) return;
  for (const x of e.ejes) {
    for (const z of [RETIRO_COLUMNA, pasillo - RETIRO_COLUMNA]) {
      P.caja(estructura, x, alto / 2, z, 0.24, alto, 0.2);
      P.caja(placa, x, 0.015, z, 0.45, 0.03, 0.42);
    }
  }
  // Bajante contra incendios, en la esquina del frente.
  P.tubo(P.M.tuberia, TUBERIA.x, 0.3, pasillo + 0.08, TUBERIA.x, alto, pasillo + 0.08, 0.08);
}

/** Una losa a la altura `y`: tablero, vigas, luminarias, tubería, barandas y una puerta por frente. */
function losa(e: Estructura, P: Pincel, y: number): void {
  const { largo, ejes } = e;
  const A = e.m.pasillo;
  const M = P.M;
  const E = M.estructura;
  P.caja(M.losa, largo / 2, y - LOSA.piso / 2, A / 2, largo, LOSA.piso, A);
  P.caja(M.tablero, largo / 2, y - LOSA.piso - LOSA.tablero / 2, A / 2, largo, LOSA.tablero, A);

  const yViga = y - ESPESOR - VIGA.alto / 2;
  for (const z of [0.09, A - 0.09]) P.vigaI(E, 'x', 0.1, largo - 0.1, z, yViga, VIGA.alto, VIGA.ala);
  for (const x of ejes) P.vigaI(E, 'z', 0.1, A - 0.1, x, yViga, VIGA.alto, VIGA.ala);
  for (const x of [0.05, largo - 0.05]) P.caja(E, x, yViga, A / 2, 0.1, VIGA.alto, A);
  // Viguetas a lo largo: no hay columnas al centro del pasillo.
  const viguetas = 8;
  for (let k = 1; k <= viguetas; k++) P.caja(E, largo / 2, y - ESPESOR - 0.1, (k * A) / (viguetas + 1), largo - 0.3, 0.2, 0.06);

  for (let k = 1; k < ejes.length; k++) {
    const x = (ejes[k] + ejes[k - 1]) / 2;
    for (const z of [LUZ, A - LUZ]) {
      P.caja(M.luminaria, x, y - 0.47, z, 1.3, 0.06, 0.13, 0, 0, 0, false);
      P.caja(M.tubo, x, y - 0.51, z, 1.2, 0.03, 0.09, 0, 0, 0, false);
    }
  }
  const yt = y - TUBERIA.bajo;
  const zt = A / 2 + TUBERIA.zDesdeCentro;
  P.tubo(M.tuberia, TUBERIA.x, yt, zt, largo - 0.4, yt, zt, TUBERIA.radio);
  P.tubo(M.tuberia, TUBERIA.x, yt, zt, TUBERIA.x, yt, A + 0.08, TUBERIA.radio);

  const hueco = PUERTA.ancho / 2 + HOLGURA_PUERTA;
  for (const [x, hacia] of [[0, 1], [largo, -1]] as const) {
    P.baranda(x + hacia * 0.05, 0.1, x + hacia * 0.05, A / 2 - hueco, y);
    P.baranda(x + hacia * 0.05, A / 2 + hueco, x + hacia * 0.05, A - 0.1, y);
    puerta(P, x, hacia, A / 2, y);
  }
}

/** Puerta de paletas basculante: hoja exterior cerrada en el borde e interior levantada. */
function puerta(P: Pincel, borde: number, hacia: number, zc: number, y: number): void {
  const mat = P.M.puerta;
  const w = PUERTA.ancho / 2;
  const { fondo, alto } = PUERTA;
  const r = 0.028;
  const arriba = y + alto + 0.55;
  const X = (d: number): number => borde + hacia * d;
  const travesano = (d: number, yy: number, radio = r): void => P.tubo(mat, X(d), yy, zc - w, X(d), yy, zc + w, radio);
  for (const z of [zc - w, zc + w]) {
    P.caja(mat, X(0.03), y + alto / 2, z, 0.06, alto, 0.06);
    P.caja(mat, X(fondo), y + alto / 2, z, 0.06, alto, 0.06);
    P.tubo(mat, X(0.03), y + alto, z, X(fondo), y + alto, z, r);
    P.tubo(mat, X(0.03), y + 0.6, z, X(fondo), y + 0.6, z, r * 0.8);
    // Brazos del pivote.
    P.tubo(mat, X(fondo), y + alto, z, X(fondo - 0.35), arriba, z, r);
    P.tubo(mat, X(fondo - 0.35), arriba, z, X(0.4), arriba, z, r);
  }
  travesano(0.03, y + 1.1);
  travesano(0.03, y + 0.55, r * 0.85);
  travesano(fondo - 0.35, arriba);
  travesano(0.4, arriba);
}

/* ---------- Rack deslizante de una fila ---------- */
function rack(e: Estructura, f: Fila, P: Pincel): void {
  const { m, alto, def } = e;
  const { parante, larguero, riel, rodillo, puerta: amarillo } = P.M;
  const s = f.lado;
  const z = (d: number): number => f.zFrente + s * d;
  // Marcos a lo largo del fondo, a no más de 1,15 m.
  const tramos = Math.ceil(m.fondo / 1.15);
  const paso = m.fondo / tramos;
  const fondos = Array.from({ length: tramos + 1 }, (_, j) => j * paso);

  const modulos = Array.from({ length: def.modulos }, (_, i) => i + 1).filter((i) => !contiene(f.escalera, i));
  // Cada marco se comparte entre canales vecinos.
  const lineas = new Set(modulos.flatMap((i) => [i - 1, i]));
  for (const i of lineas) {
    const x = i * m.modulo;
    for (const d of fondos) {
      P.caja(parante, x, alto / 2, z(d), 0.1, alto, 0.08);
      P.caja(parante, x, 0.006, z(d), 0.18, 0.012, 0.14);
    }
    // Protector amarillo en el pie, del lado de carga.
    P.caja(amarillo, x, 0.2, z(m.fondo + 0.09), 0.24, 0.4, 0.02);
    for (const o of [-1, 1]) P.caja(amarillo, x + o * 0.12, 0.2, z(m.fondo + 0.01), 0.02, 0.4, 0.18);
    for (const d of fondos.slice(1)) {
      const a = z(d - paso) + s * 0.04;
      const b = z(d) - s * 0.04;
      let sube = true;
      for (let y = 0.3; y + 1 < alto; y += 1) {
        P.barra(parante, x, sube ? y : y + 1, a, x, sube ? y + 1 : y, b, 0.03, 0.04, false);
        sube = !sube;
      }
      P.caja(parante, x, alto - 0.1, (a + b) / 2, 0.03, 0.05, paso);
    }
  }

  const giro = -s * Math.atan(m.pendiente);
  for (const i of modulos) {
    const x = (i - 0.5) * m.modulo;
    for (let piso = 1; piso <= def.pisos; piso++) {
      for (const d of fondos) P.caja(larguero, x, alturaRodillos(e, piso, d) - 0.1, z(d), m.modulo - 0.1, 0.13, 0.05);
      const yRiel = alturaRodillos(e, piso, m.fondo / 2) - 0.02;
      for (const o of [-1, 1]) P.caja(riel, x + o * (m.modulo / 2 - 0.105), yRiel, z(m.fondo / 2), 0.035, 0.08, m.fondo, giro);
      // Guías de entrada del lado de carga: centran la paleta al meterla.
      const yGuia = alturaRodillos(e, piso, m.fondo) + 0.14;
      for (const o of [-1, 1]) {
        P.barra(larguero, x + o * (m.modulo / 2 - 0.06), yGuia, z(m.fondo + 0.06), x + o * (m.modulo / 2 - 0.15), yGuia, z(m.fondo - 0.55), 0.02, 0.15);
      }
      for (let d = 0.08; d < m.fondo; d += 0.17) {
        P.cil(rodillo, x, alturaRodillos(e, piso, d), z(d), 0.03, m.modulo - 0.23, 0, Math.PI / 2, false, RODILLO);
      }
    }
  }
}

/* ---------- Escalera: dos tramos por piso con descanso hacia afuera, dentro de su hueco ---------- */
function escalera(e: Estructura, f: Fila, P: Pincel): void {
  const { m, losas } = e;
  const M = P.M;
  const E = M.estructura;
  const h = m.alturaPiso;
  const { ancho: sw, huella: t, llegada, columna: ce, ojo } = ESCALERA;
  let n = Math.ceil(h / ESCALERA.contrahuellaMax - 1e-9);
  if (n % 2) n++;
  const r = h / n;
  const porTramo = n / 2;
  const U = ojo + 2 * sw;
  // Local: x de −U a 0; la llegada toca la losa en z = 0 y la escalera crece hacia −z.
  const zLlegada = -llegada;
  const zDescanso = zLlegada - (porTramo - 1) * t;
  const zFin = zDescanso - (sw + 0.1);
  const xInterior = -(0.1 + sw / 2);
  const xExterior = -(0.2 + 1.5 * sw);

  const plataforma = (xa: number, xb: number, z0: number, z1: number, y: number): void => {
    const cx = (xa + xb) / 2;
    const w = Math.abs(xb - xa);
    P.caja(M.chapa, cx, y - 0.025, (z0 + z1) / 2, w, 0.05, z1 - z0);
    for (const z of [z0, z1]) P.caja(E, cx, y - 0.12, z, w, 0.16, 0.06);
    for (const x of [xa, xb]) P.caja(E, x, y - 0.12, (z0 + z1) / 2, 0.06, 0.16, z1 - z0);
  };
  const tramo = (x: number, y0: number, z0: number, dir: -1 | 1): void => {
    for (let k = 1; k < porTramo; k++) P.caja(M.chapa, x, y0 + k * r - 0.018, z0 + dir * (k - 0.5) * t, sw, 0.036, t + 0.025);
    const z1 = z0 + dir * (porTramo - 1) * t;
    const y1 = y0 + porTramo * r;
    for (const s of [-1, 1]) {
      const xz = x + s * (sw / 2 + 0.04);
      P.barra(E, xz, y0 + 0.13, z0, xz, y1 - 0.12, z1, 0.05, 0.26);
      for (const [sobre, radio] of [[0.95, 0.024], [0.48, 0.018]]) P.tubo(E, xz, y0 + r + sobre, z0, xz, y1 + sobre, z1, radio);
      for (const a of [0.02, 0.5, 0.98]) P.caja(E, xz, y0 + r + (y1 - y0 - r) * a + 0.45, z0 + (z1 - z0) * a, 0.04, 0.95, 0.04);
    }
  };

  const centro = ((f.escalera.desde - 1 + f.escalera.hasta) / 2) * m.modulo;
  const girada = f.lado > 0;
  P.girado(girada ? Math.PI : 0, centro + (girada ? -U / 2 : U / 2), 0, f.zLosa, () => {
    const alto = losas * h;
    for (const x of [-U, -0.1]) {
      for (const z of [-0.07, zFin]) {
        P.caja(E, x, alto / 2, z, ce, alto, ce);
        P.caja(M.placa, x, 0.0125, z, ce + 0.16, 0.025, ce + 0.16);
      }
    }
    for (let i = 1; i <= losas; i++) {
      const y0 = (i - 1) * h;
      const yDescanso = y0 + porTramo * r;
      const y1 = i * h;
      tramo(xExterior, y0, zLlegada, -1);
      plataforma(-0.1, -U, zFin, zDescanso, yDescanso);
      tramo(xInterior, yDescanso, zDescanso, 1);
      plataforma(0, -U, zLlegada, 0, y1);
      P.baranda(-0.1, zFin + 0.03, -U, zFin + 0.03, yDescanso);
      for (const x of [-U + 0.03, -0.13]) P.baranda(x, zFin, x, zDescanso, yDescanso);
      // La llegada queda abierta hacia la losa y cerrada a los costados.
      for (const x of [-U + 0.03, -0.03]) P.baranda(x, zLlegada, x, 0, y1);
      // Arriba ya no sale otro tramo: se cierra su vano.
      if (i === losas) P.baranda(-(0.2 + sw), zLlegada + 0.03, -U, zLlegada + 0.03, y1);
    }
  });
}

/* ---------- Pintura del piso: bordes de los racks y tramos de la franja del centro ---------- */
function pintura(e: Estructura, P: Pincel): void {
  const { largo, m } = e;
  const linea = (x: number, y: number, z: number, sx: number, sz: number): void => P.caja(P.M.linea, x, y, z, sx, 0.008, sz, 0, 0, 0, false);
  for (let l = 0; l < e.def.pisos; l++) {
    const y = l * m.alturaPiso + 0.006;
    for (const { desde, hasta } of e.def.franjas) {
      const x0 = (desde - 1) * m.modulo;
      const x1 = hasta * m.modulo;
      for (const s of [-1, 1]) linea((x0 + x1) / 2, y, m.pasillo / 2 + (s * m.franja) / 2, x1 - x0, 0.09);
      for (const x of [x0, x1]) linea(x, y, m.pasillo / 2, 0.09, m.franja - 0.09);
    }
    for (const z of [-0.05, m.pasillo + 0.05]) linea(largo / 2, y, z, largo, 0.09);
  }
}

/* ---------- Señales: rectángulos con textura, una malla por tipo ---------- */
type V3 = readonly [number, number, number];

interface Cuadro {
  readonly centro: V3;
  /** Medio ancho y medio alto como vectores: hacia la derecha y hacia arriba del dibujo. */
  readonly derecha: V3;
  readonly arriba: V3;
  readonly uv: RectUv;
}

function malla(cuadros: readonly Cuadro[], mat: Material): Mesh {
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  cuadros.forEach(({ centro: c, derecha: d, arriba: a, uv: [u0, v0, u1, v1] }, i) => {
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      for (let k = 0; k < 3; k++) pos.push(c[k] + sx * d[k] + sy * a[k]);
      uvs.push(sx < 0 ? u0 : u1, sy < 0 ? v0 : v1);
    }
    const b = i * 4;
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const o = new Mesh(geo, mat);
  o.receiveShadow = true;
  return o;
}

/** Placa de `tam` metros con el centro en (x, y, z); `sentido` = hacia dónde se lee, en x. */
const placa = (x: number, y: number, z: number, sentido: number, tam: readonly [number, number], uv: RectUv, escala = 1): Cuadro => ({
  centro: [x, y, z],
  derecha: [(sentido * tam[0] * escala) / 2, 0, 0],
  arriba: [0, (tam[1] * escala) / 2, 0],
  uv,
});

const centroCanal = (e: Estructura, c: Canal): number => (c.modulo - 0.5) * e.m.modulo;
const filaDe = (e: Estructura, c: Canal): Fila => e.filas[c.fila === 'impar' ? 0 : 1];

/** Sitio de las placas del pasillo: en la viga de encima o, en el último piso, en el larguero. */
function sitioPasillo(e: Estructura, c: Canal): { enViga: boolean; y: number; z: number; sentido: number } {
  const f = filaDe(e, c);
  const enViga = c.piso <= e.losas;
  return {
    enViga,
    // En la viga, el borde de arriba de las placas; en el larguero, su centro.
    y: enViga ? c.piso * e.m.alturaPiso - ESPESOR - 0.03 : alturaRodillos(e, c.piso, 0) + 0.05,
    z: enViga ? f.zLosa - f.lado * 0.19 : f.zFrente - f.lado * 0.05,
    sentido: -f.lado,
  };
}

/** Número de cada bahía, en el pasillo. También en los canales sin código. */
function placasBahia(e: Estructura, mat: Material, tex: Texturas): Mesh {
  const cuadros = e.canales.map((c) => {
    const { enViga, y, z, sentido } = sitioPasillo(e, c);
    const x = centroCanal(e, c);
    const uv = tex.bahias.uv(c.bahia);
    return enViga
      ? placa(x, y - PLACA.bahia[1] / 2, z, sentido, PLACA.bahia, uv)
      : placa(x - sentido * 0.45, y, z, sentido, PLACA.bahia, uv, PLACA.enLinea);
  });
  return malla(cuadros, mat);
}

/** Código completo de cada ubicación: una placa en el pasillo y otra en el lado de carga. */
function placasCodigo(e: Estructura, mat: Material, tex: Texturas): Mesh {
  const cuadros = e.canales.flatMap((c) => {
    if (c.codigo === null) return [];
    const { enViga, y, z, sentido } = sitioPasillo(e, c);
    const x = centroCanal(e, c);
    const uv = tex.codigos.uv(c.codigo);
    const alto = PLACA.codigo[1];
    const pasillo = enViga
      ? placa(x, y - PLACA.bahia[1] - PLACA.separacion - alto / 2, z, sentido, PLACA.codigo, uv)
      : placa(x + sentido * 0.165, y, z, sentido, PLACA.codigo, uv, PLACA.enLinea);
    const carga = sitioCarga(e, c);
    return [pasillo, placa(x, carga.y - PLACA.corto[1] / 2 - PLACA.separacion - alto / 2, carga.z, carga.sentido, PLACA.codigo, uv)];
  });
  return malla(cuadros, mat);
}

/** Código corto de cada ubicación (02-10), sobre el larguero del lado de carga. */
function placasCortas(e: Estructura, mat: Material, tex: Texturas): Mesh {
  const cuadros = e.canales.flatMap((c) => {
    if (c.codigo === null) return [];
    const { y, z, sentido } = sitioCarga(e, c);
    return [placa(centroCanal(e, c), y, z, sentido, PLACA.corto, tex.cortos.uv(c.codigo))];
  });
  return malla(cuadros, mat);
}

/** Centro de la placa azul en el lado de carga; se lee desde afuera. */
function sitioCarga(e: Estructura, c: Canal): { y: number; z: number; sentido: number } {
  const f = filaDe(e, c);
  return { y: alturaRodillos(e, c.piso, e.m.fondo) - 0.1, z: f.zFrente + f.lado * (e.m.fondo + 0.06), sentido: f.lado };
}

/** Flechas de salida del piso, una por corredor cada 12 módulos, hacia el centro del mezanine. */
function flechasSalida(e: Estructura, mat: Material): Mesh {
  const { m, def } = e;
  const corredor = (m.pasillo - m.franja) / 4;
  const cuadros: Cuadro[] = [];
  for (let l = 0; l < def.pisos; l++) {
    for (let i = 6; i < def.modulos; i += 12) {
      const s = i < def.modulos / 2 ? 1 : -1;
      for (const z of [corredor, m.pasillo - corredor]) {
        cuadros.push({ centro: [i * m.modulo, l * m.alturaPiso + 0.012, z], derecha: [s * 0.6, 0, 0], arriba: [0, 0, -s * 0.25], uv: UV_ENTERO });
      }
    }
  }
  return malla(cuadros, mat);
}

/** Letrero «Zona de merma» colgado bajo cada losa, cerca del frente, con una cara hacia cada lado. */
function letrerosMerma(e: Estructura, mat: Material): Mesh {
  const { m } = e;
  const cuadros: Cuadro[] = [];
  for (let i = 1; i <= e.losas; i++) {
    for (const s of [-1, 1]) {
      cuadros.push({
        centro: [4 * m.modulo + s * 0.01, i * m.alturaPiso - 0.72, m.pasillo / 2 - 0.35],
        derecha: [0, 0, -s * 0.375],
        arriba: [0, 0.31, 0],
        uv: UV_ENTERO,
      });
    }
  }
  return malla(cuadros, mat);
}
