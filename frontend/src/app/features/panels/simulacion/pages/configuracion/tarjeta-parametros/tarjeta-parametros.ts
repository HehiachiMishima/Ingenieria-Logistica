import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { PERMISOS } from '../../../../../../core/config/permisos';
import { HasPermiso } from '../../../../../../shared/directives/has-permiso.directive';
import { Icon } from '../../../../../../shared/ui/icon/icon';
import { SelectMultiple } from '../../../../../../shared/ui/select-multiple/select-multiple';
import { LIMITES } from '../../../simulacion-formato';
import { AvanceClusters } from '../estado/avance';
import { DatosConfiguracion } from '../estado/datos';
import { ParametrosSimulacion } from '../estado/parametros';

/**
 * Tarjeta de parámetros de Titan: velocidad, chutes con buff y bloqueados, el candado que los fija para
 * todos los registros y los botones de actualizar y guardar.
 */
@Component({
  selector: 'app-cfg-parametros',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HasPermiso, Icon, SelectMultiple],
  templateUrl: './tarjeta-parametros.html',
  styleUrls: ['../estilos/comunes.scss', './tarjeta-parametros.scss'],
})
export class TarjetaParametros {
  protected readonly datos = inject(DatosConfiguracion);
  protected readonly avance = inject(AvanceClusters);
  protected readonly parametros = inject(ParametrosSimulacion);

  protected readonly permisos = PERMISOS;
  protected readonly limitesValidos = LIMITES;

  /**
   * Ventanas bajas (laptop, zoom, escala de Windows): los parámetros se ven en una línea de resumen
   * y se abren con «Editar». En pantallas altas siempre se ven los campos (lo decide el CSS).
   */
  readonly parametrosAbiertos = signal(false);

  /** Campos de la tarjeta de parámetros: para alinear sus botones con los inputs. */
  private readonly camposParametros = viewChild<ElementRef<HTMLElement>>('camposParametros');

  /**
   * «Bloquear» y «Actualizar · Guardar cambios» bajan lo que mide una etiqueta para quedar a la
   * altura de los inputs, pero solo si comparten la fila con los campos: si pasan a otra fila no
   * hay etiqueta a la que alinearse y ese espacio sobraría.
   */
  private readonly alineacionParametros = effect((alLimpiar) => {
    const campos = this.camposParametros()?.nativeElement;
    if (!campos || typeof ResizeObserver === 'undefined') {
      return;
    }
    const medir = () => {
      const primero = campos.querySelector<HTMLElement>('.config-panel__campo');
      if (!primero) {
        return;
      }
      const finPrimeraFila = primero.offsetTop + primero.offsetHeight;
      campos
        .querySelectorAll<HTMLElement>('.config-panel__fijar, .config-panel__acciones')
        .forEach((grupo) =>
          grupo.classList.toggle('config-panel__en-fila', grupo.offsetTop < finPrimeraFila),
        );
    };
    // En el cuadro siguiente: cambiar el margen dentro del aviso del observador lo volvería a disparar.
    const observador = new ResizeObserver(() => requestAnimationFrame(medir));
    observador.observe(campos);
    medir();
    alLimpiar(() => observador.disconnect());
  });
}
