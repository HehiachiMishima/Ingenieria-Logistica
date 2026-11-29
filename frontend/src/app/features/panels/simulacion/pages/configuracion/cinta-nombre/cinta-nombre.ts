import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injectable,
  afterNextRender,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';

/** Velocidad del desplazamiento: pareja para todos los nombres (uno más largo tarda más, no corre más). */
const VELOCIDAD_PX_S = 30;
/** Quieto al inicio para leer el comienzo, quieto al final y el desvanecido del reinicio (ms). */
const QUIETO_INICIO = 1500;
const QUIETO_FINAL = 1000;
const FUNDIDO = 400;
/** Pausa global de una versión anterior (había un botón): se borra para que nadie quede con los nombres quietos. */
const CLAVE_PAUSA_ANTERIOR = 'simulacion.nombres.pausa';

interface Entrada {
  cinta: CintaNombre;
  /** Lo que falta para que el nombre quepa (px); 0 = cabe y no se mueve. */
  sobra: number;
  visible: boolean;
  /** El mouse está sobre la ficha: se detiene donde va. */
  encima: boolean;
  /** La ficha tiene el foco del teclado: también se detiene. */
  enfocada: boolean;
  animacion: Animation | null;
}

/**
 * Desplazamiento de los nombres largos de las rutas: un solo ResizeObserver y un solo
 * IntersectionObserver para todas las cintas (la matriz puede tener cientos), y solo se animan las
 * que están en pantalla. Cada nombre se detiene mientras el mouse está sobre su ficha o la ficha tiene
 * el foco del teclado (hasta que se vuelve a mover el mouse), y con «reducir movimiento» del sistema
 * todos quedan quietos, cortados en el borde (WCAG 2.2.2 Pausar, detener, ocultar). Nunca con «…».
 */
@Injectable({ providedIn: 'root' })
export class AnimacionNombres {
  /** El sistema pide reducir el movimiento: los nombres que no caben quedan quietos (cortados en el borde). */
  readonly reducido = signal(false);

  private readonly entradas = new Map<Element, Entrada>();
  private medidor: ResizeObserver | null = null;
  private vigia: IntersectionObserver | null = null;
  /** Alguna ficha tiene el foco: al mover el mouse se suelta (ver {@link soltarFoco}). */
  private hayFoco = false;

  constructor() {
    if (typeof window === 'undefined') {
      return;
    }
    const consulta = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (consulta) {
      this.reducido.set(consulta.matches);
      consulta.addEventListener?.('change', (e) => this.reducido.set(e.matches));
    }
    try {
      localStorage.removeItem(CLAVE_PAUSA_ANTERIOR);
    } catch {
      /* almacenamiento no disponible */
    }
    // Inter llega de Google Fonts después del primer dibujo (con «Inter Respaldo» mientras tanto): con la
    // fuente cambia el ancho del nombre, pero no el de la cinta, y el ResizeObserver no se entera.
    const fuentes = typeof document !== 'undefined' ? document.fonts : undefined;
    fuentes?.addEventListener?.('loadingdone', () => this.remedirTodas());
    void fuentes?.ready?.then(() => this.remedirTodas());
    // El foco que vuelve a la ficha al cerrar su detalle (con Esc) no debe dejarla quieta: si se vuelve a
    // usar el mouse, el foco ya no la detiene (el mouse encima sí).
    document.addEventListener('pointermove', () => this.soltarFoco(), { passive: true });
    effect(() => {
      const quieto = this.reducido();
      for (const e of this.entradas.values()) {
        this.aplicar(e, quieto);
      }
    });
  }

  registrar(cinta: CintaNombre): void {
    const el = cinta.anfitrion;
    if (this.entradas.has(el)) {
      return;
    }
    const entrada: Entrada = { cinta, sobra: 0, visible: false, encima: false, enfocada: false, animacion: null };
    this.entradas.set(el, entrada);
    this.observadores();
    this.medidor?.observe(el);
    this.medidor?.observe(cinta.textoEl);
    this.vigia?.observe(el);
    const ficha = el.closest('.matriz-ruta') ?? el;
    cinta.alSalir = () => {
      ficha.removeEventListener('pointerenter', entrar);
      ficha.removeEventListener('pointerleave', salir);
      ficha.removeEventListener('focusin', enfocar);
      ficha.removeEventListener('focusout', desenfocar);
    };
    const seguir = (): void => this.aplicar(entrada, this.reducido());
    const entrar = (): void => {
      entrada.encima = true;
      entrada.animacion?.pause();
    };
    const salir = (): void => {
      entrada.encima = false;
      seguir();
    };
    const enfocar = (): void => {
      entrada.enfocada = true;
      this.hayFoco = true;
      entrada.animacion?.pause();
    };
    const desenfocar = (): void => {
      entrada.enfocada = false;
      seguir();
    };
    ficha.addEventListener('pointerenter', entrar);
    ficha.addEventListener('pointerleave', salir);
    ficha.addEventListener('focusin', enfocar);
    ficha.addEventListener('focusout', desenfocar);
    this.medir(entrada);
  }

  quitar(cinta: CintaNombre): void {
    const el = cinta.anfitrion;
    const entrada = this.entradas.get(el);
    if (!entrada) {
      return;
    }
    entrada.animacion?.cancel();
    this.medidor?.unobserve(el);
    this.medidor?.unobserve(cinta.textoEl);
    this.vigia?.unobserve(el);
    cinta.alSalir?.();
    this.entradas.delete(el);
  }

  /** Un nombre nuevo en la misma cinta: se vuelve a medir. */
  remedir(cinta: CintaNombre): void {
    const entrada = this.entradas.get(cinta.anfitrion);
    if (entrada) {
      this.medir(entrada);
    }
  }

  private remedirTodas(): void {
    for (const e of this.entradas.values()) {
      this.medir(e);
    }
  }

  /** Se volvió a usar el mouse: el foco ya no detiene ningún nombre. */
  private soltarFoco(): void {
    if (!this.hayFoco) {
      return;
    }
    this.hayFoco = false;
    for (const e of this.entradas.values()) {
      if (e.enfocada) {
        e.enfocada = false;
        this.aplicar(e, this.reducido());
      }
    }
  }

  private observadores(): void {
    if (this.medidor || typeof ResizeObserver === 'undefined') {
      return;
    }
    this.medidor = new ResizeObserver((cambios) => {
      for (const c of cambios) {
        const el = (c.target as Element).closest('app-cinta-nombre');
        const entrada = el ? this.entradas.get(el) : undefined;
        if (entrada) {
          this.medir(entrada);
        }
      }
    });
    if (typeof IntersectionObserver !== 'undefined') {
      this.vigia = new IntersectionObserver(
        (cambios) => {
          for (const c of cambios) {
            const entrada = this.entradas.get(c.target);
            if (entrada) {
              entrada.visible = c.isIntersecting;
              this.aplicar(entrada, this.reducido());
            }
          }
        },
        { rootMargin: '80px' },
      );
    }
  }

  /**
   * Ancho real del nombre (con decimales; `scrollWidth` redondea y un nombre que no cabía por medio
   * píxel quedaba quieto) contra el ancho útil de la cinta: ni bien no cabe, se desplaza.
   */
  private medir(entrada: Entrada): void {
    const caja = entrada.cinta.anfitrion;
    const texto = entrada.cinta.textoEl;
    const caja2d = caja.getBoundingClientRect();
    if (caja2d.width === 0) {
      return; // oculta: se mide cuando aparezca (el ResizeObserver avisa)
    }
    // El rango mide en píxeles de pantalla; el desplazamiento va en los de la cinta (por si hay escala).
    const escala = caja.offsetWidth / caja2d.width || 1;
    const rango = document.createRange();
    rango.selectNodeContents(texto);
    const natural = rango.getBoundingClientRect().width * escala;
    const estilo = getComputedStyle(caja);
    const ancho = caja.clientWidth - parseFloat(estilo.paddingLeft) - parseFloat(estilo.paddingRight);
    const exceso = natural - ancho;
    const sobra = exceso > 0.25 ? Math.ceil(exceso) : 0;
    if (sobra === entrada.sobra) {
      return;
    }
    entrada.sobra = sobra;
    entrada.animacion?.cancel();
    entrada.animacion = null;
    entrada.cinta.larga.set(sobra > 0);
    this.aplicar(entrada, this.reducido());
  }

  /**
   * Sin sobrante o con «reducir movimiento»: sin animación (quieto, sin «…»). Fuera de pantalla: en
   * pausa. En pantalla y con sobrante: va hasta el final, se detiene, se desvanece y vuelve a empezar,
   * sin fin (detenido mientras el mouse o el foco están en su ficha).
   */
  private aplicar(entrada: Entrada, quieto: boolean): void {
    const mueve = entrada.sobra > 0 && !quieto;
    entrada.cinta.mueve.set(mueve);
    if (!mueve) {
      entrada.animacion?.cancel();
      entrada.animacion = null;
      return;
    }
    if (!entrada.visible) {
      entrada.animacion?.pause();
      return;
    }
    if (!entrada.animacion) {
      entrada.animacion = this.crear(entrada);
    }
    if (entrada.encima || entrada.enfocada) {
      entrada.animacion?.pause();
    } else {
      entrada.animacion?.play();
    }
  }

  private crear(entrada: Entrada): Animation | null {
    const texto = entrada.cinta.textoEl;
    if (typeof texto.animate !== 'function') {
      return null;
    }
    const viaje = (entrada.sobra / VELOCIDAD_PX_S) * 1000;
    const total = FUNDIDO + QUIETO_INICIO + viaje + QUIETO_FINAL + FUNDIDO;
    const o = (ms: number): number => ms / total;
    const fin = `translateX(-${entrada.sobra}px)`;
    return texto.animate(
      [
        { offset: 0, transform: 'translateX(0)', opacity: 0 },
        { offset: o(FUNDIDO), transform: 'translateX(0)', opacity: 1 },
        { offset: o(FUNDIDO + QUIETO_INICIO), transform: 'translateX(0)', opacity: 1, easing: 'ease-in-out' },
        { offset: o(FUNDIDO + QUIETO_INICIO + viaje), transform: fin, opacity: 1 },
        { offset: o(FUNDIDO + QUIETO_INICIO + viaje + QUIETO_FINAL), transform: fin, opacity: 1 },
        { offset: 1, transform: fin, opacity: 0 },
      ],
      { duration: total, iterations: Infinity },
    );
  }
}

/**
 * Pestaña con el nombre de la ruta, bajo su ficha: el mismo formato que las otras pestañas (bloque
 * de color, letra en negrita y en mayúsculas) en azul marino, un color que no usan el tipo, los días
 * ni los grupos. Ni bien el nombre no cabe en el ancho de la ficha, se desplaza solo hasta el final y
 * vuelve a empezar (ver {@link AnimacionNombres}), nunca con «…». El nombre completo va también en el
 * título (al pasar el mouse) y en el detalle de la ruta.
 */
@Component({
  selector: 'app-cinta-nombre',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // responsive:ok mientras se desplaza, el texto es más ancho que la cinta a propósito (marquesina):
  // la verificación responsive lo ignora solo en ese estado; la cinta y la ficha se siguen midiendo.
  template: `<span #texto class="cinta__texto" [attr.data-responsive-ignore]="mueve() ? 'marquesina' : null">{{ nombre() }}</span>`,
  host: {
    class: 'cinta-nombre',
    '[class.cinta-nombre--larga]': 'larga()',
    '[class.cinta-nombre--mueve]': 'mueve()',
    '[attr.title]': 'nombre()',
  },
  styles: `
    /* Como las pestañas de tipo y días: 0,68rem en negrita y mayúsculas, blanco sobre su color
       (azul marino #13294b: 14,6:1; en el tema oscuro #26467a: 9,4:1). Alto de la fila de datos. */
    :host {
      display: block;
      min-width: 0;
      height: var(--cinta-alto, 1.375rem);
      padding: 0 0.375rem;
      overflow: hidden;
      font-size: 0.68rem;
      font-weight: 700;
      line-height: var(--cinta-alto, 1.375rem);
      letter-spacing: 0.04em;
      text-align: center;
      text-transform: uppercase;
      white-space: nowrap; /* responsive:ok el nombre que no cabe se desplaza */
      color: #fff;
      background: light-dark(#13294b, #26467a);
      user-select: none;
    }

    /* Sin «…»: lo que no cabe se desplaza; quieto (reducir movimiento, impresión) se corta en el borde. */
    .cinta__texto {
      display: block;
      overflow: hidden;
      text-overflow: clip;
    }

    /* En movimiento: el texto mide lo que mide y se desliza dentro de la cinta. */
    :host(.cinta-nombre--mueve) {
      text-align: left;
    }

    :host(.cinta-nombre--mueve) .cinta__texto {
      display: inline-block;
      overflow: visible;
      will-change: transform, opacity;
    }

    @media (prefers-reduced-motion: reduce) {
      :host(.cinta-nombre--mueve) .cinta__texto {
        display: block;
        overflow: hidden;
      }
    }

    @media print {
      :host .cinta__texto {
        display: block !important;
        overflow: hidden !important;
        transform: none !important;
        opacity: 1 !important;
      }
    }
  `,
})
export class CintaNombre {
  private readonly animaciones = inject(AnimacionNombres);
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly texto = viewChild.required<ElementRef<HTMLElement>>('texto');

  readonly nombre = input.required<string>();
  /** false: siempre quieta, cortada en el borde (sin «…»). */
  readonly animar = input(true);

  /** El nombre no cabe en la cinta. */
  readonly larga = signal(false);
  /** El nombre se está desplazando (no cabe y no se pidió reducir movimiento). */
  readonly mueve = signal(false);
  /** Lo pone {@link AnimacionNombres}: suelta los eventos de la ficha al quitar la cinta. */
  alSalir: (() => void) | null = null;

  get anfitrion(): HTMLElement {
    return this.elemento.nativeElement;
  }

  get textoEl(): HTMLElement {
    return this.texto().nativeElement;
  }

  constructor() {
    let registrada = false;
    afterNextRender(() => {
      if (this.animar()) {
        this.animaciones.registrar(this);
        registrada = true;
      }
    });
    effect(() => {
      this.nombre();
      if (registrada) {
        queueMicrotask(() => this.animaciones.remedir(this));
      }
    });
    inject(DestroyRef).onDestroy(() => {
      if (registrada) {
        this.animaciones.quitar(this);
      }
    });
  }
}
