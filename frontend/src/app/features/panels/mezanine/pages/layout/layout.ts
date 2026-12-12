import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TORRE_BASE, calcularTorre, resumenTorre } from '../../data/torre';
import { VisorMezanine } from '../../ui/visor-mezanine/visor-mezanine';

const escaleras = (n: number): string => (n === 1 ? 'una escalera' : `${n} escaleras`);

/**
 * Layout 3D del mezanine: solo la estructura de la torre de picking, a todo el contenido del panel,
 * sin etiquetas ni cifras a la vista (las cifras quedan en la descripción para lectores de pantalla).
 * Solo lectura: sin controles ni simulación; el modelo se gira y se acerca con el mouse o el dedo.
 */
@Component({
  selector: 'app-mezanine-layout',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [VisorMezanine],
  templateUrl: './layout.html',
  styleUrl: './layout.scss',
})
export class MezanineLayout {
  protected readonly geometria = calcularTorre(TORRE_BASE);
  private readonly resumen = resumenTorre(this.geometria);
  protected readonly descripcion =
    `Modelo 3D de la torre de picking: dos filas de rack deslizante con ${this.resumen.canalesPorPiso} ` +
    `canales por piso en ${this.resumen.niveles} niveles (${this.resumen.canalesTotales} canales), ` +
    `pasillo de ${TORRE_BASE.pasillo.toLocaleString('es-PE', { minimumFractionDigits: 1 })} m con columnas al centro ` +
    `y ${escaleras(this.geometria.huecos.length)} dentro de las filas, junto al pasillo. ` +
    `En el piso del pasillo, una franja amarilla encierra ${this.resumen.ubicacionesFranja} ubicaciones de paleta. ` +
    `Cada canal, en cada nivel, y cada ubicación del piso llevan una placa grande con su código ` +
    `(área, pasillo, bahía y nivel).`;
}
