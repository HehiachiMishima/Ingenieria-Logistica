import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * Colores del ícono de cada panel (por id de `PanelDef`): «luz» es el trazo, su brillo y el
 * borde que gira; «tono» tiñe el fondo de la ficha. Son de la ilustración, no del tema: la
 * ficha es oscura en tema claro y oscuro.
 */
const COLORES: Record<string, readonly [luz: string, tono: string]> = {
  admin: ['#a78bfa', '#6d28d9'],
  bitacora: ['#fb7185', '#e11d48'],
  simulacion: ['#22d3ee', '#0891b2'],
  'simulacion-santa': ['#60a5fa', '#1d4ed8'],
  analisis: ['#f472b6', '#db2777'],
  trazabilidad: ['#2dd4bf', '#0f766e'],
  logistica: ['#4ade80', '#15803d'],
  automatizacion: ['#818cf8', '#4338ca'],
  sincronizacion: ['#fbbf24', '#d97706'],
};

/** Panel sin color propio (uno nuevo que aún no tiene ícono): gris. */
const NEUTRO = ['#94a3b8', '#475569'] as const;

/**
 * Ícono «borde de luz» de un panel del inicio: ficha oscura con una luz de su color que
 * recorre el borde, trazo que se dibuja al cargar y una acción propia (el engranaje gira, el
 * camión avanza…) al pasar el mouse o enfocar la tarjeta. Decorativo: la tarjeta lleva el
 * nombre accesible. Sin acceso: gris y quieto. Con «reducir movimiento»: sin animaciones.
 */
@Component({
  selector: 'app-icono-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[class.bloqueado]': 'bloqueado()',
    '[style.--luz]': 'colores()[0]',
    '[style.--tono]': 'colores()[1]',
    '[style.--orden]': 'orden()',
  },
  templateUrl: './icono-panel.html',
  styleUrl: './icono-panel.scss',
})
export class IconoPanel {
  /** Id del panel (`PanelDef.id`): elige el dibujo y los colores. */
  readonly panel = input.required<string>();
  /** Sin acceso: en gris y sin movimiento. */
  readonly bloqueado = input(false);
  /** Posición en la bandeja: escalona el trazo de entrada. */
  readonly orden = input(0);

  readonly colores = computed(() => COLORES[this.panel()] ?? NEUTRO);
}
