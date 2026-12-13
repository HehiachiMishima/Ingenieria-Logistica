import { DestroyRef, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import {
  catchError,
  debounceTime,
  EMPTY,
  expand,
  finalize,
  forkJoin,
  Observable,
  of,
  scan,
  Subject,
  switchMap,
  tap,
} from 'rxjs';
import { mensajeDeError } from '../../../../../../core/errors/error.util';
import { Notificaciones } from '../../../../../../core/services/notificaciones';
import { SimulacionApi } from '../../../data/simulacion.api';
import { Balanceo, ConfiguracionSimulacion, RutaSimulacion } from '../../../data/simulacion.model';
import { equipoNormalizado } from '../configuracion.reglas';
import type { EstadoRutasMatriz } from '../configuracion.tipos';
import { DatosConfiguracion } from './datos';

/**
 * Pide al servidor los registros, la configuración de los tres balanceos y todas las rutas, y aplica
 * las respuestas al estado. Descarta las que llegan tarde.
 */
@Injectable()
export class CargaConfiguracion {
  private readonly api = inject(SimulacionApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly notificaciones = inject(Notificaciones);
  private readonly datos = inject(DatosConfiguracion);

  /** Descarta respuestas viejas si el usuario cambia de registro rápido. */
  private solicitud = 0;

  /**
   * La matriz necesita todas las rutas del registro, no una página suelta.
   * El servidor limita cada respuesta a 1 000 filas, así que se piden en cadena
   * (pocas peticiones aun en registros grandes) y se van acumulando; el scroll
   * de cada cluster reparte esa lista.
   */
  private static readonly TAMANO_PAGINA_RUTAS = 1_000;

  /** true = recarga suave (tras un paso): la planilla actual se mantiene hasta que llega la nueva. */
  readonly recargarRutas$ = new Subject<boolean>();

  private generacionRutas = 0;

  constructor() {
    // Se compara con el filtro vigente (no con el último texto emitido): tras
    // «Limpiar», volver a escribir el mismo código sí vuelve a filtrar.
    this.datos.busqueda$.pipe(debounceTime(300), takeUntilDestroyed()).subscribe((texto) => {
      if (texto.trim() === this.datos.filtroTexto().trim()) {
        return;
      }
      this.datos.filtroTexto.set(texto);
      this.recargarRutas();
    });

    this.recargarRutas$
      .pipe(
        tap((suave) => {
          this.generacionRutas++;
          this.datos.cargandoRutas.set(true);
          this.datos.errorRutas.set(null);
          this.datos.rutasCargadas.set(0);
          if (!suave) {
            this.datos.rutasMatriz.set([]);
            this.datos.totalRutas.set(0);
          }
        }),
        switchMap((suave) => {
          const generacion = this.generacionRutas;
          let ultimo: EstadoRutasMatriz | null = null;
          return this.cargarTodasLasRutas().pipe(
            tap({
              next: (estado) => {
                if (generacion !== this.generacionRutas) {
                  return;
                }
                ultimo = estado;
                this.datos.rutasCargadas.set(estado.rutas.length);
                this.datos.totalRutas.set(estado.total);
                // Carga nueva: se pinta mientras llega. Recarga suave: se cambia al final,
                // así la planilla no desaparece ni pierde su desplazamiento.
                if (!suave) {
                  this.datos.rutasMatriz.set(estado.rutas);
                }
              },
              error: (err: unknown) => {
                if (generacion !== this.generacionRutas) {
                  return;
                }
                this.datos.errorRutas.set(mensajeDeError(err));
                this.datos.cargandoRutas.set(false);
              },
              complete: () => {
                if (generacion === this.generacionRutas) {
                  if (suave && ultimo) {
                    this.datos.rutasMatriz.set(ultimo.rutas);
                  }
                  this.datos.cargandoRutas.set(false);
                }
              },
            }),
            // Un fallo de carga no debe romper el flujo que escucha los filtros.
            // El mensaje ya se guardó en `errorRutas` para mostrarlo en la vista.
            catchError(() => EMPTY),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  cargarOpciones(preferirId?: number): void {
    this.datos.cargandoOpciones.set(true);
    this.datos.errorOpciones.set(null);
    this.api
      .opciones()
      .pipe(
        finalize(() => this.datos.cargandoOpciones.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (lista) => {
          this.datos.registros.set(lista);
          if (lista.length === 0) {
            this.datos.seleccionado.set(null);
            this.datos.configs.set({ LXV: null, MJS: null, DIA: null });
            return;
          }
          const solicitado = Number(this.route.snapshot.queryParamMap.get('registro'));
          const actual = this.datos.seleccionado();
          const elegido =
            lista.find((registro) => registro.id === preferirId)?.id ??
            lista.find((registro) => registro.id === actual)?.id ??
            lista.find((registro) => registro.id === solicitado)?.id ??
            lista[0].id;
          this.seleccionar(elegido);
        },
        error: (err: unknown) => this.datos.errorOpciones.set(mensajeDeError(err)),
      });
  }

  seleccionar(id: number | null): void {
    // Los filtros pertenecen al registro: solo se limpian al cambiar de registro,
    // no al recargar el mismo con «Actualizar».
    if (id !== this.datos.seleccionado()) {
      // La ficha abierta es de una ruta del registro anterior.
      this.datos.detalle.set(null);
      this.datos.accionBalanceoGuardado.set(null);
      this.datos.reiniciarFiltros();
      this.datos.rutasMatriz.set([]);
      this.datos.rutasCargadas.set(0);
      this.datos.totalRutas.set(0);
      this.datos.errorRutas.set(null);
      this.datos.vistas.set({});
    }
    this.datos.seleccionado.set(id);
    this.datos.configs.set({ LXV: null, MJS: null, DIA: null });
    this.datos.error.set(null);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { registro: id },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    if (id === null) {
      this.solicitud++;
      this.datos.cargando.set(false);
      return;
    }
    this.cargarConfiguracion(id, true);
  }

  /**
   * Carga la carga agregada por cluster y chute y, después, todas las rutas
   * que alimentan la matriz. Con `inicial` muestra el estado de carga a
   * pantalla completa; si no (tras balancear), recarga en segundo plano.
   */
  cargarConfiguracion(id: number, inicial = false): void {
    const solicitud = ++this.solicitud;
    if (inicial) {
      this.datos.cargando.set(true);
    } else {
      this.datos.recargando.set(true);
    }
    forkJoin([
      this.api.configuracion(id, 'LXV'),
      this.api.configuracion(id, 'MJS'),
      this.api.configuracion(id, 'DIA'),
    ])
      .pipe(
        finalize(() => {
          if (solicitud === this.solicitud) {
            this.datos.cargando.set(false);
            this.datos.recargando.set(false);
          }
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ([lxv, mjs, dia]) => {
          if (solicitud === this.solicitud) {
            this.aplicarConfiguracion(dia);
            this.aplicarConfiguracion(mjs);
            this.aplicarConfiguracion(lxv);
            this.datos.actualizarEstadoEnLista(id, lxv.archivo.estado);
            // Tras un paso, la planilla se mantiene hasta tener la nueva.
            this.recargarRutas(!inicial);
          }
        },
        error: (err: unknown) => {
          if (solicitud !== this.solicitud) {
            return;
          }
          if (inicial) {
            this.datos.error.set(mensajeDeError(err));
          } else {
            this.notificaciones.error(
              'No se pudo actualizar la vista',
              `Los cambios se guardaron, pero la configuración no se recargó: ${mensajeDeError(err)} Pulsa «Actualizar».`,
            );
          }
        },
      });
  }

  /**
   * Carga la configuración de un balanceo y descarta lo editado de los parámetros y los
   * límites (velocidad, máximo por chute, buff y límite son uno solo para los tres).
   */
  aplicarConfiguracion(config: ConfiguracionSimulacion): void {
    const balanceo: Balanceo =
      config.balanceo === 'MJS' || config.balanceo === 'DIA' ? config.balanceo : 'LXV';
    this.datos.configs.update((actual) => ({ ...actual, [balanceo]: config }));
    const equipo = equipoNormalizado(config);
    this.datos.velocidad.set(equipo.velocidad);
    this.datos.porChute.set(equipo.porChute);
    this.datos.buffElegidos.set(
      config.chutes.filter((chute) => chute.buff).map((chute) => chute.id),
    );
    this.datos.bloqueadosElegidos.set(
      config.chutes.filter((chute) => chute.manual).map((chute) => chute.id),
    );
    this.datos.limites.set(
      Object.fromEntries(
        config.clusters.map((cluster) => [cluster.id, Number(cluster.limiteHoras)]),
      ),
    );
  }

  /**
   * Tras escribir en un balanceo, los otros dos también pueden haber cambiado (una diaria
   * movida, operarios invalidados, el avance): se piden juntos. Comparte el contador de
   * solicitudes con la carga completa, así una respuesta vieja nunca pisa una nueva, y
   * mientras llegan las acciones siguen bloqueadas (`recargando`).
   */
  refrescarDemas(id: number, aplicado: Balanceo, rutas: 'suave' | 'no' = 'no'): void {
    const solicitud = ++this.solicitud;
    const otros = (['LXV', 'MJS', 'DIA'] as const).filter((b) => b !== aplicado);
    this.datos.recargando.set(true);
    forkJoin(otros.map((balanceo) => this.api.configuracion(id, balanceo)))
      .pipe(
        finalize(() => {
          if (solicitud === this.solicitud) {
            this.datos.recargando.set(false);
          }
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (configs) => {
          if (solicitud !== this.solicitud || this.datos.seleccionado() !== id) {
            return;
          }
          configs.forEach((config) => this.aplicarConfiguracion(config));
          // Lo editado vuelve a ser lo del balanceo que respondió primero (todos iguales).
          const propio = this.datos.configs()[aplicado];
          if (propio) {
            this.aplicarConfiguracion(propio);
          }
          if (rutas === 'suave') {
            this.recargarRutas(true);
          }
        },
        error: (err: unknown) => {
          if (solicitud === this.solicitud) {
            this.notificaciones.error(
              'No se pudo actualizar la vista',
              `Los cambios se guardaron, pero la vista no se recargó: ${mensajeDeError(err)} Pulsa «Actualizar».`,
            );
          }
        },
      });
  }

  /**
   * Pide todas las rutas del registro (con los filtros vigentes) encadenando
   * páginas de 1 000, el máximo que acepta el servidor. Es keyset: cada página
   * pide las rutas después del último id recibido (sin OFFSET), y solo la
   * primera trae el total. Cada página se acumula sobre la anterior.
   */
  cargarTodasLasRutas(): Observable<EstadoRutasMatriz> {
    const id = this.datos.seleccionado();
    if (id === null) {
      return of({ rutas: [], total: 0 });
    }
    const filtros = {
      texto: this.datos.filtroTexto().trim(),
      clusterIds: this.datos.filtroCluster(),
      chuteIds: this.datos.filtroChute(),
    };
    const pedir = (despues: number | null) =>
      this.api.rutas(id, {
        despues,
        tamano: CargaConfiguracion.TAMANO_PAGINA_RUTAS,
        ...filtros,
      });

    return pedir(null).pipe(
      expand((pagina) => (pagina.siguiente !== null ? pedir(pagina.siguiente) : EMPTY)),
      scan(
        (estado, pagina) => ({
          rutas: estado.rutas.concat(pagina.contenido),
          total: pagina.total ?? estado.total,
        }),
        { rutas: [] as RutaSimulacion[], total: 0 },
      ),
    );
  }

  /** Vuelve a pedir la matriz completa; cada llamada cancela la carga anterior. */
  recargarRutas(suave = false): void {
    this.recargarRutas$.next(suave);
  }

  /** Reintento manual desde el aviso de error. */
  reintentarRutas(): void {
    this.recargarRutas();
  }

  /** Tras un cambio en DATA o en los clusters: configuración y matriz al día. */
  recargarTodo(id: number): void {
    if (this.datos.seleccionado() === id) {
      this.cargarConfiguracion(id);
    }
  }

  /**
   * Corrige rutas en la matriz tras guardarlas. Si con los filtros vigentes
   * ya no debería verse (otro cluster o chute filtrado), sale de la lista.
   */
  actualizarRutas(rutaIds: ReadonlySet<number>, cambios: Partial<RutaSimulacion>): void {
    const clusters = this.datos.filtroCluster();
    const chutes = this.datos.filtroChute();
    this.datos.rutasMatriz.update((rutas) =>
      rutas.flatMap((ruta) => {
        if (!rutaIds.has(ruta.id)) {
          return [ruta];
        }
        const nueva = { ...ruta, ...cambios };
        const visible =
          (!clusters.length || clusters.includes(nueva.clusterId)) &&
          (!chutes.length || chutes.includes(nueva.chuteId));
        return visible ? [nueva] : [];
      }),
    );
  }
}
