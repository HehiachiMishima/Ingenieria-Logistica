import { ChangeDetectionStrategy, Component, ElementRef, inject, input, signal } from '@angular/core';
import { Notificaciones } from '../../../core/services/notificaciones';
import { copiarImagen } from '../../../core/utils/imagen.util';
import { Icon } from '../icon/icon';
import { capturar } from './captura';

/**
 * Botón que copia como imagen la tarjeta (`.dash-card`) que lo contiene, lista
 * para pegar. No fotografía la pantalla: arma una copia aparte con ancho fijo y
 * tema claro, así sale igual desde cualquier equipo y con las tablas completas.
 * Lo que lleve `data-no-copiar` (este botón, las ayudas) no sale en la imagen.
 */
@Component({
  selector: 'ui-copiar-imagen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { 'data-no-copiar': '' },
  template: `
    <button
      type="button"
      class="ui-btn ui-btn--secondary ui-btn--sm"
      [disabled]="deshabilitado() || copiando()"
      [title]="'Copiar «' + nombre() + '» como imagen'"
      [attr.aria-label]="'Copiar «' + nombre() + '» como imagen'"
      (click)="copiar()"
    >
      <ui-icon name="copiar" [size]="15" />
      <span class="ci__texto">Copiar</span>
    </button>
  `,
  styleUrl: './copiar-imagen.scss',
})
export class CopiarImagen {
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly avisos = inject(Notificaciones);

  readonly nombre = input.required<string>();
  /** Texto al pie de la imagen: de qué datos es, porque fuera de la app no se ven los filtros. Vacío si la tarjeta ya lo dice. */
  readonly pie = input<string>('');
  /** Ancho de la imagen en px; crece solo si una tabla no entra. */
  readonly ancho = input<number>(760);
  readonly deshabilitado = input<boolean>(false);

  readonly copiando = signal(false);

  async copiar(): Promise<void> {
    const tarjeta = this.anfitrion.closest<HTMLElement>('.dash-card');
    if (!tarjeta) {
      return;
    }
    this.copiando.set(true);
    const copiada = await copiarImagen(() => this.imagen(tarjeta));
    this.copiando.set(false);
    if (copiada) {
      this.avisos.exito('Imagen copiada', `«${this.nombre()}» está lista para pegar.`);
    } else {
      this.avisos.error('No se pudo copiar', 'El navegador no permitió copiar la imagen. Actualízalo o prueba con otro.');
    }
  }

  private async imagen(tarjeta: HTMLElement): Promise<Blob> {
    const marco = this.prepararCopia(tarjeta);
    document.body.append(marco);
    try {
      marco.style.width = `${this.ancho() + anchoQueFalta(marco)}px`;
      await document.fonts.ready;
      return await capturar(marco);
    } finally {
      marco.remove();
    }
  }

  private prepararCopia(tarjeta: HTMLElement): HTMLElement {
    const copia = tarjeta.cloneNode(true) as HTMLElement;
    copia.querySelectorAll('[data-no-copiar]').forEach((e) => e.remove());
    copia.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id'));
    if (this.pie()) {
      const pie = document.createElement('p');
      pie.className = 'copia-imagen__pie';
      pie.textContent = this.pie();
      copia.append(pie);
    }

    const marco = document.createElement('div');
    marco.className = 'copia-imagen tema-claro';
    marco.inert = true;
    marco.style.width = `${this.ancho()}px`;
    marco.append(copia);
    return marco;
  }
}

/** Lo que se sale la tabla más ancha: en una imagen no hay cómo desplazarla. */
function anchoQueFalta(marco: HTMLElement): number {
  const sobra = [...marco.querySelectorAll('*')]
    .filter((e) => ['auto', 'scroll'].includes(getComputedStyle(e).overflowX))
    .map((e) => e.scrollWidth - e.clientWidth);
  return Math.max(0, ...sobra);
}
