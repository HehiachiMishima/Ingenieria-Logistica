import { CanvasTexture, SRGBColorSpace, Texture } from 'three';
import { Canal } from '../data/estructura';
import { codigoCorto } from '../data/ubicaciones';

/** Rectángulo de una textura: [u0, v0, u1, v1], con v0 abajo. */
export type RectUv = readonly [number, number, number, number];
export const UV_ENTERO: RectUv = [0, 0, 1, 1];

/** Letreros reunidos en una textura: se dibujan en una sola llamada. */
export interface Atlas<K> {
  readonly textura: Texture;
  uv(clave: K): RectUv;
}

export interface Texturas {
  readonly merma: Texture;
  readonly salida: Texture;
  /** Letrero amarillo, por número de bahía. */
  readonly bahias: Atlas<number>;
  /** Placa amarilla con el código completo y placa azul con el corto, por código de ubicación. */
  readonly codigos: Atlas<string>;
  readonly cortos: Atlas<string>;
  liberar(): void;
}

const FUENTE = 'Arial, Helvetica, sans-serif';

/** Texturas pintadas en canvas: los letreros del almacén y las ubicaciones. */
export function crearTexturas(anisotropia: number, canales: readonly Canal[]): Texturas {
  const todas: Texture[] = [];
  const lienzo = (w: number, h: number, pintar: (g: CanvasRenderingContext2D) => void): Texture => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    if (g) {
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      pintar(g);
    }
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = anisotropia;
    todas.push(t);
    return t;
  };

  const merma = lienzo(256, 212, (g) => {
    g.fillStyle = '#a81e2b';
    g.fillRect(0, 0, 256, 212);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 8;
    g.strokeRect(4, 4, 248, 204);
    g.fillStyle = '#ffffff';
    g.font = `700 50px ${FUENTE}`;
    ['ZONA', 'DE', 'MERMA'].forEach((t, i) => g.fillText(t, 128, 50 + i * 57));
  });

  // Flecha del piso: apunta a la derecha de la textura; alrededor queda transparente.
  const salida = lienzo(384, 160, (g) => {
    g.fillStyle = '#f2f2ec';
    g.beginPath();
    [[8, 36], [264, 36], [264, 6], [376, 80], [264, 154], [264, 124], [8, 124]].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.fill();
    g.fillStyle = '#1b6b3a';
    g.font = `700 62px ${FUENTE}`;
    g.fillText('SALIDA', 148, 83);
  });

  /** Varios letreros del mismo tamaño en una sola textura, cada uno buscado por su clave. */
  const atlas = <K>(claves: readonly K[], w: number, h: number, pintar: (g: CanvasRenderingContext2D, clave: K) => void): Atlas<K> => {
    const columnas = Math.ceil(Math.sqrt((claves.length * h) / w));
    const ancho = columnas * w;
    const alto = Math.ceil(claves.length / columnas) * h;
    const lugar = new Map(claves.map((k, i) => [k, [(i % columnas) * w, Math.floor(i / columnas) * h] as const]));
    const textura = lienzo(ancho, alto, (g) => {
      for (const [k, [x, y]] of lugar) {
        g.save();
        g.translate(x, y);
        pintar(g, k);
        g.restore();
      }
    });
    return {
      textura,
      uv: (clave) => {
        const [x, y] = lugar.get(clave) ?? [0, 0];
        // Un píxel hacia adentro: no se mezcla con el letrero vecino.
        return [(x + 1) / ancho, 1 - (y + h - 1) / alto, (x + w - 1) / ancho, 1 - (y + 1) / alto];
      },
    };
  };

  const placa = (g: CanvasRenderingContext2D, w: number, h: number, fondo: string, tinta: string, letra: number, texto: string): void => {
    g.fillStyle = tinta;
    g.fillRect(0, 0, w, h);
    g.fillStyle = fondo;
    g.fillRect(3, 3, w - 6, h - 6);
    g.fillStyle = tinta;
    g.font = `700 ${letra}px ${FUENTE}`;
    g.fillText(texto, w / 2, h / 2 + 2, w - 14);
  };
  const ubicaciones = canales.flatMap((c) => c.codigo ?? []);
  const bahias = atlas([...new Set(canales.map((c) => c.bahia))], 70, 64, (g, bahia) => placa(g, 70, 64, '#ffd900', '#111111', 50, String(bahia)));
  const codigos = atlas(ubicaciones, 264, 48, (g, codigo) => placa(g, 264, 48, '#ffd900', '#111111', 37, codigo));
  const cortos = atlas(ubicaciones, 192, 58, (g, codigo) => placa(g, 192, 58, '#0b5cad', '#ffffff', 50, codigoCorto(codigo)));

  return { merma, salida, bahias, codigos, cortos, liberar: () => todas.forEach((t) => t.dispose()) };
}
