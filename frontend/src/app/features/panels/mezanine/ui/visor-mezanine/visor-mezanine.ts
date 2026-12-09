import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  input,
  signal,
} from '@angular/core';
import { GeometriaTorre } from '../../data/torre';
import { VisorTorre } from '../../escena/visor';

/**
 * Lienzo 3D de la torre. Se dibuja una vez con la geometría recibida al montarse (el panel muestra
 * un estado fijo) y libera la GPU al desmontarse. Sin WebGL muestra un aviso en su lugar.
 */
@Component({
  selector: 'app-visor-mezanine',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (sinWebgl()) {
      <p class="visor__aviso" role="status">
        Este navegador no puede mostrar el modelo 3D. Prueba con una versión reciente de Chrome, Edge,
        Firefox o Safari.
      </p>
    }
  `,
  styleUrl: './visor-mezanine.scss',
})
export class VisorMezanine {
  readonly geometria = input.required<GeometriaTorre>();
  /** Texto alternativo del modelo para lectores de pantalla. */
  readonly descripcion = input.required<string>();

  protected readonly sinWebgl = signal(false);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let visor: VisorTorre | null = null;
    afterNextRender(() => {
      try {
        visor = new VisorTorre(host, this.geometria(), this.descripcion());
      } catch {
        this.sinWebgl.set(true);
      }
    });
    inject(DestroyRef).onDestroy(() => visor?.liberar());
  }
}
