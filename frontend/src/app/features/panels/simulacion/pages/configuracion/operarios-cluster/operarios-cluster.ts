import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Icon } from '../../../../../../shared/ui/icon/icon';
import { Modal } from '../../../../../../shared/ui/modal/modal';
import { DIAS_BALANCEO, ETIQUETA_BALANCEO } from '../../../data/simulacion.model';
import { NumeroPipe } from '../../../numero.pipe';
import { LIMITES } from '../../../simulacion-formato';
import { AvanceClusters } from '../estado/avance';
import { BalanceoClusters } from '../estado/balanceo';
import { DatosConfiguracion } from '../estado/datos';

/**
 * Modal del paso «Operarios»: una cantidad para los dos días, con el mínimo y la sugerida.
 * Se descarga aparte, al abrirlo.
 */
@Component({
  selector: 'app-cfg-operarios',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, Modal, NumeroPipe],
  templateUrl: './operarios-cluster.html',
  styleUrls: ['../estilos/comunes.scss', '../estilos/paso-modal.scss', './operarios-cluster.scss'],
})
export class OperariosCluster {
  protected readonly datos = inject(DatosConfiguracion);
  private readonly avance = inject(AvanceClusters);
  protected readonly balanceo = inject(BalanceoClusters);

  protected readonly limitesValidos = LIMITES;

  /**
   * Vista previa del paso de operarios con la cantidad elegida, con las mismas reglas que el
   * servidor. La misma cantidad vale para L-X-V y M-J-S y cada día la reparte según su carga:
   * por día, cuántos chutes tienen carga (mínimo uno por chute) y cuántos harían falta para
   * cumplir el límite. El mínimo y lo sugerido son los del día que más pide.
   */
  readonly vistaOperarios = computed(() => {
    const cluster = this.balanceo.operariosPendiente();
    const configs = this.datos.configs();
    if (!cluster || !configs.LXV) {
      return null;
    }
    const velocidad = this.datos.velocidad();
    const limite = this.datos.limites()[cluster.id] ?? 0;
    // Solo los días con carga: uno sin rutas propias ni diarias no lleva operarios.
    const { participa } = this.avance.avanceCluster(cluster.id);
    const conCarga = DIAS_BALANCEO.filter((b) => (b === 'LXV' ? participa.lxv : participa.mjs));
    const dias = conCarga.map((balanceo) => {
      const porChute = new Map<number, number>();
      for (const fila of configs[balanceo]?.carga ?? []) {
        if (fila.clusterId === cluster.id && fila.rutas > 0) {
          porChute.set(fila.chuteId, (porChute.get(fila.chuteId) ?? 0) + Number(fila.bultos));
        }
      }
      let necesarios = 0;
      for (const bultos of porChute.values()) {
        if (bultos > 0 && velocidad > 0 && limite > 0) {
          necesarios += Math.max(1, Math.ceil(bultos / (velocidad * limite)));
        }
      }
      return { balanceo, etiqueta: ETIQUETA_BALANCEO[balanceo], chutes: porChute.size, necesarios };
    });
    const necesarios = Math.max(...dias.map((d) => d.necesarios));
    const minimo = Math.max(1, ...dias.map((d) => d.chutes));
    const cantidad = this.balanceo.operariosCantidad();
    const valida =
      cantidad !== null &&
      Number.isInteger(cantidad) &&
      cantidad >= minimo &&
      cantidad <= LIMITES.equipo;
    // Sin máximo por chute, el tope es la ola entera (con el tope técnico por chute).
    const tope = Math.min(
      LIMITES.operariosPorChute,
      this.datos.porChute() ?? Math.max(1, cantidad ?? 1),
    );
    const sugerido = Math.min(LIMITES.equipo, Math.max(minimo, necesarios));
    return {
      dias,
      minimo,
      necesarios,
      sugerido,
      limite,
      cantidad,
      valida,
      /** La cantidad cumple el límite en los dos días. */
      cumple: valida && limite > 0 && cantidad >= necesarios,
      sinChute: valida ? Math.max(0, cantidad - minimo * tope) : 0,
      tope,
    };
  });

  /** − / + del modal de operarios (desde el mínimo, sin pasar del tope). */
  ajustarOperarios(paso: 1 | -1): void {
    const vista = this.vistaOperarios();
    if (!vista) {
      return;
    }
    const actual = this.balanceo.operariosCantidad() ?? vista.sugerido;
    this.balanceo.operariosCantidad.set(
      Math.min(LIMITES.equipo, Math.max(vista.minimo, Math.trunc(actual) + paso)),
    );
  }

  /** Cantidad escrita en el modal de operarios (vacío o no numérico = sin cantidad). */
  setCantidadOperarios(valor: string): void {
    const numero = Number(valor);
    this.balanceo.operariosCantidad.set(
      valor.trim() === '' || !Number.isFinite(numero) ? null : numero,
    );
  }

  /** Confirma el modal de operarios y lanza el paso 2 con esa cantidad. */
  confirmarOperarios(): void {
    const cluster = this.balanceo.operariosPendiente();
    const vista = this.vistaOperarios();
    if (!cluster || !vista?.valida || vista.cantidad === null) {
      return;
    }
    this.balanceo.operariosPendiente.set(null);
    this.balanceo.ejecutarPaso('OPERARIOS', cluster, { operarios: vista.cantidad });
  }
}
