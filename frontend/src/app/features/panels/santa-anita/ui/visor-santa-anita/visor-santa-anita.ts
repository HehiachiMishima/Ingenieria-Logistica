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
import { Estructura } from '../../data/estructura';
import { VisorSantaAnita } from '../../escena/visor';

/**
 * Lienzo 3D de Santa Anita. Se dibuja una vez con la estructura recibida al montarse (el panel muestra
 * un estado fijo) y libera la GPU al desmontarse. Sin WebGL muestra un aviso en su lugar.
 */
@Component({
  selector: 'app-visor-santa-anita',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (sinWebgl()) {
      <p class="visor__aviso" role="status">
        Este navegador no puede mostrar el modelo 3D. Prueba con una versión reciente de Chrome, Edge,
        Firefox o Safari.
      </p>
    }
  `,
  styleUrl: './visor-santa-anita.scss',
})
export class LienzoSantaAnita {
  readonly estructura = input.required<Estructura>();
  /** Texto alternativo del modelo para lectores de pantalla. */
  readonly descripcion = input.required<string>();

  protected readonly sinWebgl = signal(false);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let visor: VisorSantaAnita | null = null;
    afterNextRender(() => {
      try {
        visor = new VisorSantaAnita(host, this.estructura(), this.descripcion());
      } catch {
        this.sinWebgl.set(true);
      }
    });
    inject(DestroyRef).onDestroy(() => visor?.liberar());
  }
}
