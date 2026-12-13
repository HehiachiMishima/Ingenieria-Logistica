import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { PERMISOS } from '../../../../../core/config/permisos';
import { HasPermiso } from '../../../../../shared/directives/has-permiso.directive';
import { EmptyState } from '../../../../../shared/ui/empty-state/empty-state';
import { Icon } from '../../../../../shared/ui/icon/icon';
import { SimulacionExportar } from '../../exportar/exportar';
import { BarraPlanilla } from './barra-planilla/barra-planilla';
import { Confirmaciones } from './confirmaciones/confirmaciones';
import { BalanceoClusters } from './estado/balanceo';
import { CargaConfiguracion } from './estado/carga';
import { ClustersEscenario } from './estado/clusters';
import { DatosConfiguracion } from './estado/datos';
import { FichaRutaCluster } from './estado/ficha';
import { MenusConfiguracion } from './estado/menus';
import { ParametrosSimulacion } from './estado/parametros';
import { PIEZAS_CONFIGURACION } from './estado/piezas';
import { RutasData } from './estado/rutas-data';
import { FalloCarga } from './fallo-carga/fallo-carga';
import { FichaDetalle } from './ficha-detalle/ficha-detalle';
import { SimulacionGuiaBalanceo } from './guia-balanceo/guia-balanceo';
import { SimulacionHistorialCambios } from './historial-cambios/historial-cambios';
import { MatrizRutas } from './matriz-rutas/matriz-rutas';
import { MenusPlanilla } from './menus-planilla/menus-planilla';
import { NuevoCluster } from './nuevo-cluster/nuevo-cluster';
import { OperariosCluster } from './operarios-cluster/operarios-cluster';
import { RangoDiarias } from './rango-diarias/rango-diarias';
import { RutaForm } from './ruta-form/ruta-form';
import { TarjetaParametros } from './tarjeta-parametros/tarjeta-parametros';

/**
 * Configuración y balanceo de Titan: simulación cluster por cluster, en el orden de las olas. El cluster
 * en curso se trabaja en pasos: balancear sus diarias (aquí se elige el rango de chutes), balancear
 * L-X-V y M-J-S (cada día solo sus rutas, en ese rango), asignar los operarios (la misma cantidad para
 * los dos días) y cerrarlo (los tres a la vez). Al cerrarlo se habilita el siguiente; al cerrar el
 * último, la simulación termina.
 *
 * Esta página solo arma la pantalla: el estado y las reglas viven
 * en las piezas de `estado/` (ver estado/piezas.ts) y cada parte de la vista es un componente.
 */
@Component({
  selector: 'app-simulacion-configuracion',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    HasPermiso,
    EmptyState,
    Icon,
    SimulacionExportar,
    TarjetaParametros,
    BarraPlanilla,
    MatrizRutas,
    MenusPlanilla,
    NuevoCluster,
    Confirmaciones,
    FalloCarga,
    // Solo se usan dentro de @defer: cada uno viaja en su propio archivo.
    FichaDetalle,
    SimulacionHistorialCambios,
    SimulacionGuiaBalanceo,
    RangoDiarias,
    OperariosCluster,
    RutaForm,
  ],
  providers: PIEZAS_CONFIGURACION,
  templateUrl: './configuracion.html',
  styleUrl: './configuracion.scss',
})
export class SimulacionConfiguracion {
  private readonly router = inject(Router);
  protected readonly datos = inject(DatosConfiguracion);
  protected readonly carga = inject(CargaConfiguracion);
  private readonly parametros = inject(ParametrosSimulacion);
  protected readonly ficha = inject(FichaRutaCluster);
  protected readonly balanceo = inject(BalanceoClusters);
  protected readonly menus = inject(MenusConfiguracion);
  protected readonly rutasData = inject(RutasData);
  private readonly clusters = inject(ClustersEscenario);

  protected readonly permisos = PERMISOS;

  /** Hay cambios sin guardar: la ruta lo consulta antes de salir (simulacion.routes.ts). */
  readonly dirty = this.parametros.dirty;

  protected readonly explicacionAbierta = signal(false);

  /** Alguna acción espera confirmación: recién ahí hace falta ese componente. */
  protected readonly hayConfirmacion = computed(
    () =>
      this.datos.accionBalanceoGuardado() !== null ||
      this.parametros.bloqueoPendiente() !== null ||
      this.rutasData.eliminarPendiente() !== null ||
      this.clusters.quitarPendiente() !== null ||
      this.balanceo.restablecerAbierto() ||
      this.balanceo.clusterARestablecer() !== null ||
      this.balanceo.clusterAReabrir() !== null,
  );

  constructor() {
    this.carga.cargarOpciones();
    this.parametros.cargarPredeterminados();
  }

  protected irADashboard(): void {
    const id = this.datos.seleccionado();
    void this.router.navigate(['/simulacion/dashboard'], {
      queryParams: id ? { registro: id } : {},
    });
  }
}
