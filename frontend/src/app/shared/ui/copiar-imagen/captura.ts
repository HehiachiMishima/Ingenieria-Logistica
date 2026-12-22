/**
 * Convierte un elemento de la página en PNG dibujándolo en un canvas con las
 * medidas que ya calculó el navegador. Se dibuja, en vez de pasar el HTML por un
 * SVG, para usar las fuentes ya cargadas: un SVG no las ve y habría que
 * descargarlas otra vez, algo que la CSP no permite.
 *
 * Cubre lo que usan las tarjetas de los dashboards: fondos lisos o con degradado
 * lineal, bordes, esquinas, recortes, texto y SVG. No dibuja ::before/::after,
 * sombras exteriores ni imágenes.
 */

/** Píxeles por punto: nítida al pegarla en una presentación. */
const ESCALA = 2;

const COLOR = String.raw`(?:rgba?|color)\([^)]*\)`;
const DEGRADADO = new RegExp(String.raw`linear-gradient\((-?[\d.]+)deg, (.*)\)`);
const PARADA = new RegExp(String.raw`(${COLOR}) ([\d.]+)%`, 'g');
const MARCO_INTERIOR = new RegExp(String.raw`^(${COLOR}) 0px 0px 0px ([\d.]+)px inset`);

/** Estilos del SVG que pueden venir de clases y que se perderían al aislarlo. */
const ESTILOS_SVG = [
  'color', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'opacity',
];

type Lienzo = CanvasRenderingContext2D;

export async function capturar(elemento: HTMLElement): Promise<Blob> {
  const { left, top, width, height } = elemento.getBoundingClientRect();
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * ESCALA);
  canvas.height = Math.ceil(height * ESCALA);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('El navegador no permite dibujar la imagen.');
  }
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(ESCALA, ESCALA);
  ctx.translate(-left, -top);
  await pintar(ctx, elemento);
  return new Promise((listo, falla) =>
    canvas.toBlob((png) => (png ? listo(png) : falla(new Error('No se pudo crear la imagen.'))), 'image/png'),
  );
}

async function pintar(ctx: Lienzo, elemento: Element): Promise<void> {
  const css = getComputedStyle(elemento);
  if (css.display === 'none' || css.visibility === 'hidden') {
    return;
  }
  ctx.save();
  ctx.globalAlpha *= Number(css.opacity);
  if (elemento instanceof SVGSVGElement) {
    await pintarSvg(ctx, elemento, css);
  } else {
    const caja = enPixeles(elemento.getBoundingClientRect());
    pintarCaja(ctx, caja, css);
    if (css.overflowX !== 'visible') {
      contorno(ctx, caja, css, parseFloat(css.borderTopWidth));
      ctx.clip();
    }
    for (const hijo of elemento.childNodes) {
      if (hijo instanceof Text) {
        pintarTexto(ctx, hijo, elemento, css);
      } else if (hijo instanceof Element) {
        await pintar(ctx, hijo);
      }
    }
  }
  ctx.restore();
}

/** Bordes en píxeles enteros: entre dos celdas pegadas no queda una línea a medio pintar. */
function enPixeles({ left, top, right, bottom }: DOMRect): DOMRect {
  const [x1, y1, x2, y2] = [left, top, right, bottom].map((v) => Math.round(v * ESCALA) / ESCALA);
  return new DOMRect(x1, y1, x2 - x1, y2 - y1);
}

function pintarCaja(ctx: Lienzo, caja: DOMRect, css: CSSStyleDeclaration): void {
  contorno(ctx, caja, css);
  rellenar(ctx, css.backgroundColor);
  const degradado = DEGRADADO.exec(css.backgroundImage);
  if (degradado) {
    ctx.fillStyle = degradadoLineal(ctx, caja, Number(degradado[1]), degradado[2]);
    ctx.fill();
  }
  pintarBordes(ctx, caja, css);
  const marco = MARCO_INTERIOR.exec(css.boxShadow);
  if (marco) {
    trazar(ctx, caja, css, marco[1], Number(marco[2]));
  }
}

function pintarBordes(ctx: Lienzo, caja: DOMRect, css: CSSStyleDeclaration): void {
  const lados = [
    { ancho: parseFloat(css.borderTopWidth), color: css.borderTopColor },
    { ancho: parseFloat(css.borderRightWidth), color: css.borderRightColor },
    { ancho: parseFloat(css.borderBottomWidth), color: css.borderBottomColor },
    { ancho: parseFloat(css.borderLeftWidth), color: css.borderLeftColor },
  ];
  const [arriba, derecha, abajo, izquierda] = lados;
  if (lados.every((l) => l.ancho === arriba.ancho && l.color === arriba.color)) {
    if (arriba.ancho > 0) {
      trazar(ctx, caja, css, arriba.color, arriba.ancho);
    }
    return;
  }
  const franja = (color: string, x: number, y: number, ancho: number, alto: number) => {
    ctx.beginPath();
    ctx.rect(x, y, ancho, alto);
    rellenar(ctx, color);
  };
  franja(arriba.color, caja.left, caja.top, caja.width, arriba.ancho);
  franja(derecha.color, caja.right - derecha.ancho, caja.top, derecha.ancho, caja.height);
  franja(abajo.color, caja.left, caja.bottom - abajo.ancho, caja.width, abajo.ancho);
  franja(izquierda.color, caja.left, caja.top, izquierda.ancho, caja.height);
}

/** Línea por dentro del borde de la caja. */
function trazar(ctx: Lienzo, caja: DOMRect, css: CSSStyleDeclaration, color: string, ancho: number): void {
  contorno(ctx, caja, css, ancho / 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = ancho;
  ctx.stroke();
}

/** Camino de la caja con sus esquinas, metido `margen` píxeles hacia dentro. */
function contorno(ctx: Lienzo, caja: DOMRect, css: CSSStyleDeclaration, margen = 0): void {
  const radio = (valor: string) => {
    const n = parseFloat(valor);
    return Math.max(0, (valor.endsWith('%') ? (n / 100) * caja.width : n) - margen);
  };
  ctx.beginPath();
  ctx.roundRect(
    caja.left + margen,
    caja.top + margen,
    Math.max(0, caja.width - margen * 2),
    Math.max(0, caja.height - margen * 2),
    [css.borderTopLeftRadius, css.borderTopRightRadius, css.borderBottomRightRadius, css.borderBottomLeftRadius].map(
      radio,
    ),
  );
}

function rellenar(ctx: Lienzo, color: string): void {
  // Si el canvas no entiende un color conserva el anterior: mejor nada que un color equivocado.
  ctx.fillStyle = 'transparent';
  ctx.fillStyle = color;
  ctx.fill();
}

function degradadoLineal(ctx: Lienzo, caja: DOMRect, grados: number, paradas: string): CanvasGradient {
  const angulo = (grados * Math.PI) / 180;
  const seno = Math.sin(angulo);
  const coseno = Math.cos(angulo);
  const medio = (Math.abs(caja.width * seno) + Math.abs(caja.height * coseno)) / 2;
  const x = caja.left + caja.width / 2;
  const y = caja.top + caja.height / 2;
  const degradado = ctx.createLinearGradient(
    x - seno * medio, y + coseno * medio, x + seno * medio, y - coseno * medio,
  );
  for (const [, color, posicion] of paradas.matchAll(PARADA)) {
    degradado.addColorStop(Number(posicion) / 100, color);
  }
  return degradado;
}

function pintarTexto(ctx: Lienzo, nodo: Text, padre: Element, css: CSSStyleDeclaration): void {
  if (!nodo.data.trim()) {
    return;
  }
  ctx.font = `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
  ctx.fillStyle = css.color;
  const rango = document.createRange();
  if (css.textOverflow === 'ellipsis' && padre.scrollWidth > padre.clientWidth) {
    rango.selectNodeContents(nodo);
    const caja = rango.getClientRects()[0];
    const relleno = parseFloat(css.paddingLeft) + parseFloat(css.paddingRight);
    ctx.fillText(conPuntos(ctx, visible(nodo.data.trim(), css), padre.clientWidth - relleno), caja.left, base(ctx, caja));
    return;
  }
  for (const palabra of nodo.data.matchAll(/\S+/g)) {
    pintarTrozo(ctx, nodo, rango, palabra.index, palabra[0], css);
  }
}

/**
 * Dibuja la palabra donde la puso el navegador. Si el canvas la mide distinto
 * (espacio entre letras, cifras tabulares) o está partida en dos líneas, va
 * letra por letra en el lugar de cada una.
 */
function pintarTrozo(
  ctx: Lienzo, nodo: Text, rango: Range, inicio: number, texto: string, css: CSSStyleDeclaration,
): void {
  rango.setStart(nodo, inicio);
  rango.setEnd(nodo, inicio + texto.length);
  const cajas = rango.getClientRects();
  if (cajas.length === 0) {
    return;
  }
  const letras = Array.from(texto);
  const final = visible(texto, css);
  const ancho = ctx.measureText(final).width;
  if (letras.length === 1 || (cajas.length === 1 && Math.abs(ancho - cajas[0].width) < 0.5)) {
    ctx.fillText(final, cajas[0].left + (letras.length === 1 ? sobrante(cajas[0], ancho, css) : 0), base(ctx, cajas[0]));
    return;
  }
  let desde = inicio;
  for (const letra of letras) {
    pintarTrozo(ctx, nodo, rango, desde, letra, css);
    desde += letra.length;
  }
}

/** Lo que hay que correr una letra para centrarla en su hueco (sin contar el espacio entre letras). */
function sobrante(caja: DOMRect, ancho: number, css: CSSStyleDeclaration): number {
  return (caja.width - (parseFloat(css.letterSpacing) || 0) - ancho) / 2;
}

function visible(texto: string, css: CSSStyleDeclaration): string {
  return css.textTransform === 'uppercase' ? texto.toLocaleUpperCase('es') : texto;
}

function conPuntos(ctx: Lienzo, texto: string, ancho: number): string {
  let corto = texto;
  while (corto.length > 1 && ctx.measureText(`${corto}…`).width > ancho) {
    corto = corto.slice(0, -1);
  }
  return corto === texto ? texto : `${corto.trimEnd()}…`;
}

/** Línea base del texto dentro de su caja. */
function base(ctx: Lienzo, caja: DOMRect): number {
  const m = ctx.measureText('x');
  return caja.top + (caja.height + m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
}

async function pintarSvg(ctx: Lienzo, svg: SVGSVGElement, css: CSSStyleDeclaration): Promise<void> {
  const ancho = parseFloat(css.width);
  const alto = parseFloat(css.height);
  const caja = svg.getBoundingClientRect();
  const aislado = svg.cloneNode(true) as SVGSVGElement;
  const originales = [svg, ...svg.querySelectorAll('*')];
  const copias = [aislado, ...aislado.querySelectorAll<SVGElement>('*')];
  originales.forEach((original, i) => {
    const estilo = getComputedStyle(original);
    copias[i].setAttribute('style', ESTILOS_SVG.map((e) => `${e}:${estilo.getPropertyValue(e)}`).join(';'));
  });
  // El texto se dibuja aparte: dentro de la imagen no tendría su fuente.
  aislado.querySelectorAll('text').forEach((texto) => texto.remove());
  aislado.setAttribute('width', `${ancho * ESCALA}`);
  aislado.setAttribute('height', `${alto * ESCALA}`);
  const imagen = await cargar(new XMLSerializer().serializeToString(aislado));

  ctx.save();
  ctx.translate(caja.left + caja.width / 2, caja.top + caja.height / 2);
  const giro = new DOMMatrix(css.transform);
  ctx.transform(giro.a, giro.b, giro.c, giro.d, 0, 0);
  ctx.drawImage(imagen, -ancho / 2, -alto / 2, ancho, alto);
  ctx.restore();

  const escala = ancho / (svg.viewBox.baseVal?.width || ancho);
  for (const texto of svg.querySelectorAll('text')) {
    const estilo = getComputedStyle(texto);
    const lugar = texto.getBoundingClientRect();
    ctx.font = `${estilo.fontWeight} ${parseFloat(estilo.fontSize) * escala}px ${estilo.fontFamily}`;
    ctx.fillStyle = estilo.fill;
    ctx.textAlign = 'center';
    ctx.fillText(texto.textContent?.trim() ?? '', lugar.left + lugar.width / 2, base(ctx, lugar));
  }
}

function cargar(svg: string): Promise<HTMLImageElement> {
  return new Promise((listo, falla) => {
    const imagen = new Image();
    imagen.onload = () => listo(imagen);
    imagen.onerror = () => falla(new Error('No se pudo dibujar un ícono.'));
    imagen.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}
