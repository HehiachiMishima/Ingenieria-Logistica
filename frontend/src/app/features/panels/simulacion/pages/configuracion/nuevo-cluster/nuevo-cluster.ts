import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Icon } from '../../../../../../shared/ui/icon/icon';
import { AvanceClusters } from '../estado/avance';
import { ClustersEscenario } from '../estado/clusters';
import { DatosConfiguracion } from '../estado/datos';

/**
 * Recuadro «Nuevo cluster»: elegir su número entre los libres.
 */
@Component({
  selector: 'app-cfg-nuevo-cluster',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  templateUrl: './nuevo-cluster.html',
  styleUrls: ['../estilos/comunes.scss', './nuevo-cluster.scss'],
})
export class NuevoCluster {
  protected readonly datos = inject(DatosConfiguracion);
  protected readonly avance = inject(AvanceClusters);
  protected readonly clusters = inject(ClustersEscenario);
}
