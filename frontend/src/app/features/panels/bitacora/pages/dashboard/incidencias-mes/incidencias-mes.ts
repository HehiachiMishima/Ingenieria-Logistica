import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { BarraMes } from '../dashboard.logica';

/** Incidencias por mes: los meses del filtro resaltados y los demás de contexto. */
@Component({
  selector: 'app-incidencias-mes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ol class="im" [class.im--muchos]="meses().length > 6">
      @for (m of meses(); track m.mes) {
        <li class="im__mes" [class.im__mes--elegido]="m.elegido">
          <span class="im__aire" [style.flex-grow]="1 - m.proporcion"></span>
          <strong class="im__total">{{ m.total }}</strong>
          <span class="im__barra" [style.flex-grow]="m.proporcion"></span>
          <span class="im__nombre">{{ m.etiqueta }}</span>
        </li>
      }
    </ol>
  `,
  styles: `
    :host { display: flex; min-width: 0; container-type: inline-size; }
    .im { flex: 1; display: flex; min-width: 0; min-height: 11.5em; overflow-x: auto; }
    .im__mes { flex: 1; display: flex; flex-direction: column; min-width: 2.6em; text-align: center; }
    /* Aire + barra se reparten el alto: así la cifra queda siempre pegada a su barra. */
    .im__aire { flex: 0 1 0; }
    .im__total { margin-bottom: 0.25em; font-size: 1.05em; font-weight: 700; line-height: 1.3; color: var(--text); font-variant-numeric: tabular-nums; }
    .im__barra { flex: 0 1 0; width: min(62%, 3.2em); margin-inline: auto; border-radius: 3px 3px 0 0; background: var(--chart-contexto); }
    .im__nombre { padding: 0.45em 2px 0; border-top: 1px solid var(--border-strong); font-size: 0.92em; color: var(--text-3); }
    .im__mes--elegido .im__barra { background: var(--chart-fuerte); }
    /* Columnas angostas: «Dic 1–21» baja a dos líneas, cortado en el espacio; todas reservan ese alto para no desnivelar las barras. */
    .im--muchos .im__nombre { height: 3.5em; padding-inline: 0; font-size: 0.85em; word-spacing: 10em; }
    .im--muchos .im__mes { min-width: 2.05em; }
    @container (max-width: 27em) { .im__nombre { height: 3.5em; word-spacing: 10em; } }
    /* Celular con muchos meses: ya no entran todos y se desplaza. */
    @container (max-width: 24em) { .im--muchos .im__mes { min-width: 2.5em; } }
  `,
})
export class IncidenciasMes {
  readonly meses = input.required<BarraMes[]>();
}
