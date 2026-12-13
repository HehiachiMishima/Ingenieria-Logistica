import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { DirectorioUsuarios } from '../../../../../../core/services/directorio-usuarios';
import { posicionMenu } from '../configuracion.reglas';
import type { AccionCluster, PosicionMenu } from '../configuracion.tipos';
import { AvanceClusters } from './avance';
import { BalanceoClusters } from './balanceo';
import { DatosConfiguracion } from './datos';
import { PasosCluster } from './pasos';

/**
 * Menú «Acciones» de un cluster y «Más acciones» de la barra: dónde se dibujan, el foco y el cierre.
 */
@Injectable()
export class MenusConfiguracion {
  private readonly directorio = inject(DirectorioUsuarios);
  private readonly datos = inject(DatosConfiguracion);
  private readonly pasos = inject(PasosCluster);
  private readonly avance = inject(AvanceClusters);
  private readonly balanceo = inject(BalanceoClusters);

  /**
   * Menú abierto: de qué cluster, dónde se dibuja (bajo su botón o, si no cabe, encima) y el
   * botón que lo abrió (recibe el foco al cerrarlo con Escape).
   */
  readonly menuAcciones = signal<
    (PosicionMenu & { id: number; nombre: string; ancla: HTMLElement }) | null
  >(null);

  readonly accionesMenu = computed<AccionCluster[]>(() => {
    const menu = this.menuAcciones();
    if (!menu) {
      return [];
    }
    this.datos.configs();
    return this.pasos.accionesDe(menu.id);
  });

  /** Aviso del menú: por qué está en espera. */
  readonly avisoMenu = computed(() => {
    const menu = this.menuAcciones();
    if (!menu) {
      return null;
    }
    this.datos.configs();
    const a = this.avance.avanceCluster(menu.id);
    if (a.vacio) {
      return 'Sin rutas: arrástralas desde DATA para balancearlo.';
    }
    return a.esperaA && !a.cerrado ? `Se habilita cuando cierres ${a.esperaA}.` : null;
  });

  abrirAcciones(evento: Event, cluster: { id: number; nombre: string }): void {
    const boton = evento.currentTarget;
    if (!(boton instanceof HTMLElement)) {
      return;
    }
    if (this.menuAcciones()?.id === cluster.id) {
      this.menuAcciones.set(null);
      return;
    }
    this.datos.detalle.set(null);
    this.menuMas.set(null);
    this.menuAcciones.set({
      id: cluster.id,
      nombre: cluster.nombre,
      // 6 pasos: unos 380 px de alto.
      ...posicionMenu(boton, { ancho: 300, altoEstimado: 380, alinear: 'izquierda' }),
      ancla: boton,
    });
    // El foco entra al menú (al primer paso habilitado) para usarlo con el teclado.
    setTimeout(() => this.enfocarMenu(0, 1));
  }

  /** Cierra el menú; con `devolverFoco`, el foco vuelve a su botón «Acciones». */
  cerrarMenu(devolverFoco = true): void {
    const menu = this.menuAcciones();
    this.menuAcciones.set(null);
    if (devolverFoco) {
      menu?.ancla.focus({ preventScroll: true });
    }
  }

  ejecutarAccion(clave: AccionCluster['clave']): void {
    const menu = this.menuAcciones();
    this.menuAcciones.set(null);
    if (!menu) {
      return;
    }
    this.ejecutarEn({ id: menu.id, nombre: menu.nombre }, clave);
  }

  /** Botón del paso en el panel: ejecuta el que toca sin abrir el menú. */
  pulsarPaso(cluster: { id: number; nombre: string }, clave: AccionCluster['clave']): void {
    this.menuAcciones.set(null);
    this.ejecutarEn(cluster, clave);
  }

  private ejecutarEn(cluster: { id: number; nombre: string }, clave: AccionCluster['clave']): void {
    switch (clave) {
      case 'DIARIAS':
        this.balanceo.balancear(cluster, 'DIA');
        break;
      case 'LXV':
      case 'MJS':
        this.balanceo.balancear(cluster, clave);
        break;
      case 'OPERARIOS':
        this.balanceo.asignarOperarios(cluster);
        break;
      case 'CERRAR':
        this.balanceo.cerrar(cluster);
        break;
      case 'RESTABLECER':
        this.balanceo.confirmarRestablecerCluster(cluster);
        break;
      case 'REABRIR':
        this.balanceo.confirmarReabrir(cluster);
        break;
    }
  }

  /** El menú se cierra al tocar fuera, con Escape, al desplazar o al cambiar el tamaño. */
  private readonly cierreAcciones = effect((alLimpiar) => {
    if (!this.menuAcciones()) {
      return;
    }
    const fuera = (objetivo: EventTarget | null) =>
      !(objetivo instanceof Element) ||
      (!objetivo.closest('.mz-menu') && !objetivo.closest('.mz-panel__acciones-boton'));
    const alTocar = (e: PointerEvent) => {
      if (fuera(e.target)) {
        this.menuAcciones.set(null);
      }
    };
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        this.cerrarMenu();
      }
    };
    const alMover = (e: Event) => {
      if (fuera(e.target)) {
        this.menuAcciones.set(null);
      }
    };
    const alRedimensionar = () => this.menuAcciones.set(null);
    document.addEventListener('pointerdown', alTocar, true);
    document.addEventListener('keydown', alTeclear);
    document.addEventListener('scroll', alMover, { capture: true, passive: true });
    window.addEventListener('resize', alRedimensionar);
    alLimpiar(() => {
      document.removeEventListener('pointerdown', alTocar, true);
      document.removeEventListener('keydown', alTeclear);
      document.removeEventListener('scroll', alMover, true);
      window.removeEventListener('resize', alRedimensionar);
    });
  });

  /**
   * Menú «Más acciones» (ventanas bajas o angostas: la barra no cabe en una fila): dónde se dibuja
   * (bajo su botón o, si no cabe, encima) y el botón que lo abrió (recibe el foco con Escape).
   */
  readonly menuMas = signal<(PosicionMenu & { ancla: HTMLElement }) | null>(null);

  abrirMas(evento: Event): void {
    const boton = evento.currentTarget;
    if (!(boton instanceof HTMLElement)) {
      return;
    }
    if (this.menuMas()) {
      this.menuMas.set(null);
      return;
    }
    this.menuAcciones.set(null);
    this.menuMas.set({
      // Alineado al borde derecho del botón (la barra lo deja a la derecha).
      ...posicionMenu(boton, { ancho: 300, altoEstimado: 280, alinear: 'derecha' }),
      ancla: boton,
    });
    setTimeout(() => this.enfocarMenu(0, 1));
  }

  accionMas(accion: 'guardar' | 'cargar' | 'cambios' | 'restablecer'): void {
    this.menuMas.set(null);
    switch (accion) {
      case 'guardar':
      case 'cargar':
        this.balanceo.elegirBalanceoGuardado(accion);
        break;
      case 'cambios':
        this.verCambios();
        break;
      case 'restablecer':
        this.balanceo.confirmarRestablecer();
        break;
    }
  }

  /** «Más acciones» se cierra al tocar fuera, con Escape (el foco vuelve al botón), al desplazar o al cambiar el tamaño. */
  private readonly cierreMas = effect((alLimpiar) => {
    const menu = this.menuMas();
    if (!menu) {
      return;
    }
    const fuera = (objetivo: EventTarget | null) =>
      !(objetivo instanceof Element) ||
      (!objetivo.closest('.mz-menu--mas') && !objetivo.closest('.toolbar__mas'));
    const alTocar = (e: PointerEvent) => fuera(e.target) && this.menuMas.set(null);
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        this.menuMas.set(null);
        menu.ancla.focus({ preventScroll: true });
      }
    };
    const alMover = (e: Event) => fuera(e.target) && this.menuMas.set(null);
    const alRedimensionar = () => this.menuMas.set(null);
    document.addEventListener('pointerdown', alTocar, true);
    document.addEventListener('keydown', alTeclear);
    document.addEventListener('scroll', alMover, { capture: true, passive: true });
    window.addEventListener('resize', alRedimensionar);
    alLimpiar(() => {
      document.removeEventListener('pointerdown', alTocar, true);
      document.removeEventListener('keydown', alTeclear);
      document.removeEventListener('scroll', alMover, { capture: true });
      window.removeEventListener('resize', alRedimensionar);
    });
  });

  /** Flechas, Inicio y Fin recorren los pasos habilitados; Escape cierra y devuelve el foco. */
  navegarMenu(evento: KeyboardEvent): void {
    const items = this.itemsMenu();
    const actual = items.indexOf(document.activeElement as HTMLElement);
    if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
      evento.preventDefault();
      const paso = evento.key === 'ArrowDown' ? 1 : -1;
      this.enfocarMenu(actual + paso, paso);
    } else if (evento.key === 'Home' || evento.key === 'End') {
      evento.preventDefault();
      this.enfocarMenu(
        evento.key === 'Home' ? 0 : items.length - 1,
        evento.key === 'Home' ? 1 : -1,
      );
    } else if (evento.key === 'Tab') {
      this.cerrarMenu(false);
      this.menuMas.set(null);
    }
  }

  private itemsMenu(): HTMLElement[] {
    return Array.from(document.querySelectorAll<HTMLElement>('.mz-menu [role="menuitem"]'));
  }

  private enfocarMenu(desde: number, paso: 1 | -1): void {
    const items = this.itemsMenu();
    if (items.length === 0) {
      return;
    }
    for (let i = 0; i < items.length; i++) {
      const indice = (((desde + i * paso) % items.length) + items.length) % items.length;
      if (!(items[indice] as HTMLButtonElement).disabled) {
        items[indice].focus();
        return;
      }
    }
  }

  readonly historialAbierto = signal(false);

  /** El modal carga el historial del registro elegido al abrirse. */
  verCambios(): void {
    if (this.datos.seleccionado()) {
      this.directorio.cargar();
      this.historialAbierto.set(true);
    }
  }
}
