import { CanvasTexture, SRGBColorSpace, Texture } from 'three';

/** Rectángulo de una textura: [u0, v0, u1, v1], con v0 abajo. */
export type RectUv = readonly [number, number, number, number];
export const UV_ENTERO: RectUv = [0, 0, 1, 1];

export interface Texturas {
  readonly merma: Texture;
  readonly salida: Texture;
  /** Letreros amarillos de bahía, todos en una textura: se dibujan en una sola llamada. */
  readonly bahias: { readonly textura: Texture; uv(bahia: number): RectUv };
  liberar(): void;
}

const FUENTE = 'Arial, Helvetica, sans-serif';
const CELDA = 64;
const COLUMNAS = 16;

/** Texturas pintadas en canvas: los letreros de la zona, de salida y de bahía. */
export function crearTexturas(anisotropia: number, ultimaBahia: number): Texturas {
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

  const filas = Math.ceil(ultimaBahia / COLUMNAS);
  const ancho = COLUMNAS * CELDA;
  const alto = filas * CELDA;
  const textura = lienzo(ancho, alto, (g) => {
    g.font = `700 38px ${FUENTE}`;
    for (let i = 0; i < ultimaBahia; i++) {
      const x = (i % COLUMNAS) * CELDA;
      const y = Math.floor(i / COLUMNAS) * CELDA;
      g.fillStyle = '#111111';
      g.fillRect(x, y, CELDA, CELDA);
      g.fillStyle = '#ffd900';
      g.fillRect(x + 4, y + 4, CELDA - 8, CELDA - 8);
      g.fillStyle = '#111111';
      g.fillText(String(i + 1), x + CELDA / 2, y + CELDA / 2 + 2);
    }
  });
  const uv = (bahia: number): RectUv => {
    const i = bahia - 1;
    const x = (i % COLUMNAS) * CELDA;
    const y = Math.floor(i / COLUMNAS) * CELDA;
    // Un píxel hacia adentro: no se mezcla con el letrero vecino.
    return [(x + 1) / ancho, 1 - (y + CELDA - 1) / alto, (x + CELDA - 1) / ancho, 1 - (y + 1) / alto];
  };

  return { merma, salida, bahias: { textura, uv }, liberar: () => todas.forEach((t) => t.dispose()) };
}
