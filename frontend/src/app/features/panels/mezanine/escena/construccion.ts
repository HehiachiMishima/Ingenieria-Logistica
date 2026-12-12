import { BufferAttribute, BufferGeometry, Group, Material, Mesh } from 'three';
import { Bloque, FilaTorre, GeometriaTorre, HOLGURA_PUERTA, RETIRO_COLUMNA, alturaRodillos, modulosFranja } from '../data/torre';
import { Ubicacion, ubicacionesTorre } from '../data/ubicaciones';
import { CIL8, Pincel, RODILLO } from './pincel';
import { PACKS, Texturas, VARIANTES, hash } from './texturas';

/** Losa horizontal: tramo [x0, x1] × [z0, z1] con su cara superior a la altura y. */
type Losa = readonly [x0: number, x1: number, z0: number, z1: number, y: number];

/**
 * Construye la torre de picking a partir de su geometría: solo la estructura, sin nave (techo ni
 * muros). Casi todo se dibuja por instancias agrupadas por pieza y material; las caras de las losas,
 * que llevan textura a escala, van en dos mallas para todas las losas.
 */
export function construirTorre(g: GeometriaTorre, pincel: Pincel, tex: Texturas): Group {
  const grupo = new Group();
  const losas: Losa[] = [];
  mezanine(g, pincel, losas);
  for (const f of g.filas) filaDeslizante(g, f, f.nombre === 'B' ? 1 : 2, pincel);
  for (const u of g.huecos) pincel.girado(u.rot, u.ox, 0, u.oz, () => escalera(g, pincel));
  puertas(g, pincel);
  lineasPiso(g, pincel);
  franjas(g, pincel);
  if (g.def.ocupacion > 0) preparacion(g, pincel);
  letrero(g, pincel, tex);
  const ubicaciones = ubicacionesTorre(g);
  barrasDePlacas(ubicaciones, g, pincel);
  pincel.volcar(grupo);
  const esp = g.m.losa.espesor;
  grupo.add(carasLosas(losas, 0, pincel.M.losa, 0.7), carasLosas(losas, -esp, pincel.M.bajoLosa, 0.5));
  grupo.add(placas(ubicaciones, g, pincel, tex));
  return grupo;
}

/**
 * Cuerpo de una losa (acero, entre sus dos caras) y su tramo para las caras. El cuerpo queda 2 mm
 * por dentro de cada cara para que no se pisen al dibujarse.
 */
function losa(g: GeometriaTorre, P: Pincel, losas: Losa[], x0: number, x1: number, z0: number, z1: number, y: number): void {
  const esp = g.m.losa.espesor;
  P.caja(P.M.estructura, (x0 + x1) / 2, y - esp / 2, (z0 + z1) / 2, x1 - x0, esp - 0.004, z1 - z0);
  losas.push([x0, x1, z0, z1, y]);
}

/**
 * Una cara horizontal por losa (arriba con dy = 0, abajo con dy = −espesor), todas en una malla.
 * La textura va en metros (`escala` m por repetición), así sigue continua entre losas vecinas.
 */
function carasLosas(losas: readonly Losa[], dy: number, mat: Material, escala: number): Mesh {
  const arriba = dy === 0;
  const pos = new Float32Array(losas.length * 12);
  const uv = new Float32Array(losas.length * 8);
  const nor = new Float32Array(losas.length * 12);
  const idx: number[] = [];
  losas.forEach(([x0, x1, z0, z1, y], i) => {
    [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].forEach(([x, z], k) => {
      pos.set([x, y + dy, z], i * 12 + k * 3);
      nor.set([0, arriba ? 1 : -1, 0], i * 12 + k * 3);
      uv.set([x / escala, z / escala], i * 8 + k * 2);
    });
    // Sentido antihorario visto desde el lado al que mira la cara.
    const b = i * 4;
    idx.push(...(arriba ? [b, b + 3, b + 2, b, b + 2, b + 1] : [b, b + 1, b + 2, b, b + 2, b + 3]));
  });
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('normal', new BufferAttribute(nor, 3));
  geo.setAttribute('uv', new BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const malla = new Mesh(geo, mat);
  malla.castShadow = malla.receiveShadow = true;
  return malla;
}

/** Tramos (en x) de una fila con cortes o vacíos: ahí la losa queda abierta y lleva baranda. */
function tramosAbiertos(celdas: readonly Bloque[], pitch: number): [number, number][] {
  const out: [number, number][] = [];
  let inicio: number | null = null;
  celdas.forEach((c, p) => {
    if (c === 'K' || c === 'V') {
      if (inicio === null) inicio = p;
    } else if (inicio !== null) {
      out.push([inicio * pitch, p * pitch]);
      inicio = null;
    }
  });
  if (inicio !== null) out.push([inicio * pitch, celdas.length * pitch]);
  return out;
}

/** Columna cuadrada con su placa base y pernos. */
function columna(g: GeometriaTorre, P: Pincel, x: number, z: number, alto: number): void {
  const { columna: c, placa } = g.m.perfiles;
  const M = P.M;
  P.caja(M.estructura, x, alto / 2, z, c, alto, c);
  P.caja(M.placa, x, 0.0125, z, placa, 0.025, placa);
  const s = placa / 2 - 0.06;
  for (const [dx, dz] of [[-s, -s], [s, -s], [-s, s], [s, s]]) {
    P.cil(M.negro, x + dx, 0.045, z + dz, 0.014, 0.05, 0, 0, false, CIL8);
  }
}

/** Cartela (rodilla) bajo la viga de una losa: de la columna hacia (dx, dz). */
function cartela(g: GeometriaTorre, P: Pincel, x: number, z: number, y: number, dx: number, dz: number): void {
  const yb = y - g.m.losa.espesor - g.m.perfiles.vigaBorde.alto;
  P.barra(P.M.estructura, x + dx * 0.1, yb - 0.7, z + dz * 0.1, x + dx * 0.8, yb, z + dz * 0.8, 0.07, 0.07);
}

/** Del centro del pasillo a los costados de las puertas de paletas de un frente: van a los dos lados de su columna. */
function costadosPuerta(g: GeometriaTorre): readonly [cerca: number, lejos: number] {
  const cerca = g.m.perfiles.columna / 2 + HOLGURA_PUERTA;
  return [cerca, cerca + g.m.puerta.ancho];
}

/* ---------- Mezanine: columnas, losas, vigas y barandas del pasillo ---------- */
function mezanine(g: GeometriaTorre, P: Pincel, losas: Losa[]): void {
  const { N, h, A, Lt, pitch, m, ejes } = g;
  const M = P.M;
  const E = M.estructura;
  const esp = m.losa.espesor;
  const vb = m.perfiles.vigaBorde;
  const co = m.perfiles.correa;
  const Htop = N * h;
  const zc = A / 2;
  // Tres líneas de columnas, en los mismos ejes: los dos bordes y el centro. Los bordes suman una en
  // cada corte, donde se amarra su marco. `dz`: hacia dónde salen las vigas transversales.
  const cortes = g.filas[0].celdas.flatMap((c, p) => (c === 'K' ? [(p + 0.5) * pitch] : []));
  const lineas = [
    ...g.filas.map((f) => ({ z: f.zLosa - f.lado * RETIRO_COLUMNA, xs: [...ejes, ...cortes], dz: [-f.lado] })),
    { z: zc, xs: ejes, dz: [-1, 1] },
  ];
  for (const { z, xs } of lineas) for (const x of xs) columna(g, P, x, z, Htop - esp);
  const interiores = ejes.slice(1, -1);
  const correas = Array.from({ length: g.n - 1 }, (_, i) => (i + 1) * pitch).filter((x) => interiores.every((e) => Math.abs(e - x) > co.ancho));
  const [cerca, lejos] = costadosPuerta(g);
  for (let i = 1; i <= N; i++) {
    const y = i * h;
    const yv = y - esp - vb.alto / 2;
    losa(g, P, losas, 0, Lt, 0, A, y);
    // Vigas a lo largo (bordes y centro), una transversal por eje de columnas y, entre ellas, una correa por módulo.
    for (const z of [0.09, zc, A - 0.09]) P.vigaI(E, 'x', 0, Lt, z, yv, vb.alto, vb.ancho);
    for (const x of [0.09, ...interiores, Lt - 0.09]) P.vigaI(E, 'z', 0.18, A - 0.18, x, yv, vb.alto, vb.ancho);
    for (const x of correas) P.caja(E, x, y - esp - co.alto / 2, zc, co.ancho, co.alto, A - 0.34);
    // Ménsulas: la losa también se apoya en los parantes del deslizante.
    for (const f of g.filas) {
      const za = f.zFrente;
      const zb = f.zLosa - f.lado * 0.09;
      for (const p of f.lineas) P.caja(E, p * pitch, yv - 0.04, (za + zb) / 2, 0.08, 0.14, Math.abs(za - zb));
    }
    // Cartelas de cada columna bajo sus vigas, a lo largo y a lo ancho.
    for (const { z, xs, dz } of lineas) {
      for (const x of xs) {
        if (x > 0.6) cartela(g, P, x, z, y, -1, 0);
        if (x < Lt - 0.6) cartela(g, P, x, z, y, 1, 0);
      }
      for (const x of ejes) for (const d of dz) cartela(g, P, x, z, y, 0, d);
    }
    // Luminarias bajo la losa: una línea en cada medio pasillo, entre ejes de columnas.
    for (let k = 1; k < ejes.length; k++) {
      const x = (ejes[k - 1] + ejes[k]) / 2;
      for (const z of [A / 4, (3 * A) / 4]) {
        P.cil(M.lampCaja, x, y - 0.42, z, 0.23, 0.1, 0, 0, false);
        P.cil(M.lampLuz, x, y - 0.476, z, 0.2, 0.014, 0, 0, false);
      }
    }
    // Barandas en los cortes y vacíos de cada fila y en los extremos, salvo en las puertas.
    for (const f of g.filas) {
      for (const [a, b] of tramosAbiertos(f.celdas, pitch)) P.barandaConHuecos('x', f.zLosa - f.lado * 0.03, a, b, y, []);
    }
    // Entre las dos puertas cierra la columna del centro; la última losa no la tiene y lleva baranda.
    const medio = i < N ? 0 : cerca;
    const huecos: [number, number][] = g.def.puertas ? [[zc - lejos, zc - medio], [zc + medio, zc + lejos]] : [];
    for (const x of [0.03, Lt - 0.03]) P.barandaConHuecos('z', x, 0, A, y, huecos);
  }
}

/* ---------- Frentes: en cada losa, dos puertas de paletas, una a cada lado de la columna del centro ---------- */
function puertas(g: GeometriaTorre, P: Pincel): void {
  if (!g.def.puertas) return;
  const [cerca, lejos] = costadosPuerta(g);
  for (let i = 1; i <= g.N; i++) {
    for (const lado of [-1, 1]) {
      const z = g.A / 2 + (lado * (cerca + lejos)) / 2;
      puertaPaletas(P, 0, 1, z, i * g.h, g.m.puerta);
      puertaPaletas(P, g.Lt, -1, z, i * g.h, g.m.puerta);
    }
  }
}

/**
 * Puerta de paletas basculante en el borde de una losa: hoja exterior cerrada en el borde
 * (x = xE) e interior abierta arriba, `fondo` metros hacia adentro (sentido `hacia`).
 */
function puertaPaletas(P: Pincel, xE: number, hacia: number, zc: number, y: number, pu: { ancho: number; fondo: number; alto: number }): void {
  const Am = P.M.amarillo;
  const gw = pu.ancho / 2;
  const gd = pu.fondo;
  const gh = pu.alto;
  const r = 0.028;
  const X = (d: number): number => xE + hacia * d;
  for (const dz of [-gw, gw]) {
    const z = zc + dz;
    P.caja(Am, X(0.03), y + gh / 2, z, 0.06, gh, 0.06);
    P.caja(Am, X(gd), y + gh / 2, z, 0.06, gh, 0.06);
    P.tubo(Am, X(0.03), y + gh, z, X(gd), y + gh, z, r);
    P.tubo(Am, X(0.03), y + 0.6, z, X(gd), y + 0.6, z, r * 0.8);
    P.tubo(Am, X(0.03), y + 0.6, z, X(gd - 0.5), y + gh, z, r * 0.7);
    P.caja(Am, X(gd / 2), y + 0.08, z, gd, 0.16, 0.012);
    // Brazos del pivote.
    P.tubo(Am, X(gd), y + gh, z, X(gd - 0.35), y + gh + 0.55, z, r);
    P.tubo(Am, X(gd - 0.35), y + gh + 0.55, z, X(0.4), y + gh + 0.55, z, r);
  }
  // Hoja exterior (cerrada) y hoja interior (abierta, arriba).
  P.tubo(Am, X(0.03), y + 1.1, zc - gw, X(0.03), y + 1.1, zc + gw, r);
  P.tubo(Am, X(0.03), y + 0.55, zc - gw, X(0.03), y + 0.55, zc + gw, r * 0.85);
  for (const dz of [-0.3, 0.3]) P.caja(Am, X(0.03), y + 0.83, zc + dz, 0.035, 0.55, 0.035);
  P.tubo(Am, X(gd - 0.35), y + gh + 0.55, zc - gw, X(gd - 0.35), y + gh + 0.55, zc + gw, r);
  P.tubo(Am, X(0.4), y + gh + 0.55, zc - gw, X(0.4), y + gh + 0.55, zc + gw, r);
  P.tubo(Am, X(gd), y + gh, zc - gw, X(gd), y + gh, zc + gw, r);
}

/* ---------- Escalera en coordenadas locales: torre con descanso por piso, llegada en z = 0 ---------- */
function escalera(g: GeometriaTorre, P: Pincel): void {
  const { N, h } = g;
  const { sw, r, n1, t, Ut, zF, zP, zLf, zLb } = g.esc;
  const ce = g.m.perfiles.columnaEscalera;
  const M = P.M;
  const E = M.estructura;
  const X = (u: number): number => -u;
  const uI = 0.1 + sw / 2;
  const uO = 0.2 + 1.5 * sw;
  const Htop = N * h;
  for (const [u, z] of [[Ut, zP - 0.07], [0.1, zP - 0.07], [Ut, zLb], [0.1, zLb]]) {
    P.caja(E, X(u), Htop / 2, z, ce, Htop, ce);
    P.caja(M.placa, X(u), 0.0125, z, ce + 0.16, 0.025, ce + 0.16);
  }
  const plataforma = (u0: number, u1: number, z0: number, z1: number, y: number): void => {
    const xa = X(u0);
    const xb = X(u1);
    const cx = (xa + xb) / 2;
    const w = Math.abs(xb - xa);
    P.caja(M.chapa, cx, y - 0.025, (z0 + z1) / 2, w, 0.05, z1 - z0);
    P.caja(E, cx, y - 0.12, z0, w, 0.16, 0.06);
    P.caja(E, cx, y - 0.12, z1, w, 0.16, 0.06);
    P.caja(E, X(u1), y - 0.12, (z0 + z1) / 2, 0.06, 0.16, z1 - z0);
    P.caja(E, X(u0), y - 0.12, (z0 + z1) / 2, 0.06, 0.16, z1 - z0);
  };
  const tramo = (uc: number, y0: number, zInicio: number, dir: number): void => {
    for (let k = 1; k <= n1 - 1; k++) P.caja(M.peldano, X(uc), y0 + k * r - 0.018, zInicio + dir * (k - 0.5) * t, sw, 0.036, t + 0.025);
    const zTop = zInicio + dir * (n1 - 1) * t;
    const yTop = y0 + n1 * r;
    const zBot = zInicio + (dir * (0.25 - r) * t) / r;
    for (const s of [-1, 1]) {
      const u = uc + s * (sw / 2 + 0.035);
      P.barra(E, X(u), y0 + 0.13, zBot, X(u), yTop - 0.12, zTop, 0.05, 0.26);
      const ur = uc + s * (sw / 2 + 0.045);
      P.tubo(E, X(ur), y0 + r + 0.95, zInicio, X(ur), yTop + 0.95, zTop, 0.021);
      P.tubo(E, X(ur), y0 + r + 0.48, zInicio, X(ur), yTop + 0.48, zTop, 0.016);
      for (const f of [0.02, 0.5, 0.98]) {
        const zz = zInicio + (zTop - zInicio) * f;
        const yy = y0 + r + (yTop - y0 - r) * f;
        P.caja(E, X(ur), yy + 0.45, zz, 0.04, 0.95, 0.04);
      }
    }
  };
  for (let i = 1; i <= N; i++) {
    const y0 = (i - 1) * h;
    const yL = y0 + n1 * r;
    const y1 = i * h;
    tramo(uO, y0, zF, -1);
    plataforma(0.1, Ut, zLb, zLf, yL);
    tramo(uI, yL, zLf, +1);
    plataforma(0, Ut, zF, zP, y1);
    const bx = (u0: number, u1: number, z: number, y: number): void => P.baranda(X(u0), z, X(u1), z, y);
    const bz = (u: number, z0: number, z1: number, y: number): void => P.baranda(X(u), z0, X(u), z1, y);
    bx(0.1, Ut, zLb + 0.03, yL);
    bz(Ut - 0.03, zLb, zLf, yL);
    bz(0.13, zLb, zLf, yL);
    // La llegada se abre hacia la losa (z = 0) y queda cerrada a los costados.
    bz(0.03, zF, zP, y1);
    bz(Ut - 0.03, zF, zP, y1);
    if (i === N) bx(0.2 + sw, Ut, zF + 0.03, y1);
  }
  // Carteles en la columna de la losa que queda junto a la escalera, mirando al pasillo.
  const zCartel = RETIRO_COLUMNA + g.m.perfiles.columna / 2 + 0.01;
  P.plano(M.obligatorio, X(Ut), 1.6, zCartel, 0.3, 0.42);
  P.plano(M.salida, X(Ut), 2.25, zCartel, 0.5, 0.2);
}

/* ---------- Fila de deslizante: parantes, largueros, canales y cortes ---------- */
function filaDeslizante(g: GeometriaTorre, f: FilaTorre, id: number, P: Pincel): void {
  const { N, h, pitch, Dr, pend, Hr, pal, m } = g;
  const M = P.M;
  const lado = f.lado;
  const zF = f.zFrente;
  const zK = f.zFondo;
  const th = lado < 0 ? Math.atan(pend) : -Math.atan(pend);
  const yL = (l: number, z: number): number => alturaRodillos(g, l, Math.abs(z - zF));
  const nfz = Math.max(2, Math.ceil(Dr / 1.15) + 1);
  const zf = Array.from({ length: nfz }, (_, j) => zF + (lado * j * Dr) / (nfz - 1));
  const pa = m.perfiles.parante;
  const lg = m.perfiles.larguero;
  // Parantes, arriostres y protectores del lado de carga.
  for (const p of f.lineas) {
    const x = p * pitch;
    for (const z of zf) {
      P.caja(M.galv, x, Hr / 2, z, pa.ancho, Hr, pa.alto);
      P.caja(M.galv, x, 0.006, z, 0.16, 0.012, 0.13);
    }
    P.caja(M.amarillo, x, 0.22, zK + lado * 0.02, 0.15, 0.44, 0.12);
    for (let j = 0; j < nfz - 1; j++) {
      const za = zf[j];
      const zc = zf[j + 1];
      let sube = true;
      for (let y = 0.25; y + 1.05 < Hr; y += 1.05) {
        P.barra(M.galv, x, sube ? y : y + 1.05, za + lado * 0.04, x, sube ? y + 1.05 : y, zc - lado * 0.04, 0.03, 0.035, false);
        sube = !sube;
      }
      P.caja(M.galv, x, 0.18, (za + zc) / 2, 0.03, 0.04, Math.abs(za - zc));
      P.caja(M.galv, x, Hr - 0.1, (za + zc) / 2, 0.03, 0.04, Math.abs(za - zc));
    }
  }
  // Largueros azules por nivel.
  for (const [a, b] of f.bahias) {
    for (let l = 0; l <= N; l++) {
      for (const z of zf) P.caja(M.azul, ((a + b) / 2) * pitch, yL(l, z) - m.canal.bajoLarguero, z, (b - a) * pitch - pa.ancho, lg.alto, lg.ancho);
    }
  }
  // Canales: rieles, rodillos, guías de entrada, tope y paletas.
  const zm = (zF + zK) / 2;
  const railOff = pitch / 2 - 0.105;
  const rodLen = pitch - 0.2;
  const ocupacion = g.def.ocupacion;
  f.celdas.forEach((c, p) => {
    if (c !== 'C') return;
    const xc = (p + 0.5) * pitch;
    for (let l = 0; l <= N; l++) {
      const canal = id * 100000 + p * 10 + l;
      for (const s of [-1, 1]) {
        P.caja(M.galv, xc + s * railOff, yL(l, zm) - 0.02, zm, 0.035, 0.08, Dr, th);
        P.caja(M.amarillo, xc + s * (railOff + 0.01), yL(l, zK) + 0.05, zK + lado * 0.12, 0.012, 0.09, 0.24, 0, -lado * s * 0.3);
      }
      const nr = Math.floor(Dr / 0.16);
      for (let i = 0; i < nr; i++) {
        const z = zF + lado * (0.08 + i * 0.16);
        P.cil(M.rodillo, xc, yL(l, z), z, m.canal.radioRodillo, rodLen, 0, Math.PI / 2, false, RODILLO);
      }
      P.caja(M.amarillo, xc, yL(l, zF) + 0.07, zF - lado * 0.02, rodLen + 0.02, 0.08, 0.04);
      let cuantas = 0;
      for (let j = 0; j < g.def.paletasPorCanal; j++) if (hash(canal, j, 7) < ocupacion) cuantas++;
      const variante = Math.floor(hash(canal, 1) * PACKS);
      const alto = Math.min(m.paleta.altoMin + hash(canal, 2) * (m.paleta.altoMax - m.paleta.altoMin), h - 0.75);
      // Las paletas bajan por la pendiente hasta el frente de picking.
      for (let j = 0; j < cuantas; j++) {
        const zc = zF + lado * (0.2 + pal.d / 2 + j * (pal.d + 0.1));
        P.paleta(xc, yL(l, zc) + m.canal.radioRodillo, zc, alto, variante, th, pal.w, pal.d);
      }
    }
  });
  // Cortes entre bloques: marco arriostrado con columna de la estructura.
  const E = M.estructura;
  const vc = m.perfiles.vigaCorte;
  const zCol = f.zLosa - lado * RETIRO_COLUMNA;
  f.celdas.forEach((c, p) => {
    if (c !== 'K') return;
    const x = (p + 0.5) * pitch;
    columna(g, P, x, zK, Hr);
    const ys = [0.3];
    for (let i = 1; i <= N; i++) ys.push(i * h - 0.24);
    for (let i = 1; i <= N; i++) P.vigaI(E, 'z', Math.min(zCol, zK), Math.max(zCol, zK), x, i * h - 0.24, vc.alto, vc.ancho);
    for (let i = 0; i < ys.length - 1; i++) {
      const ya = ys[i];
      const yb = ys[i + 1] - 0.15;
      P.barra(E, x, ya, zCol + lado * 0.1, x, yb, zK - lado * 0.1, 0.08, 0.08);
      P.barra(E, x, yb, zCol + lado * 0.1, x, ya, zK - lado * 0.1, 0.08, 0.08);
    }
    P.barrera(x - 1.0, zK + lado * 0.55, x + 1.0, zK + lado * 0.55);
  });
}

/* ---------- Piso: líneas de los pasillos de carga ---------- */
function lineasPiso(g: GeometriaTorre, P: Pincel): void {
  const { Lt, zMin, zMax } = g;
  const zc0 = zMin - 0.6;
  const zc1 = zMax + 0.6;
  P.discontinua(-8, Lt + 8, zc0);
  P.discontinua(-8, Lt + 8, zc1);
  P.discontinua(-8, Lt + 8, zc0 - 3.8);
  P.discontinua(-8, Lt + 8, zc1 + 3.8);
}

/** Grosor de la franja pintada y su alto sobre la losa. */
const FRANJA = { grosor: 0.006, sobre: 0.004 };

/* ---------- Franja amarilla de cada nivel: encierra las dos filas de paletas del centro del pasillo ---------- */
function franjas(g: GeometriaTorre, P: Pincel): void {
  const { A, h, pitch, zFranja, m } = g;
  const ancho = m.franja;
  g.def.franjas.forEach(({ desde, hasta }, l) => {
    const y = l * h + FRANJA.sobre;
    const x0 = (desde - 1) * pitch;
    const x1 = hasta * pitch;
    const linea = (x: number, z: number, largo: number, fondo: number): void =>
      P.caja(P.M.linea, x, y, z, largo, FRANJA.grosor, fondo, 0, 0, 0, false);
    for (const lado of [-1, 1]) linea((x0 + x1) / 2, A / 2 + lado * zFranja, x1 - x0, ancho);
    // Las puntas cierran entre las dos líneas largas, sin pisarlas.
    for (const x of [x0 + ancho / 2, x1 - ancho / 2]) linea(x, A / 2, ancho, 2 * zFranja - ancho);
  });
}

/* ---------- Paletas en el piso, en las ubicaciones de la franja ---------- */
function preparacion(g: GeometriaTorre, P: Pincel): void {
  const { A, N, h, pitch, pal, m } = g;
  for (let l = 0; l <= N; l++) {
    for (const p of modulosFranja(g, l)) {
      for (const lado of [-1, 1]) {
        const id = 300000 + p * 10 + l;
        if (hash(id, lado, 7) >= g.def.ocupacion) continue;
        const alto = m.paleta.altoMin + hash(id, lado, 2) * (m.paleta.altoMax - m.paleta.altoMin);
        const z = A / 2 + lado * (m.perfiles.columna / 2 + pal.d / 2);
        P.paleta((p + 0.5) * pitch, l * h, z, alto, Math.floor(hash(id, lado, 1) * VARIANTES.length), 0, pal.w, pal.d);
      }
    }
  }
}

/* ---------- Letrero de la zona, en el canto de la primera losa, entre una puerta y la columna del borde ---------- */
function letrero(g: GeometriaTorre, P: Pincel, tex: Texturas): void {
  if (g.N < 1) return;
  const { A, h } = g;
  const M = P.M;
  const cara = M.letrero.clone();
  cara.color.set(0xffffff);
  cara.map = tex.letrero(g.def.nombre.trim() || 'Mezanine');
  const desde = A / 2 + costadosPuerta(g)[1];
  const hasta = A - RETIRO_COLUMNA - g.m.perfiles.columna / 2;
  const w = Math.min(2.5, hasta - desde - 0.1);
  const alto = w * 0.292;
  const z = (desde + hasta) / 2;
  // Apoya en el canto de la losa y su viga: tapa la viga y asoma un poco sobre el piso.
  const y = h + 0.08 - alto / 2;
  // Chapa roja de 4 cm y, en su cara hacia afuera (−x), el texto.
  P.caja(M.letrero, -0.025, y, z, 0.04, alto, w);
  P.plano(cara, -0.046, y, z, w, alto, -Math.PI / 2);
}

/** Barra de la que cuelga cada placa que va al medio del nivel: de parante a parante, tras la placa. */
const BARRA_PLACA = { alto: 0.04, fondo: 0.03, tras: 0.01 };

function barrasDePlacas(lista: readonly Ubicacion[], g: GeometriaTorre, P: Pincel): void {
  const { alto, fondo, tras } = BARRA_PLACA;
  for (const u of lista) {
    if (!u.barra) continue;
    const y = u.y + g.m.etiqueta.alto / 2 - alto / 2 - tras;
    P.caja(P.M.galv, u.x, y, u.z - u.mira * (fondo / 2 + tras), u.barra, alto, fondo);
  }
}

/**
 * Placas de ubicación (ver `ubicacionesTorre`): un rectángulo por ubicación, de pie en la cara de
 * carga del deslizante o echado en el piso junto a la franja. Todas van en una malla con su atlas.
 */
function placas(lista: readonly Ubicacion[], g: GeometriaTorre, P: Pincel, tex: Texturas): Mesh {
  const atlas = tex.etiquetas(lista.map((u) => u.codigo));
  const { ancho, alto } = g.m.etiqueta;
  const pos = new Float32Array(lista.length * 12);
  const nor = new Float32Array(lista.length * 12);
  const uv = new Float32Array(lista.length * 8);
  const idx: number[] = [];
  lista.forEach((u, i) => {
    const [u0, v0, u1, v1] = atlas.celda(i);
    const echada = u.sitio === 'franja';
    // Vista de frente, la derecha está hacia `mira` en x; esquinas en sentido antihorario.
    const esquinas = [
      [-1, -1, u0, v0],
      [1, -1, u1, v0],
      [1, 1, u1, v1],
      [-1, 1, u0, v1],
    ];
    esquinas.forEach(([sx, sy, s, t], k) => {
      const x = u.x + (u.mira * sx * ancho) / 2;
      const sube = (sy * alto) / 2;
      // Echada, lo alto del texto se aleja de quien la lee desde el corredor.
      pos.set(echada ? [x, u.y, u.z - u.mira * sube] : [x, u.y + sube, u.z], i * 12 + k * 3);
      nor.set(echada ? [0, 1, 0] : [0, 0, u.mira], i * 12 + k * 3);
      uv.set([s, t], i * 8 + k * 2);
    });
    const b = i * 4;
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('normal', new BufferAttribute(nor, 3));
  geo.setAttribute('uv', new BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mat = P.M.etiqueta.clone();
  mat.map = atlas.textura;
  const malla = new Mesh(geo, mat);
  malla.receiveShadow = true;
  return malla;
}
