import { ChangeDetectionStrategy, Component, inject, input, TemplateRef } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Icon } from '../../../../../../shared/ui/icon/icon';
import { EnteroPipe } from '../../../numero.pipe';
import { DatosConfiguracion } from '../estado/datos';
import { RutasData } from '../estado/rutas-data';
import { SeleccionRutas } from '../estado/seleccion';

/**
 * Barra de las rutas elegidas: cuántas son, asignarles tipo, frecuencia o grupo, y eliminarlas.
 */
@Component({
  selector: 'app-cfg-seleccion',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EnteroPipe, Icon, NgTemplateOutlet],
  templateUrl: './barra-seleccion.html',
  styleUrl: './barra-seleccion.scss',
})
export class BarraSeleccion {
  protected readonly datos = inject(DatosConfiguracion);
  protected readonly seleccion = inject(SeleccionRutas);
  protected readonly rutasData = inject(RutasData);

  /** Dibujo de la caja de bultos: el mismo de las rutas de la planilla. */
  readonly cajaBulto = input.required<TemplateRef<unknown>>();
}
