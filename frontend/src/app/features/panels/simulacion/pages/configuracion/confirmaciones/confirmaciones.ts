import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Icon } from '../../../../../../shared/ui/icon/icon';
import { Modal } from '../../../../../../shared/ui/modal/modal';
import { EnteroPipe } from '../../../numero.pipe';
import { BalanceoClusters } from '../estado/balanceo';
import { ClustersEscenario } from '../estado/clusters';
import { DatosConfiguracion } from '../estado/datos';
import { ParametrosSimulacion } from '../estado/parametros';
import { RutasData } from '../estado/rutas-data';

/**
 * Confirmaciones de las acciones que cambian muchas rutas o no se pueden deshacer.
 */
@Component({
  selector: 'app-cfg-confirmaciones',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EnteroPipe, Icon, Modal],
  templateUrl: './confirmaciones.html',
  styleUrls: ['../estilos/comunes.scss', './confirmaciones.scss'],
})
export class Confirmaciones {
  protected readonly datos = inject(DatosConfiguracion);
  protected readonly parametros = inject(ParametrosSimulacion);
  protected readonly balanceo = inject(BalanceoClusters);
  protected readonly rutasData = inject(RutasData);
  protected readonly clusters = inject(ClustersEscenario);
}
