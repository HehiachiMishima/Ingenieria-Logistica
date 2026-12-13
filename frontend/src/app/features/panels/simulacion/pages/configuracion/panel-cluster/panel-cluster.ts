import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Icon } from '../../../../../../shared/ui/icon/icon';
import { EnteroPipe, HorasPipe } from '../../../numero.pipe';
import { LIMITES } from '../../../simulacion-formato';
import { type BloqueMatriz } from '../configuracion.tipos';
import { BloquesMatriz } from '../estado/bloques';
import { ClustersEscenario } from '../estado/clusters';
import { DatosConfiguracion } from '../estado/datos';
import { FichaRutaCluster } from '../estado/ficha';
import { MenusConfiguracion } from '../estado/menus';
import { ParametrosSimulacion } from '../estado/parametros';
import { PasosCluster } from '../estado/pasos';
import { ResumenClusters } from '../estado/resumen';
import { RutasData } from '../estado/rutas-data';
import { SeleccionRutas } from '../estado/seleccion';

/**
 * Panel izquierdo de un bloque de la planilla: nombre, avance, el paso que toca, qué frecuencias se ven
 * y su cierre. En DATA, crear rutas y elegirlas todas.
 */
@Component({
  selector: 'app-cfg-panel-cluster',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EnteroPipe, HorasPipe, Icon],
  templateUrl: './panel-cluster.html',
  styleUrl: './panel-cluster.scss',
})
export class PanelCluster {
  protected readonly datos = inject(DatosConfiguracion);
  protected readonly parametros = inject(ParametrosSimulacion);
  protected readonly resumen = inject(ResumenClusters);
  protected readonly matriz = inject(BloquesMatriz);
  protected readonly pasos = inject(PasosCluster);
  protected readonly ficha = inject(FichaRutaCluster);
  protected readonly seleccion = inject(SeleccionRutas);
  protected readonly menus = inject(MenusConfiguracion);
  protected readonly rutasData = inject(RutasData);
  protected readonly clusters = inject(ClustersEscenario);

  readonly bloque = input.required<BloqueMatriz>();

  protected readonly limitesValidos = LIMITES;
}
