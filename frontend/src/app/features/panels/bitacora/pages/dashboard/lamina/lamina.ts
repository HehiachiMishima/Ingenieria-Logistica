import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { CopiarImagen } from '../../../../../../shared/ui/copiar-imagen/copiar-imagen';
import { CasosLargos } from '../casos-largos/casos-largos';
import { Causas } from '../causas/causas';
import { IncidenciasMes } from '../incidencias-mes/incidencias-mes';
import { Lamina } from './lamina.logica';

/**
 * Lámina del periodo: título, indicadores, meses, causas y casos en una sola
 * tarjeta, para copiarla completa y pegarla en la presentación. La imagen sale
 * siempre a 1760 px, casi 16:9; en pantalla la misma lámina se acomoda al ancho que haya.
 */
@Component({
  selector: 'app-lamina',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CasosLargos, Causas, CopiarImagen, IncidenciasMes],
  template: `
    @let l = datos();
    <article class="dash-card lamina">
      <div class="lamina__interior" [class.lamina__interior--cargando]="cargando()">
        <header class="lamina__cabecera">
          <h2 class="lamina__titulo">{{ l.titulo }}</h2>
          <p class="lamina__sub">{{ l.subtitulo }}</p>
          <ui-copiar-imagen nombre="Lámina del periodo" [ancho]="1760" [deshabilitado]="cargando()" />
        </header>

        <ul class="lamina__indicadores">
          @for (i of l.indicadores; track $index) {
            <li class="lamina__caja lamina__indicador" [class.lamina__indicador--destacado]="i.destacado">
              <span class="lamina__etiqueta">{{ i.etiqueta }}</span>
              <strong class="lamina__valor">@if (i.esNombre) {<span class="lamina__nombre" [style.--letras]="i.valor.length">{{ i.valor }}</span>} @else {<span>{{ i.valor }}</span>}@if (i.unidad) {<span class="lamina__unidad">{{ i.unidad }}</span>}</strong>
              <span class="lamina__nota">{{ i.nota }}</span>
            </li>
          }
        </ul>

        <div class="lamina__cuerpo">
          <section class="lamina__caja lamina__meses">
            <h3 class="lamina__subtitulo">Incidencias por mes</h3>
            <app-incidencias-mes [meses]="l.meses" />
          </section>
          <section class="lamina__caja lamina__causas">
            <app-causas [datos]="l.causas" />
          </section>
          <section class="lamina__caja lamina__casos">
            <h3 class="lamina__subtitulo">{{ l.tituloCasos }}</h3>
            <app-casos-largos [casos]="l.casos" [columnas]="l.columnas" />
            @if (l.resto) {
              <p class="lamina__resto">{{ l.resto }}</p>
            }
          </section>
        </div>
      </div>
    </article>
  `,
  styleUrl: './lamina.scss',
})
export class LaminaPeriodo {
  readonly datos = input.required<Lamina>();
  readonly cargando = input<boolean>(false);
}
