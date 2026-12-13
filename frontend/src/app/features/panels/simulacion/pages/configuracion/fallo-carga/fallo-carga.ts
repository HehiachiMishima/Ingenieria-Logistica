import { ChangeDetectionStrategy, Component, effect, inject, input } from '@angular/core';
import { Notificaciones } from '../../../../../../core/services/notificaciones';

/**
 * Reemplaza a una parte diferida de la pantalla que no se pudo descargar (sin conexión, o se publicó
 * una versión nueva con esta abierta). No dibuja nada: cada vez que se pide esa parte, avisa qué hacer
 * en lugar de que el botón parezca no responder.
 */
@Component({
  selector: 'app-cfg-fallo-carga',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
  styles: ':host { display: contents; }',
})
export class FalloCarga {
  private readonly notificaciones = inject(Notificaciones);

  /** Se está pidiendo abrir la parte que falta. */
  readonly pedido = input.required<boolean>();

  constructor() {
    effect(() => {
      if (this.pedido()) {
        this.notificaciones.error(
          'No se pudo abrir',
          'Revisa la conexión y recarga la página: puede haber una versión nueva.',
        );
      }
    });
  }
}
