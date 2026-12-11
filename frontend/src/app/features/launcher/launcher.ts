import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';
import { PANELES, PanelDef, panelAccesible } from '../../core/config/paneles';
import { Auth } from '../../core/services/auth';
import { Notificaciones } from '../../core/services/notificaciones';
import { TemaService } from '../../core/services/tema';
import { saludoSegunHora } from '../../core/utils/fecha.util';
import { iniciales } from '../../core/utils/texto.util';
import { Icon } from '../../shared/ui/icon/icon';
import { EnlacesApi } from './data/enlaces.api';
import { IconoPanel } from './icono-panel/icono-panel';

@Component({
  selector: 'app-launcher',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, IconoPanel],
  templateUrl: './launcher.html',
  styleUrl: './launcher.scss',
})
export class Launcher {
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);
  private readonly notificaciones = inject(Notificaciones);
  private readonly enlacesApi = inject(EnlacesApi);
  readonly tema = inject(TemaService);

  readonly paneles = PANELES;
  readonly usuario = this.auth.usuario;
  readonly permisos = this.auth.permisos;

  /** Ids de los paneles con página externa a los que el usuario tiene acceso. */
  private readonly idsExternos = computed(
    () => {
      const permisos = this.permisos();
      return this.paneles
        .filter((panel) => panel.enlaceExterno && panelAccesible(panel, permisos))
        .map((panel) => panel.id);
    },
    { equal: (a, b) => a.join() === b.join() },
  );

  /**
   * URL externa de cada panel (id → url), pedida una vez al entrar. Se carga
   * antes del clic para que `window.open` corra dentro del gesto del usuario:
   * si se pidiera al hacer clic, Safari bloquearía la pestaña nueva.
   */
  private readonly enlaces = rxResource({
    params: () => (this.idsExternos().length > 0 ? this.idsExternos() : undefined),
    stream: ({ params: ids }) =>
      forkJoin(
        Object.fromEntries(
          ids.map((id) => [id, this.enlacesApi.urlDe(id).pipe(catchError(() => of(null)))]),
        ),
      ),
    defaultValue: {} as Record<string, string | null>,
  });

  /**
   * Tarjeta de cada panel con su acceso ya resuelto: la plantilla no vuelve a
   * evaluar los permisos en cada detección de cambios. El ícono lo dibuja
   * `app-icono-panel` según el id y el nombre accesible avisa si no hay acceso
   * o si el panel se abre en una pestaña nueva.
   */
  readonly tarjetas = computed(() => {
    const permisos = this.permisos();
    const enlaces = this.enlaces.value();
    return this.paneles.map((panel) => {
      const accesible = panelAccesible(panel, permisos);
      const externo = accesible && !!enlaces[panel.id];
      return {
        panel,
        accesible,
        etiqueta: !accesible
          ? `${panel.nombre}: sin acceso`
          : externo
            ? `${panel.nombre} (se abre en una pestaña nueva)`
            : panel.nombre,
      };
    });
  });

  readonly accesibles = computed(() => this.tarjetas().filter((t) => t.accesible).length);

  readonly saludo = saludoSegunHora();

  readonly fecha = new Date().toLocaleDateString('es-PE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  readonly iniciales = computed(() => iniciales(this.usuario()));

  abrir(panel: PanelDef, accesible: boolean): void {
    if (accesible) {
      const url = this.enlaces.value()[panel.id];
      if (url) {
        // noopener/noreferrer: la página externa no puede controlar esta pestaña.
        window.open(url, '_blank', 'noopener,noreferrer');
        return;
      }
      void this.router.navigateByUrl(panel.ruta);
      return;
    }
    this.notificaciones.error(
      'Acceso denegado',
      `No tienes permiso para acceder a ${panel.nombre}.`,
    );
  }

  alternarTema(evento: Event): void {
    this.tema.alternar(evento);
  }

  cerrarSesion(): void {
    this.auth.cerrarSesion();
  }
}
