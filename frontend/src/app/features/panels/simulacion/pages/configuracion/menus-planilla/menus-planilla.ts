import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { PERMISOS } from '../../../../../../core/config/permisos';
import { HasPermiso } from '../../../../../../shared/directives/has-permiso.directive';
import { Icon } from '../../../../../../shared/ui/icon/icon';
import { DatosConfiguracion } from '../estado/datos';
import { MenusConfiguracion } from '../estado/menus';

/**
 * Menú «Acciones» de un cluster y «Más acciones» de la barra.
 */
@Component({
  selector: 'app-cfg-menus',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HasPermiso, Icon],
  templateUrl: './menus-planilla.html',
  styleUrls: ['../estilos/comunes.scss', './menus-planilla.scss'],
})
export class MenusPlanilla {
  protected readonly datos = inject(DatosConfiguracion);
  protected readonly menus = inject(MenusConfiguracion);

  protected readonly permisos = PERMISOS;
}
