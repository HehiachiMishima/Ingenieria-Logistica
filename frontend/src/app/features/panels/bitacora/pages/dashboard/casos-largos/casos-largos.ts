import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { CasoTabla, ColumnasCasos } from '../dashboard.logica';

/** Casos de mayor duración con lo que pasó en cada uno; en espacios angostos cada fila es una ficha. */
@Component({
  selector: 'app-casos-largos',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (casos().length === 0) {
      <p class="dash-card__vacio">No hay incidencias cerradas con estos filtros.</p>
    } @else {
      <table class="cl">
        <thead>
          <tr>
            <th scope="col">Fecha</th>
            <th scope="col">Qué pasó</th>
            @if (columnas().lugar; as lugar) {
              <th scope="col">{{ lugar }}</th>
            }
            @if (columnas().causa) {
              <th scope="col">Casuística</th>
            }
            <th scope="col">Duración</th>
          </tr>
        </thead>
        <tbody>
          @for (c of casos(); track c.ticket) {
            <tr [title]="c.detalle">
              <td class="cl__fecha">{{ c.fecha }}</td>
              <td class="cl__paso"><strong>{{ c.quePaso }}</strong><span class="cl__afecto">{{ c.queAfecto }}</span></td>
              @if (columnas().lugar) {
                <td class="cl__lugar" [class.cl__lugar--sistema]="columnas().lugar === 'Sistema'">{{ c.lugar }}</td>
              }
              @if (columnas().causa) {
                <td class="cl__causa">
                  <span class="cl__marca"><i class="cl__punto" [class.cl__principal]="c.principal"></i>{{ c.causa }}</span>
                </td>
              }
              <td class="cl__duracion">
                <span class="cl__marca">
                  <span class="cl__barra" [class.cl__principal]="c.principal" [style.--p]="c.proporcion"></span>{{ c.duracion }}
                </span>
              </td>
            </tr>
          }
        </tbody>
      </table>
    }
  `,
  styles: `
    :host { display: block; min-width: 0; container-type: inline-size; }
    .cl { width: 100%; border-collapse: collapse; line-height: 1.35; }
    th { padding: 0 1.2em 0.7em 0; text-align: left; font-weight: 400; white-space: nowrap; color: var(--text-3); }
    td { padding: 0.72em 1.2em 0.72em 0; border-top: 1px solid var(--border); color: var(--text-2); }
    th:last-child, td:last-child { padding-right: 0; }
    .cl__fecha, .cl__duracion { font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; color: var(--text); }
    /* Lo que sobra de ancho es para «Qué pasó», también cuando hay menos columnas. */
    .cl__fecha { width: 3.4em; }
    .cl__paso, .cl__lugar { overflow-wrap: anywhere; }
    .cl__paso { min-width: 12em; }
    .cl__paso strong { display: block; font-size: 1.05em; font-weight: 700; color: var(--text); }
    .cl__afecto { display: block; font-size: 0.92em; color: var(--text-3); }
    /* Ancho preferido, no mínimo: «Punta Negra» y «Pedidos que no migran» van en una línea si hay sitio. */
    .cl__lugar { width: 7.2em; }
    .cl__lugar--sistema { width: 8.6em; }
    .cl__causa { width: 13.4em; }
    .cl__marca { display: flex; align-items: center; gap: 0.5em; }
    .cl__punto { flex: none; width: 0.65em; height: 0.65em; border-radius: 50%; background: var(--chart-fuerte); }
    .cl__barra { flex: none; width: calc(5.6em * var(--p)); min-width: 4px; height: 0.95em; border-radius: 2px; background: var(--chart-fuerte); }
    /* Reserva el largo de la mayor barra con su texto: la columna no cambia de ancho entre filas. */
    .cl__duracion { width: 11.8em; min-width: 11.8em; }
    .cl__principal { background: var(--brand); }

    /* En em: con la letra del navegador agrandada también pasa a fichas antes de salirse. */
    @container (max-width: 48em) {
      .cl, tbody { display: block; }
      thead { display: none; }
      tr { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.25em 1em; padding: 0.8em 0; border-top: 1px solid var(--border); }
      td { padding: 0; border: 0; }
      .cl__paso, .cl__duracion { flex: 0 0 100%; min-width: 0; }
      .cl__paso { order: -2; }
      .cl__duracion { order: -1; }
      .cl__fecha, .cl__lugar, .cl__causa, .cl__duracion { width: auto; }
      .cl__fecha { font-weight: 400; color: var(--text-2); }
    }
  `,
})
export class CasosLargos {
  readonly casos = input.required<CasoTabla[]>();
  readonly columnas = input<ColumnasCasos>({ lugar: 'Centro', causa: true });
}
