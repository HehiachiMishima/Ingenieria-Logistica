import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
} from '@angular/core';

/**
 * Luz de cada panel (por id de `PanelDef`): aura, haz, charco y anillo del pedestal. Es de la
 * ilustración, no del tema: el pedestal es oscuro en tema claro y oscuro.
 */
const LUZ: Record<string, string> = {
  admin: '#a78bfa',
  bitacora: '#fb7185',
  simulacion: '#22d3ee',
  'simulacion-santa': '#60a5fa',
  analisis: '#f472b6',
  trazabilidad: '#2dd4bf',
  logistica: '#4ade80',
  automatizacion: '#818cf8',
  sincronizacion: '#fbbf24',
  mezanine: '#fb923c',
};

/** Panel sin luz propia (uno nuevo que aún no tiene figura): gris. */
const LUZ_NEUTRA = '#94a3b8';

/** Distancia del centro (−0,5 a 0,5) a la que llega la inclinación: más allá no gira más. */
const limitar = (v: number): number => Math.max(-0.5, Math.min(0.5, v));

/**
 * Ícono «pedestal con luz» de un panel del inicio: el objeto del panel flota sobre un pedestal
 * de vidrio, con una luz de su color que recorre el borde. Al pasar el mouse o enfocar la tarjeta
 * el objeto sube y hace su acción (el engranaje gira, el portón se abre…), y con el mouse encima
 * el ícono se inclina hacia el cursor. Decorativo: la tarjeta lleva el nombre accesible. Sin
 * acceso: gris y quieto. Con «reducir movimiento»: sin animaciones ni inclinación.
 */
@Component({
  selector: 'app-icono-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet],
  host: {
    'aria-hidden': 'true',
    '[class.bloqueado]': 'bloqueado()',
    '[style.--luz]': 'luz()',
    '[style.--orden]': 'orden()',
  },
  templateUrl: './icono-panel.html',
  styleUrl: './icono-panel.scss',
})
export class IconoPanel {
  /** Id del panel (`PanelDef.id`): elige la figura y la luz. */
  readonly panel = input.required<string>();
  /** Sin acceso: en gris y sin movimiento. */
  readonly bloqueado = input(false);
  /** Posición en la bandeja: desfasa las animaciones para que no se muevan todos a la vez. */
  readonly orden = input(0);

  readonly luz = computed(() => LUZ[this.panel()] ?? LUZ_NEUTRA);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);

    // Inclinación hacia el cursor. Escuchas directas sobre el ícono (no del framework): mover el
    // mouse solo cambia dos variables CSS y no dispara detección de cambios.
    afterNextRender(() => {
      if (!matchMedia('(prefers-reduced-motion: no-preference)').matches) return;

      let caja: DOMRect | null = null;
      const entrar = (): void => {
        caja = host.getBoundingClientRect();
      };
      const mover = (e: PointerEvent): void => {
        if (e.pointerType !== 'mouse' || this.bloqueado()) return;
        caja ??= host.getBoundingClientRect();
        host.style.setProperty('--inclina-x', limitar((e.clientX - caja.left) / caja.width - 0.5).toFixed(3));
        host.style.setProperty('--inclina-y', limitar((e.clientY - caja.top) / caja.height - 0.5).toFixed(3));
      };
      const salir = (): void => {
        caja = null;
        host.style.removeProperty('--inclina-x');
        host.style.removeProperty('--inclina-y');
      };

      host.addEventListener('pointerenter', entrar);
      host.addEventListener('pointermove', mover);
      host.addEventListener('pointerleave', salir);
      destroyRef.onDestroy(() => {
        host.removeEventListener('pointerenter', entrar);
        host.removeEventListener('pointermove', mover);
        host.removeEventListener('pointerleave', salir);
      });
    });
  }
}
