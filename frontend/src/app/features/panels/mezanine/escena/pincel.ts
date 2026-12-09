import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  Euler,
  Group,
  InstancedMesh,
  Material,
  Matrix4,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import { Materiales } from './materiales';

/** Geometrías unitarias compartidas: cada pieza es una instancia escalada de una de ellas. */
export const BOX = new BoxGeometry(1, 1, 1);
export const CIL = new CylinderGeometry(0.5, 0.5, 1, 16, 1);
export const CIL8 = new CylinderGeometry(0.5, 0.5, 1, 8, 1);
/** Rodillo: sin tapas, porque sus extremos quedan dentro de los rieles (la mitad de triángulos). */
export const RODILLO = new CylinderGeometry(0.5, 0.5, 1, 8, 1, true);
export const PLANO = new PlaneGeometry(1, 1);
export const ESF = new SphereGeometry(0.5, 20, 14);
export const SEMI = new SphereGeometry(0.5, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
/** No se liberan al desmontar el visor: las comparten todas sus instancias. */
export const COMPARTIDAS: ReadonlySet<BufferGeometry> = new Set([BOX, CIL, CIL8, RODILLO, PLANO, ESF, SEMI]);

const UP = new Vector3(0, 1, 0);
const EJE_X = new Vector3(1, 0, 0);

interface Tanda {
  readonly geo: BufferGeometry;
  readonly mat: Material;
  readonly sombra: boolean;
  readonly m: number[];
}

/** Agrupa las piezas por geometría y material para dibujarlas con un InstancedMesh por tanda. */
class Lote {
  private readonly tandas = new Map<string, Tanda>();

  agregar(geo: BufferGeometry, mat: Material, m4: Matrix4, sombra: boolean): void {
    const clave = `${geo.uuid}${mat.uuid}${sombra ? 1 : 0}`;
    let tanda = this.tandas.get(clave);
    if (!tanda) {
      tanda = { geo, mat, sombra, m: [] };
      this.tandas.set(clave, tanda);
    }
    for (const v of m4.elements) tanda.m.push(v);
  }

  volcar(destino: Group): void {
    for (const t of this.tandas.values()) {
      const im = new InstancedMesh(t.geo, t.mat, t.m.length / 16);
      im.instanceMatrix.array.set(t.m);
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = t.sombra;
      im.receiveShadow = true;
      im.computeBoundingSphere();
      destino.add(im);
    }
  }
}

/**
 * Dibuja piezas en un lote que se vuelca al final como un InstancedMesh por pieza y material.
 * `girado()` dibuja un conjunto en coordenadas locales (escaleras, personas) y lo lleva girado a su
 * lugar, en el mismo lote: no suma dibujos por cuadro.
 */
export class Pincel {
  private lote = new Lote();
  private readonly p = new Vector3();
  private readonly q = new Quaternion();
  private readonly s = new Vector3();
  private readonly e = new Euler();
  private readonly m = new Matrix4();
  private readonly d = new Vector3();
  private readonly mm = new Matrix4();
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly base = new Matrix4();
  private conBase = false;

  /** `altoBaranda`: alto de las barandas sobre su losa (del catálogo de medidas). */
  constructor(
    readonly M: Materiales,
    private readonly altoBaranda = 1.1,
  ) {}

  /** Vuelca lo dibujado hasta ahora en `destino` y empieza un lote nuevo. */
  volcar(destino: Group): void {
    this.lote.volcar(destino);
    this.lote = new Lote();
  }

  /** Dibuja con `fn` en coordenadas locales, girado `rot` en y y llevado a (ox, oy, oz). */
  girado(rot: number, ox: number, oy: number, oz: number, fn: () => void): void {
    this.base.makeRotationY(rot).setPosition(ox, oy, oz);
    this.conBase = true;
    fn();
    this.conBase = false;
  }

  /** Agrega la pieza de la matriz de trabajo (`m`), pasada a coordenadas del mundo si hay giro. */
  private poner(geo: BufferGeometry, mat: Material, sombra: boolean): void {
    if (this.conBase) this.m.premultiply(this.base);
    this.lote.agregar(geo, mat, this.m, sombra);
  }

  /** Pieza de una geometría unitaria escalada (sx, sy, sz), sin giro. */
  pieza(geo: BufferGeometry, mat: Material, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, sombra = true): void {
    this.m.compose(this.p.set(cx, cy, cz), this.q.identity(), this.s.set(sx, sy, sz));
    this.poner(geo, mat, sombra);
  }

  /** Plano vertical de w × h que mira a +z, girado `ry` en y (carteles). */
  plano(mat: Material, cx: number, cy: number, cz: number, w: number, h: number, ry = 0): void {
    this.e.set(0, ry, 0);
    this.m.compose(this.p.set(cx, cy, cz), this.q.setFromEuler(this.e), this.s.set(w, h, 1));
    this.poner(PLANO, mat, false);
  }

  caja(mat: Material, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0, sombra = true): void {
    this.e.set(rx, ry, rz, 'YXZ');
    this.q.setFromEuler(this.e);
    this.m.compose(this.p.set(cx, cy, cz), this.q, this.s.set(sx, sy, sz));
    this.poner(BOX, mat, sombra);
  }

  cil(mat: Material, cx: number, cy: number, cz: number, r: number, largo: number, rx = 0, rz = 0, sombra = true, geo: BufferGeometry = CIL): void {
    this.e.set(rx, 0, rz, 'XYZ');
    this.q.setFromEuler(this.e);
    this.m.compose(this.p.set(cx, cy, cz), this.q, this.s.set(2 * r, largo, 2 * r));
    this.poner(geo, mat, sombra);
  }

  tubo(mat: Material, ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, sombra = true, geo: BufferGeometry = CIL8): void {
    this.d.set(bx - ax, by - ay, bz - az);
    const largo = this.d.length();
    if (largo < 1e-4) return;
    this.q.setFromUnitVectors(UP, this.d.divideScalar(largo));
    this.m.compose(this.p.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), this.q, this.s.set(2 * r, largo, 2 * r));
    this.poner(geo, mat, sombra);
  }

  /** Perfil rectangular de a a b (ancho w, alto h). */
  barra(mat: Material, ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number, h: number, sombra = true): void {
    this.d.set(bx - ax, by - ay, bz - az);
    const largo = this.d.length();
    if (largo < 1e-4) return;
    this.d.divideScalar(largo);
    this.mm.lookAt(this.a.set(ax, ay, az), this.b.set(bx, by, bz), Math.abs(this.d.y) > 0.98 ? EJE_X : UP);
    this.q.setFromRotationMatrix(this.mm);
    this.m.compose(this.p.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), this.q, this.s.set(w, h, largo));
    this.poner(BOX, mat, sombra);
  }

  /** Viga I a lo largo de x o z, de a a b, con el centro a la altura yc. */
  vigaI(mat: Material, eje: 'x' | 'z', a: number, b: number, fijo: number, yc: number, alto: number, ala: number): void {
    const largo = b - a;
    const c = (a + b) / 2;
    const tf = 0.016;
    const tw = 0.009;
    if (eje === 'x') {
      this.caja(mat, c, yc + alto / 2 - tf / 2, fijo, largo, tf, ala);
      this.caja(mat, c, yc, fijo, largo, alto - 2 * tf, tw);
      this.caja(mat, c, yc - alto / 2 + tf / 2, fijo, largo, tf, ala);
    } else {
      this.caja(mat, fijo, yc + alto / 2 - tf / 2, c, ala, tf, largo);
      this.caja(mat, fijo, yc, c, tw, alto - 2 * tf, largo);
      this.caja(mat, fijo, yc - alto / 2 + tf / 2, c, ala, tf, largo);
    }
  }

  /** Baranda recta con pasamano, travesaño y rodapié. */
  baranda(ax: number, az: number, bx: number, bz: number, y: number, mat: Material = this.M.estructura): void {
    const largo = Math.hypot(bx - ax, bz - az);
    const alto = this.altoBaranda;
    if (largo < 0.2) return;
    const n = Math.max(1, Math.ceil(largo / 1.5));
    const enX = Math.abs(bx - ax) > Math.abs(bz - az);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      this.caja(mat, ax + (bx - ax) * t, y + alto / 2, az + (bz - az) * t, 0.045, alto, 0.045);
    }
    this.tubo(mat, ax, y + alto - 0.015, az, bx, y + alto - 0.015, bz, 0.022);
    this.tubo(mat, ax, y + alto * 0.51, az, bx, y + alto * 0.51, bz, 0.017);
    this.caja(mat, (ax + bx) / 2, y + 0.075, (az + bz) / 2, enX ? largo : 0.006, 0.15, enX ? 0.006 : largo);
  }

  /** Baranda de a a b sobre un eje, interrumpida en los huecos (llegadas de escalera). */
  barandaConHuecos(eje: 'x' | 'z', fijo: number, a: number, b: number, y: number, huecos: readonly (readonly [number, number])[]): void {
    for (const [p, q] of tramosLibres(a, b, huecos)) {
      if (eje === 'x') this.baranda(p, fijo, q, fijo, y);
      else this.baranda(fijo, p, fijo, q, y);
    }
  }

  /** Barrera de impacto: postes negros con capuchón amarillo y riel de polietileno. */
  barrera(ax: number, az: number, bx: number, bz: number): void {
    const { negro, poli } = this.M;
    const largo = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(largo / 2.2));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = ax + (bx - ax) * t;
      const z = az + (bz - az) * t;
      this.cil(negro, x, 0.5, z, 0.095, 1.0);
      this.cil(poli, x, 0.9, z, 0.1, 0.12);
      this.cil(negro, x, 0.01, z, 0.17, 0.02);
    }
    this.tubo(poli, ax, 0.55, az, bx, 0.55, bz, 0.085, true, CIL);
  }

  /** Línea amarilla discontinua en el piso, a lo largo de x. */
  discontinua(x0: number, x1: number, z: number): void {
    for (let x = x0; x < x1; x += 1.2) this.caja(this.M.linea, x + 0.3, 0.004, z, 0.6, 0.006, 0.08, 0, 0, 0, false);
  }

  /** Paleta de madera con su carga y film (w = frente en x, d = fondo en z, tilt = pendiente). */
  paleta(cx: number, by: number, cz: number, alto: number, variante: number, tilt = 0, w = 1.0, d = 1.2): void {
    const { madera, film } = this.M;
    const st = 0.144;
    this.caja(madera, cx, by + st - 0.0125, cz, w, 0.025, d, tilt);
    for (const dx of [-(w / 2 - 0.05), 0, w / 2 - 0.05]) this.caja(madera, cx + dx, by + 0.072, cz, 0.1, 0.095, d, tilt);
    for (const dz of [-(d / 2 - 0.075), 0, d / 2 - 0.075]) this.caja(madera, cx, by + 0.011, cz + dz, w, 0.022, 0.15, tilt);
    this.caja(this.M.carga(variante), cx, by + st + alto / 2, cz, w - 0.02, alto, d - 0.02, tilt);
    this.caja(film, cx, by + st + alto / 2 + 0.01, cz, w + 0.01, alto + 0.03, d + 0.01, tilt, 0, 0, false);
  }

  /** Persona de referencia (escala humana), con chaleco y casco, mirando hacia `ry`. */
  persona(x: number, y: number, z: number, ry: number): void {
    this.girado(ry, x, y, z, () => this.cuerpo());
  }

  private cuerpo(): void {
    const M = this.M;
    const parte = this.pieza.bind(this);
    for (const s of [-1, 1]) {
      parte(BOX, M.negro, s * 0.1, 0.04, 0.03, 0.12, 0.08, 0.28);
      parte(BOX, M.pantalon, s * 0.1, 0.49, 0, 0.15, 0.82, 0.17);
      parte(BOX, M.chaleco, s * 0.29, 1.18, 0, 0.11, 0.6, 0.12);
      parte(ESF, M.piel, s * 0.29, 0.86, 0, 0.1, 0.1, 0.1);
    }
    parte(BOX, M.pantalon, 0, 1.2, 0, 0.44, 0.62, 0.24);
    parte(BOX, M.chaleco, 0, 1.22, 0, 0.46, 0.52, 0.26);
    parte(BOX, M.reflect, 0, 1.08, 0, 0.47, 0.045, 0.27);
    parte(BOX, M.reflect, 0, 1.3, 0, 0.47, 0.045, 0.27);
    parte(CIL, M.piel, 0, 1.55, 0, 0.1, 0.08, 0.1);
    parte(ESF, M.piel, 0, 1.66, 0, 0.21, 0.24, 0.22);
    parte(SEMI, M.casco, 0, 1.7, 0, 0.25, 0.26, 0.27);
    parte(CIL, M.casco, 0, 1.71, 0.03, 0.31, 0.012, 0.33);
  }
}

/** Tramos de [a, b] que quedan libres de los huecos dados (los menores de 25 cm se descartan). */
function tramosLibres(a: number, b: number, huecos: readonly (readonly [number, number])[]): [number, number][] {
  const hs = huecos
    .map(([x, y]): [number, number] => [Math.max(a, Math.min(x, y)), Math.min(b, Math.max(x, y))])
    .filter(([x, y]) => y > x)
    .sort((p, q) => p[0] - q[0]);
  const out: [number, number][] = [];
  let actual = a;
  for (const [x, y] of hs) {
    if (x > actual) out.push([actual, x]);
    actual = Math.max(actual, y);
  }
  if (b > actual) out.push([actual, b]);
  return out.filter(([x, y]) => y - x > 0.25);
}
