import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { PERMISOS } from '../../../../../../core/config/permisos';
import { HasPermiso } from '../../../../../../shared/directives/has-permiso.directive';
import { Icon } from '../../../../../../shared/ui/icon/icon';
import { FiltrosActivos } from '../../../../../../shared/ui/panel-filtros/filtros-activos';
import { PanelFiltros } from '../../../../../../shared/ui/panel-filtros/panel-filtros';
import { SelectMultiple } from '../../../../../../shared/ui/select-multiple/select-multiple';
import { AvanceClusters } from '../estado/avance';
import { BalanceoClusters } from '../estado/balanceo';
import { BloquesMatriz } from '../estado/bloques';
import { ClustersEscenario } from '../estado/clusters';
import { DatosConfiguracion } from '../estado/datos';
import { FiltrosRutas } from '../estado/filtros';
import { MenusConfiguracion } from '../estado/menus';

/**
 * Barra de la planilla: buscador, filtros, cuántos clusters hay y las acciones sobre todo el registro.
 */
@Component({
  selector: 'app-cfg-barra',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FiltrosActivos, HasPermiso, Icon, PanelFiltros, SelectMultiple],
  templateUrl: './barra-planilla.html',
  styleUrls: ['../estilos/comunes.scss', './barra-planilla.scss'],
})
export class BarraPlanilla {
  protected readonly datos = inject(DatosConfiguracion);
  protected readonly avance = inject(AvanceClusters);
  protected readonly filtros = inject(FiltrosRutas);
  protected readonly matriz = inject(BloquesMatriz);
  protected readonly balanceo = inject(BalanceoClusters);
  protected readonly menus = inject(MenusConfiguracion);
  protected readonly clusters = inject(ClustersEscenario);

  protected readonly permisos = PERMISOS;
}
