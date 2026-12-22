import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { ComparacionCausas } from '../dashboard.logica';

/** Peso de cada causa en el periodo elegido, frente a los meses anteriores si hay con qué comparar. */
@Component({
  selector: 'app-causas',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let c = datos();
    <div class="ca__cabecera">
      <h3 class="ca__titulo">Casuística por causa, %</h3>
      @if (c.anterior) {
        <span class="ca__leyenda"><i class="ca__punto ca__punto--antes"></i>{{ c.anterior }}</span>
        <span class="ca__leyenda"><i class="ca__punto"></i>{{ c.periodo }}</span>
      }
    </div>
    <ul>
      @for (f of c.filas; track f.nombre) {
        <li class="ca__fila">
          <span class="ca__nombre">{{ f.nombre }}</span>
          <div class="ca__barras">
            @if (c.anterior) {
              <div class="ca__dato">
                <span class="ca__barra ca__barra--antes" [style.--p]="f.anterior / c.maximo"></span>{{ f.anterior }}%
              </div>
            }
            <div class="ca__dato ca__dato--ahora">
              <span class="ca__barra" [class.ca__barra--principal]="f.principal" [style.--p]="f.actual / c.maximo"></span>{{ f.actual }}%
            </div>
          </div>
        </li>
      }
    </ul>
    @if (c.sinCasos) {
      <p class="ca__nota">{{ c.sinCasos }}</p>
    }
    @if (c.nota) {
      <p class="ca__nota">{{ c.nota }}</p>
    }
  `,
  styles: `
    :host { display: block; min-width: 0; container-type: inline-size; }
    .ca__cabecera { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.2em 1em; margin-bottom: 0.4em; }
    .ca__titulo { flex: 1 1 auto; font-family: var(--font-sans); font-size: 1.1em; font-weight: 700; letter-spacing: 0; color: var(--text); }
    .ca__leyenda { display: inline-flex; align-items: center; gap: 0.4em; font-size: 0.92em; color: var(--text-3); }
    .ca__punto { flex: none; width: 0.65em; height: 0.65em; border-radius: 50%; background: var(--chart-fuerte); }
    .ca__punto--antes { background: var(--chart-contexto); }
    .ca__fila { display: grid; grid-template-columns: minmax(0, 11.2em) minmax(0, 1fr); align-items: center; gap: 0.15em 0.5em; padding: 0.42em 0; }
    .ca__fila + .ca__fila { border-top: 1px solid var(--border); }
    .ca__nombre { font-weight: 500; color: var(--text); }
    .ca__barras { min-width: 0; }
    .ca__dato { display: flex; align-items: center; gap: 0.5em; font-size: 0.92em; line-height: 1.35; color: var(--text-3); font-variant-numeric: tabular-nums; }
    .ca__dato--ahora { font-weight: 700; color: var(--text); }
    /* 3.4em libres a la derecha: ahí va el porcentaje de la barra más larga. */
    .ca__barra { flex: none; width: calc((100% - 3.4em) * var(--p)); height: 0.75em; border-radius: 2px; background: var(--chart-fuerte); }
    .ca__barra--antes { background: var(--chart-contexto); }
    .ca__barra--principal { background: var(--brand); }
    .ca__nota { margin-top: 0.5em; font-size: 0.92em; color: var(--text-3); }
    @container (max-width: 21em) { .ca__fila { grid-template-columns: minmax(0, 1fr); } }
  `,
})
export class Causas {
  readonly datos = input.required<ComparacionCausas>();
}
