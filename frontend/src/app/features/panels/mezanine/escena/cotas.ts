import { BufferGeometry, Group, LineSegments, Material, Vector3 } from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { GeometriaTorre } from '../data/torre';

const decimal = (n: number, d = 1): string =>
  n.toLocaleString('es-PE', { minimumFractionDigits: d, maximumFractionDigits: d });

/**
 * Estilo de las etiquetas: son nodos que crea three.js fuera de las plantillas de Angular, así que
 * los estilos del componente no les llegan; van en línea y solo con variables del tema. El visor
 * achica la letra en pantallas angostas con --cota-letra y --fila-letra (heredan del host).
 */
const ESTILO_COTA = [
  'font: 600 var(--cota-letra, 11.5px) / var(--cota-linea, normal) var(--font-mono)',
  'color: var(--accent)',
  'background: color-mix(in srgb, var(--surface) 92%, transparent)',
  'border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent)',
  'padding: var(--cota-relleno, 2px 7px)',
  'border-radius: 999px',
  'white-space: nowrap',
  'pointer-events: none',
].join(';');
const ESTILO_FILA = [
  'font: 700 var(--fila-letra, 12px) var(--font-sans)',
  'color: var(--chrome-fg-strong)',
  'background: var(--chrome-bg)',
  'padding: var(--fila-relleno, 3px 9px)',
  'border-radius: 999px',
  'white-space: nowrap',
  'pointer-events: none',
].join(';');

/**
 * Cotas del modelo: largo, ancho, pasillo, fondo de canal, altura de cada losa y nombre de cada
 * fila. Las líneas se dibujan encima de todo (sin prueba de profundidad).
 */
export function crearCotas(g: GeometriaTorre, material: Material): Group {
  const grupo = new Group();
  const { Lt, A, N, h, Dr, Hr } = g;
  // Fila de cada lado: la de z < 0 (a la izquierda desde el inicio) y la de z > A.
  const izq = g.filas.find((f) => f.lado < 0) ?? g.filas[0];
  const der = g.filas.find((f) => f.lado > 0) ?? g.filas[1];
  const pts: Vector3[] = [];
  const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
  const seg = (a: Vector3, b: Vector3): void => {
    pts.push(a, b);
  };
  const linea = (a: Vector3, b: Vector3, tick: Vector3): void => {
    seg(a, b);
    seg(a.clone().sub(tick), a.clone().add(tick));
    seg(b.clone().sub(tick), b.clone().add(tick));
  };
  const etiqueta = (texto: string, pos: Vector3, estilo = ESTILO_COTA): void => {
    const el = document.createElement('div');
    el.textContent = texto;
    el.style.cssText = estilo;
    const o = new CSS2DObject(el);
    o.position.copy(pos);
    grupo.add(o);
  };
  const zIni = g.zMin;
  const zFin = g.zMax;
  const zl = zFin + 1.3;
  linea(V(0, 0.02, zl), V(Lt, 0.02, zl), V(0, 0, 0.25));
  // Fuera del centro: en vertical (teléfono) el centro cae sobre la etiqueta del pasillo.
  etiqueta(`Largo ${decimal(Lt)} m`, V(Lt * 0.32, 0.05, zl));
  const xa = Lt + 1.4;
  linea(V(xa, 0.02, zIni), V(xa, 0.02, zFin), V(0.25, 0, 0));
  etiqueta(`Ancho ${decimal(zFin - zIni)} m`, V(xa, 0.05, (zIni + zFin) / 2));
  const xp = Lt * 0.62;
  linea(V(xp, 0.03, 0), V(xp, 0.03, A), V(0.2, 0, 0));
  etiqueta(`Pasillo ${decimal(A)} m`, V(xp, 0.06, A / 2));
  const xc = Lt * 0.56; // separada en pantalla de «Largo» y de las losas, también en la vista vertical
  linea(V(xc, 0.03, izq.zFrente), V(xc, 0.03, zIni), V(0.2, 0, 0));
  etiqueta(`Canal ${decimal(Dr)} m · ${g.def.paletasPorCanal} paletas`, V(xc, 0.06, izq.zFrente - Dr / 2));
  const xh = Lt * 0.5;
  const zh = zIni - 1.0;
  seg(V(xh, 0, zh), V(xh, N * h, zh));
  for (let i = 0; i <= N; i++) {
    seg(V(xh - 0.2, i * h, zh), V(xh + 0.2, i * h, zh));
    if (i) etiqueta(`Losa ${i} · +${decimal(i * h, 2)} m`, V(xh, i * h, zh));
  }
  etiqueta(`Fila ${izq.nombre} · ${izq.canales} canales`, V(Lt * 0.12, Hr + 0.7, izq.zFrente - Dr / 2), ESTILO_FILA);
  etiqueta(`Fila ${der.nombre} · ${der.canales} canales`, V(Lt * 0.22, Hr + 0.7, der.zFrente + Dr / 2), ESTILO_FILA);
  const lineas = new LineSegments(new BufferGeometry().setFromPoints(pts), material);
  lineas.renderOrder = 10;
  grupo.add(lineas);
  return grupo;
}
