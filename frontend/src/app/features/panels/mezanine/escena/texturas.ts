import { CanvasTexture, ClampToEdgeWrapping, RepeatWrapping, SRGBColorSpace, Texture } from 'three';

/** Generador pseudoaleatorio con semilla: las texturas salen iguales en cada carga. */
function rnd32(semilla: number): () => number {
  let a = semilla;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Número estable entre 0 y 1 para una combinación de enteros (variación sin azar real). */
export function hash(...n: number[]): number {
  let h = 2166136261 >>> 0;
  for (const v of n) {
    h ^= Math.imul((v | 0) + 0x9e3779b9, 2654435761);
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
  }
  return (h >>> 0) / 4294967296;
}

type Pintar = (g: CanvasRenderingContext2D, w: number, h: number) => void;

function redondeado(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Variantes de carga: [color base, color claro, tipo]. Las 6 primeras son packs de pañales. */
export const VARIANTES: readonly (readonly [string, string, 'pack' | 'caja'])[] = [
  ['#2aa3b3', '#9be0e8', 'pack'],
  ['#2e4f9e', '#8fa8e8', 'pack'],
  ['#e47fa6', '#ffd0e1', 'pack'],
  ['#ef7a37', '#ffc8a3', 'pack'],
  ['#7d68c2', '#cfc4f5', 'pack'],
  ['#4fae72', '#b8ecc9', 'pack'],
  ['#c49a6c', '', 'caja'],
  ['#d6c19c', '', 'caja'],
  ['#b88757', '', 'caja'],
];
export const PACKS = 6;

/**
 * Code 128: anchos en módulos (barra, espacio, barra…) de los valores 0 a 105; cada uno suma 11.
 * El 104 es el inicio del juego B.
 */
const CODE128 = (
  '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 ' +
  '122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 ' +
  '322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 ' +
  '112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 ' +
  '331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 ' +
  '112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 ' +
  '124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 ' +
  '411311 113141 114131 311141 411131 211412 211214 211232'
).split(' ');
const INICIO_B = 104;
const PARADA_128 = [2, 3, 3, 1, 1, 1, 2];

/** Barras y espacios, en módulos, del código 128 (juego B) de un texto ASCII imprimible. */
export function code128B(texto: string): number[] {
  const valores = [...texto].map((c) => c.charCodeAt(0) - 32);
  if (valores.some((v) => v < 0 || v > 94)) throw new Error(`«${texto}» lleva caracteres que el código 128 B no admite.`);
  const control = valores.reduce((s, v, i) => s + v * (i + 1), INICIO_B) % 103;
  return [INICIO_B, ...valores, control].flatMap((v) => [...CODE128[v]].map(Number)).concat(PARADA_128);
}

/** Celda de cada placa en su atlas, en píxeles (las proporciones de la placa): el código de barras va a 1 px por módulo. */
const ETIQUETA_PX = { ancho: 200, alto: 125, columnas: 12 } as const;

/**
 * Placa de ubicación, para leerse desde el montacargas: borde negro grueso, código de barras arriba
 * y el código en letra grande abajo.
 */
function pintarEtiqueta(g: CanvasRenderingContext2D, ox: number, oy: number, codigo: string): void {
  const { ancho: w, alto: h } = ETIQUETA_PX;
  g.fillStyle = '#111111';
  g.fillRect(ox + 1, oy + 1, w - 2, h - 2);
  g.fillStyle = '#fbfbf8';
  g.fillRect(ox + 6, oy + 6, w - 12, h - 12);
  g.fillStyle = '#ffffff';
  g.fillRect(ox + 10, oy + 10, w - 20, 56);
  const barras = code128B(codigo);
  const modulos = barras.reduce((s, b) => s + b, 0);
  // Con 12 caracteres son 167 módulos y quedan 10 px mudos hasta el borde negro; uno más largo se angosta.
  const px = Math.min(1, (w - 32) / modulos);
  let x = ox + Math.round((w - modulos * px) / 2);
  g.fillStyle = '#111111';
  barras.forEach((b, i) => {
    if (i % 2 === 0) g.fillRect(x, oy + 14, b * px, 48);
    x += b * px;
  });
  g.font = '800 31px Arial, Helvetica, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(codigo, ox + w / 2, oy + 93, w - 18);
}

/** Atlas de etiquetas: una celda por código, en el orden dado. */
export interface AtlasEtiquetas {
  readonly textura: Texture;
  /** Rectángulo de la etiqueta `i` en la textura: [u0, v0, u1, v1], con v0 abajo. */
  celda(i: number): readonly [number, number, number, number];
}

export interface Texturas {
  readonly piso: Texture;
  readonly chapa: Texture;
  readonly peldano: Texture;
  readonly losa: Texture;
  readonly bajoLosa: Texture;
  readonly madera: Texture;
  /** Carga de la variante `i` (ver VARIANTES). */
  carga(i: number): Texture;
  readonly obligatorio: Texture;
  readonly salida: Texture;
  /** Letrero rojo de la zona con el texto dado. */
  letrero(texto: string): Texture;
  /** Todas las etiquetas de ubicación en una textura: una sola llamada de dibujo para todas. */
  etiquetas(codigos: readonly string[]): AtlasEtiquetas;
  liberar(): void;
}

/** Texturas pintadas en canvas (concreto, chapa, madera, cargas, letreros). */
export function crearTexturas(anisotropia: number): Texturas {
  const todas: Texture[] = [];

  const lienzo = (w: number, h: number, pintar: Pintar): CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    if (g) pintar(g, w, h);
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = anisotropia;
    t.wrapS = t.wrapT = RepeatWrapping;
    todas.push(t);
    return t;
  };
  const copia = (base: Texture): Texture => {
    const t = base.clone();
    t.needsUpdate = true;
    todas.push(t);
    return t;
  };

  const piso = lienzo(1024, 1024, (g, w, h) => {
    // Grano del concreto (#a7abae con ruido): se escribe directo en una imagen nueva. Leerlo del
    // lienzo con getImageData obligaba al navegador a devolver la imagen y era lo más lento al abrir.
    const ruido = rnd32(12);
    const img = g.createImageData(w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = 167 + (ruido() - 0.5) * 22;
      d[i] = v;
      d[i + 1] = v + 4;
      d[i + 2] = v + 7;
      d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const r = rnd32(11);
    for (let i = 0; i < 70; i++) {
      const x = r() * w;
      const y = r() * h;
      const rad = 50 + r() * 220;
      const a = 0.025 + r() * 0.05;
      const oscuro = r() < 0.6;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, oscuro ? `rgba(95,97,100,${a})` : `rgba(255,255,255,${a})`);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    for (let i = 0; i < 16; i++) {
      g.strokeStyle = `rgba(55,55,58,${0.025 + r() * 0.035})`;
      g.lineWidth = 6 + r() * 12;
      const x = r() * w;
      const y = r() * h;
      g.beginPath();
      g.moveTo(x, y);
      g.bezierCurveTo(
        x + r() * 500 - 250,
        y + r() * 500 - 250,
        x + r() * 500 - 250,
        y + r() * 500 - 250,
        x + r() * 700 - 350,
        y + r() * 700 - 350,
      );
      g.stroke();
    }
    g.fillStyle = 'rgba(70,72,76,.55)';
    g.fillRect(0, 0, w, 3);
    g.fillRect(0, 0, 3, h);
  });
  piso.repeat.set(40, 40);

  const chapa = lienzo(256, 256, (g, w, h) => {
    g.fillStyle = '#6f747b';
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) {
      for (let x = 0; x < w; x += 32) {
        const off = ((y / 32) % 2) * 16;
        g.save();
        g.translate(x + off + 8, y + 8);
        g.rotate((x / 32 + y / 32) % 2 ? 0.7 : -0.7);
        g.fillStyle = 'rgba(255,255,255,.16)';
        g.fillRect(-9, -2, 18, 4);
        g.fillStyle = 'rgba(0,0,0,.22)';
        g.fillRect(-9, 2, 18, 1.5);
        g.restore();
      }
    }
  });
  const peldano = copia(chapa);
  peldano.repeat.set(4, 1);
  const losa = copia(chapa);
  chapa.repeat.set(3, 3);

  const bajoLosa = lienzo(128, 64, (g, w, h) => {
    g.fillStyle = '#eef0f2';
    g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 32) {
      const gr = g.createLinearGradient(x, 0, x + 32, 0);
      gr.addColorStop(0, '#d5d9de');
      gr.addColorStop(0.18, '#f7f8f9');
      gr.addColorStop(0.5, '#eceef1');
      gr.addColorStop(0.82, '#f7f8f9');
      gr.addColorStop(1, '#c9ced4');
      g.fillStyle = gr;
      g.fillRect(x, 0, 32, h);
    }
  });

  const madera = lienzo(256, 64, (g, w, h) => {
    const r = rnd32(3);
    g.fillStyle = '#b58b5b';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      g.strokeStyle = `rgba(${90 + r() * 40},${60 + r() * 25},30,${0.15 + r() * 0.25})`;
      g.lineWidth = 0.6 + r() * 1.6;
      const y = r() * h;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(w * 0.3, y + r() * 6 - 3, w * 0.7, y + r() * 6 - 3, w, y + r() * 4 - 2);
      g.stroke();
    }
  });

  const pintarCarga = (base: string, claro: string, tipo: 'pack' | 'caja', semilla: number): Texture =>
    lienzo(512, 512, (g, w, h) => {
      const r = rnd32(semilla);
      if (tipo === 'caja') {
        g.fillStyle = base;
        g.fillRect(0, 0, w, h);
        const cw = w / 3;
        const ch = h / 4;
        for (let j = 0; j < 4; j++) {
          for (let i = 0; i < 3; i++) {
            const x = i * cw;
            const y = j * ch;
            const gr = g.createLinearGradient(x, y, x, y + ch);
            gr.addColorStop(0, 'rgba(255,255,255,.10)');
            gr.addColorStop(1, 'rgba(0,0,0,.10)');
            g.fillStyle = gr;
            g.fillRect(x, y, cw, ch);
            g.strokeStyle = 'rgba(60,40,20,.45)';
            g.lineWidth = 3;
            g.strokeRect(x + 1.5, y + 1.5, cw - 3, ch - 3);
            g.fillStyle = 'rgba(205,180,140,.75)';
            g.fillRect(x + cw * 0.44, y, cw * 0.12, ch);
            g.fillStyle = '#f4f1ea';
            g.fillRect(x + cw * 0.1, y + ch * 0.55, cw * 0.28, ch * 0.28);
            g.fillStyle = 'rgba(30,30,30,.55)';
            for (let k = 0; k < 4; k++) g.fillRect(x + cw * 0.12, y + ch * (0.6 + k * 0.05), cw * (0.12 + r() * 0.12), 2);
          }
        }
        return;
      }
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, w, h);
      const cw = w / 4;
      const ch = h / 5;
      for (let j = 0; j < 5; j++) {
        for (let i = 0; i < 4; i++) {
          const x = i * cw + 3;
          const y = j * ch + 3;
          const pw = cw - 6;
          const ph = ch - 6;
          const gr = g.createLinearGradient(x, y, x, y + ph);
          gr.addColorStop(0, claro);
          gr.addColorStop(0.25, base);
          gr.addColorStop(1, base);
          redondeado(g, x, y, pw, ph, 12);
          g.fillStyle = gr;
          g.fill();
          g.fillStyle = 'rgba(255,255,255,.92)';
          g.beginPath();
          g.ellipse(x + pw * 0.5, y + ph * 0.52, pw * 0.36, ph * 0.22, 0, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = base;
          g.globalAlpha = 0.85;
          g.fillRect(x + pw * 0.3, y + ph * 0.46, pw * 0.4, 5);
          g.fillRect(x + pw * 0.36, y + ph * 0.55, pw * 0.28, 4);
          g.globalAlpha = 1;
          g.fillStyle = 'rgba(255,255,255,.35)';
          g.fillRect(x + 6, y + 5, pw - 12, 4);
          g.fillStyle = claro;
          g.beginPath();
          g.arc(x + pw * 0.82, y + ph * 0.2, 7, 0, Math.PI * 2);
          g.fill();
        }
      }
    });
  // Se pintan solo si hay paletas, la primera vez que se piden.
  const cargas = new Map<number, Texture>();
  const carga = (i: number): Texture => {
    let t = cargas.get(i);
    if (!t) {
      const [base, claro, tipo] = VARIANTES[i];
      t = pintarCarga(base, claro, tipo, 50 + i);
      cargas.set(i, t);
    }
    return t;
  };

  const obligatorio = lienzo(256, 360, (g, w, h) => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#1d4f9c';
    g.lineWidth = 6;
    g.strokeRect(3, 3, w - 6, h - 6);
    g.fillStyle = '#1d5fb8';
    g.beginPath();
    g.arc(w / 2, 115, 86, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#fff';
    g.lineWidth = 9;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(70, 160);
    g.lineTo(186, 82);
    g.stroke();
    g.beginPath();
    g.arc(112, 92, 12, 0, Math.PI * 2);
    g.fillStyle = '#fff';
    g.fill();
    g.beginPath();
    g.moveTo(112, 106);
    g.lineTo(104, 150);
    g.lineTo(84, 178);
    g.moveTo(104, 150);
    g.lineTo(124, 176);
    g.moveTo(110, 118);
    g.lineTo(140, 112);
    g.stroke();
    g.fillStyle = '#1d4f9c';
    g.font = '700 25px Inter, Arial';
    g.textAlign = 'center';
    ['ES OBLIGATORIO', 'USAR EL', 'PASAMANOS'].forEach((l, i) => g.fillText(l, w / 2, 254 + i * 31));
  });

  const salida = lienzo(512, 200, (g, w, h) => {
    g.fillStyle = '#0b8a43';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff';
    g.font = '800 92px Inter, Arial';
    g.textBaseline = 'middle';
    g.fillText('SALIDA', 150, h / 2 + 4);
    g.beginPath();
    g.moveTo(40, 100);
    g.lineTo(100, 50);
    g.lineTo(100, 78);
    g.lineTo(130, 78);
    g.lineTo(130, 122);
    g.lineTo(100, 122);
    g.lineTo(100, 150);
    g.closePath();
    g.fill();
  });

  const letreros = new Map<string, Texture>();
  const letrero = (texto: string): Texture => {
    const previa = letreros.get(texto);
    if (previa) return previa;
    const t = lienzo(1024, 300, (g, w, h) => {
      g.fillStyle = '#d61f2a';
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(0,0,0,.12)';
      g.fillRect(0, h - 10, w, 10);
      redondeado(g, 34, 60, 150, 180, 14);
      g.fillStyle = '#fff';
      g.fill();
      g.strokeStyle = '#d61f2a';
      g.lineWidth = 10;
      g.strokeRect(66, 102, 86, 66);
      g.beginPath();
      g.moveTo(66, 135);
      g.lineTo(152, 135);
      g.moveTo(109, 102);
      g.lineTo(109, 168);
      g.stroke();
      g.fillStyle = '#d61f2a';
      g.font = '700 22px Inter, Arial';
      g.textAlign = 'center';
      g.fillText('ZONA', 109, 214);
      const palabras = texto.toUpperCase().split(/\s+/);
      const lineas: string[] = [];
      let actual = '';
      g.font = '700 86px Inter, Arial';
      for (const p of palabras) {
        const prueba = actual ? `${actual} ${p}` : p;
        if (g.measureText(prueba).width > 760 && actual) {
          lineas.push(actual);
          actual = p;
        } else {
          actual = prueba;
        }
      }
      if (actual) lineas.push(actual);
      const dos = lineas.slice(0, 2);
      const fs = dos.some((l) => g.measureText(l).width > 780) ? 66 : 86;
      g.font = `700 ${fs}px Inter, Arial`;
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const cx = 216 + (w - 216) / 2;
      dos.forEach((l, i) => g.fillText(l, cx, h / 2 + (i - (dos.length - 1) / 2) * fs * 1.05, 780));
    });
    letreros.set(texto, t);
    return t;
  };

  const etiquetas = (codigos: readonly string[]): AtlasEtiquetas => {
    const { ancho: w, alto: h, columnas } = ETIQUETA_PX;
    const W = columnas * w;
    const H = Math.max(1, Math.ceil(codigos.length / columnas)) * h;
    const t = lienzo(W, H, (g) =>
      codigos.forEach((c, i) => pintarEtiqueta(g, (i % columnas) * w, Math.floor(i / columnas) * h, c)),
    );
    t.wrapS = t.wrapT = ClampToEdgeWrapping;
    return {
      textura: t,
      // Un píxel adentro de cada borde, para que al alejarse no se mezcle con la etiqueta vecina.
      celda: (i) => {
        const x = (i % columnas) * w;
        const y = Math.floor(i / columnas) * h;
        return [(x + 1) / W, 1 - (y + h - 1) / H, (x + w - 1) / W, 1 - (y + 1) / H];
      },
    };
  };

  return {
    piso,
    chapa,
    peldano,
    losa,
    bajoLosa,
    madera,
    carga,
    obligatorio,
    salida,
    letrero,
    etiquetas,
    liberar: () => todas.forEach((t) => t.dispose()),
  };
}
