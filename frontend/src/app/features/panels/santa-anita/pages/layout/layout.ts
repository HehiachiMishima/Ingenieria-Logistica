import { ChangeDetectionStrategy, Component } from '@angular/core';
import { SANTA_ANITA, calcularEstructura } from '../../data/estructura';
import { LienzoSantaAnita } from '../../ui/visor-santa-anita/visor-santa-anita';

/**
 * Layout 3D del mezanine de Santa Anita: la estructura y las ubicaciones, a todo el contenido del panel. Sin
 * controles ni cifras a la vista; el modelo se gira y se acerca con el mouse o el dedo. Los
 * códigos se leen en las placas: en el pasillo, con el número de bahía, y en el lado de carga.
 */
@Component({
  selector: 'app-santa-anita-layout',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LienzoSantaAnita],
  templateUrl: './layout.html',
  styleUrl: './layout.scss',
})
export class SantaAnitaLayout {
  protected readonly estructura = calcularEstructura(SANTA_ANITA);
  protected readonly descripcion =
    `Modelo 3D del mezanine de Santa Anita: ${SANTA_ANITA.pisos} pisos con dos filas de rack deslizante enfrentadas, ` +
    `${this.estructura.canales.length / SANTA_ANITA.pisos} canales por piso y ${this.estructura.canales.length} en total, ` +
    `${this.estructura.canales.filter((c) => c.codigo !== null).length} con código de ubicación. ` +
    `Las bahías impares quedan a un lado del pasillo y las pares al otro, cada una con su letrero. ` +
    `Cada fila tiene una escalera a media fila y cada losa, una puerta de paletas en cada extremo.`;
}
