import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, map, Observable, of, switchMap, tap } from 'rxjs';
import { Notificaciones } from '../../../../../../core/services/notificaciones';
import { SimulacionApi } from '../../../data/simulacion.api';
import {
  ConfiguracionSimulacionRequest,
  DATA_ID,
  PredeterminadosSimulacion,
} from '../../../data/simulacion.model';
import { compararChute, compararNombre, formatearNumero } from '../../../simulacion-formato';
import { normalizarLimite, normalizarPorChute, normalizarVelocidad } from '../configuracion.logica';
import { equipoNormalizado, etiquetaChute } from '../configuracion.reglas';
import { AvanceClusters } from './avance';
import { CargaConfiguracion } from './carga';
import { DatosConfiguracion } from './datos';

/**
 * Velocidad, buff, chutes bloqueados y límites en edición: qué cambió, cómo se guarda y los valores
 * predeterminados para todos los registros.
 */
@Injectable()
export class ParametrosSimulacion {
  private readonly api = inject(SimulacionApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notificaciones = inject(Notificaciones);
  private readonly datos = inject(DatosConfiguracion);
  private readonly avance = inject(AvanceClusters);
  private readonly carga = inject(CargaConfiguracion);

  /** Hay cambios de velocidad, máximo por chute o de algún límite sin guardar. */
  readonly dirty = computed(() => {
    const cfg = this.datos.config();
    if (!cfg) {
      return false;
    }
    const limites = this.datos.limites();
    // Se compara con la configuración normalizada igual que al aplicarla: un 0 o
    // un nulo del servidor no dejan «Cambios sin guardar» fijo.
    const guardado = equipoNormalizado(cfg);
    const buff = new Set(this.avance.buffGuardado());
    const elegidos = this.datos.buffElegidos();
    return (
      guardado.velocidad !== this.datos.velocidad() ||
      guardado.porChute !== this.datos.porChute() ||
      cfg.clusters.some((cluster) => Number(cluster.limiteHoras) !== (limites[cluster.id] ?? 0)) ||
      elegidos.length !== buff.size ||
      elegidos.some((id) => !buff.has(id)) ||
      this.bloqueadosCambiados().size > 0
    );
  });

  /** Velocidad y buff con que nace todo registro; null mientras llegan. */
  readonly predeterminados = signal<PredeterminadosSimulacion | null>(null);

  /** Bloqueados: ningún registro cambia su velocidad ni su buff hasta desbloquearlos. */
  readonly fijados = computed(() => this.predeterminados()?.bloqueado ?? false);

  cargarPredeterminados(): void {
    this.api
      .predeterminados()
      .pipe(takeUntilDestroyed(this.destroyRef))
      // Sin ellos el botón queda deshabilitado; el resto de la página funciona igual.
      .subscribe({ next: (p) => this.predeterminados.set(p), error: () => undefined });
  }

  /**
   * Bloquea la velocidad y el buff que se ven para todos los registros (los sin balancear los
   * reciben ya; los nuevos nacen con ellos) o los desbloquea para cambiarlos.
   */
  alternarFijado(): void {
    if (this.datos.ocupado()) {
      return;
    }
    if (this.fijados()) {
      this.datos.fijando.set(true);
      this.api
        .desbloquearPredeterminados()
        .pipe(
          finalize(() => this.datos.fijando.set(false)),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe({
          next: (p) => {
            this.predeterminados.set(p);
            this.notificaciones.exito(
              'Velocidad y buff desbloqueados',
              'Cámbialos y vuelve a bloquearlos para todos los registros.',
            );
          },
          error: () => undefined,
        });
      return;
    }
    const id = this.datos.seleccionado();
    const velocidad = this.datos.velocidad();
    const buff = [...this.datos.buffElegidos()];
    const bloqueados = [...this.datos.bloqueadosElegidos()];
    const bloquear = () => this.api.bloquearPredeterminados(velocidad, buff, bloqueados);
    this.datos.fijando.set(true);
    // Lo editado del registro (p. ej. un límite) se guarda antes: la recarga no lo pisa.
    (id === null ? bloquear() : this.conCambiosGuardados(id, bloquear))
      .pipe(
        finalize(() => this.datos.fijando.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (p) => {
          this.predeterminados.set(p);
          this.notificaciones.exito(
            'Velocidad y buff bloqueados',
            `${formatearNumero(velocidad, Number.isInteger(velocidad) ? 0 : 2)} bultos/h, ${buff.length} chute(s) con buff y ${bloqueados.length} chute(s) bloqueado(s) para todos los registros. Velocidad y buff: los ya balanceados conservan los suyos.`,
          );
          // Si este registro estaba sin balancear, el servidor ya le aplicó los valores.
          if (id !== null && this.datos.seleccionado() === id) {
            this.api
              .configuracion(id, 'LXV')
              .pipe(takeUntilDestroyed(this.destroyRef))
              .subscribe({
                next: (config) => {
                  if (this.datos.seleccionado() === id) {
                    this.carga.aplicarConfiguracion(config);
                    this.carga.refrescarDemas(id, 'LXV');
                  }
                },
                error: () => undefined,
              });
          }
        },
        // El interceptor ya muestra el motivo del servidor.
        error: () => undefined,
      });
  }

  /** El buff ya no cambia: algún cluster ya se balanceó en algún balanceo. */
  readonly buffBloqueado = computed(() => this.datos.configs().LXV?.buffBloqueado ?? false);

  setBuff(ids: (number | string)[]): void {
    this.datos.buffElegidos.set(ids.map(Number));
  }

  /** Opciones del buff: los chutes que usa lo automático según lo elegido ahora (sin los bloqueados elegidos). */
  readonly opcionesBuff = computed(() => {
    const bloqueados = new Set(this.datos.bloqueadosElegidos());
    return [...(this.datos.config()?.chutes ?? [])]
      .filter((chute) => !chute.bloqueado && !bloqueados.has(chute.id))
      .sort((a, b) => compararChute(a.nombre, b.nombre))
      .map((chute) => ({ id: chute.id, etiqueta: chute.nombre }));
  });

  /** Buff en la línea de resumen: los números de los chutes elegidos, o cuántos si son muchos. */
  readonly resumenBuff = computed(() => {
    const elegidos = new Set(this.datos.buffElegidos());
    const nombres = (this.datos.config()?.chutes ?? [])
      .filter((chute) => elegidos.has(chute.id))
      .sort((a, b) => compararChute(a.nombre, b.nombre))
      .map((chute) => chute.nombre.replace(/^\s*chute\s*/i, ''));
    if (nombres.length === 0) {
      return 'ninguno';
    }
    return nombres.length > 4 ? `${nombres.length} chutes` : nombres.join(', ');
  });

  /** Chutes bloqueados guardados. */
  private readonly bloqueadosGuardado = computed(() =>
    (this.datos.configs().LXV?.chutes ?? [])
      .filter((chute) => chute.manual)
      .map((chute) => chute.id),
  );

  /** Chutes cuyo bloqueo cambia al guardar, con su valor nuevo. */
  private readonly bloqueadosCambiados = computed(() => {
    const elegidos = new Set(this.datos.bloqueadosElegidos());
    const guardados = new Set(this.bloqueadosGuardado());
    const cambian = new Map<number, boolean>();
    elegidos.forEach((id) => !guardados.has(id) && cambian.set(id, true));
    guardados.forEach((id) => !elegidos.has(id) && cambian.set(id, false));
    return cambian;
  });

  setBloqueados(ids: (number | string)[]): void {
    this.datos.bloqueadosElegidos.set(ids.map(Number));
  }

  /** Rutas de los clusters en cada chute (las de DATA no se balancean) y en qué clusters están. */
  private readonly rutasPorChute = computed(() => {
    const porChute = new Map<number, { rutas: number; clusters: Set<string> }>();
    for (const ruta of this.datos.rutasMatriz()) {
      if (ruta.clusterId === DATA_ID) {
        continue;
      }
      const item = porChute.get(ruta.chuteId) ?? { rutas: 0, clusters: new Set<string>() };
      item.rutas++;
      item.clusters.add(ruta.cluster);
      porChute.set(ruta.chuteId, item);
    }
    return porChute;
  });

  /** Opciones de «Chutes bloqueados»: los que se ven menos los que tienen buff elegido, con sus rutas. */
  readonly opcionesBloqueados = computed(() => {
    const buff = new Set(this.datos.buffElegidos());
    const rutas = this.rutasPorChute();
    return [...(this.datos.config()?.chutes ?? [])]
      .filter((chute) => !chute.bloqueado && !buff.has(chute.id))
      .sort((a, b) => compararChute(a.nombre, b.nombre))
      .map((chute) => {
        const n = rutas.get(chute.id)?.rutas ?? 0;
        return {
          id: chute.id,
          etiqueta: n > 0 ? `${chute.nombre} · ${n} ${n === 1 ? 'ruta' : 'rutas'}` : chute.nombre,
        };
      });
  });

  /** Placas bajo el campo: los chutes bloqueados elegidos, en orden; «nuevo» = aún sin guardar. */
  readonly placasBloqueados = computed(() => {
    const guardados = new Set(this.bloqueadosGuardado());
    const porId = new Map((this.datos.config()?.chutes ?? []).map((chute) => [chute.id, chute]));
    return this.datos
      .bloqueadosElegidos()
      .map((id) => porId.get(id))
      .filter((chute) => chute !== undefined)
      .sort((a, b) => compararChute(a.nombre, b.nombre))
      .map((chute) => ({
        id: chute.id,
        numero: chute.nombre.replace(/^\s*chute\s*/i, ''),
        etiqueta: etiquetaChute(chute.nombre),
        nuevo: !guardados.has(chute.id),
      }));
  });

  /**
   * Antes de guardar: los chutes que se bloquean y ya tienen rutas (quedan fijas ahí) y los rangos
   * guardados que empiezan o terminan en uno (el próximo balanceo de ese cluster elige otro).
   */
  readonly bloqueoPendiente = signal<{
    conRutas: { etiqueta: string; rutas: number; clusters: string }[];
    rangos: string[];
  } | null>(null);

  private avisoBloqueo(): {
    conRutas: { etiqueta: string; rutas: number; clusters: string }[];
    rangos: string[];
  } | null {
    const nuevos = [...this.bloqueadosCambiados()]
      .filter(([, bloquea]) => bloquea)
      .map(([id]) => id);
    if (nuevos.length === 0) {
      return null;
    }
    const cfg = this.datos.configs().DIA ?? this.datos.config();
    const porId = new Map((this.datos.config()?.chutes ?? []).map((chute) => [chute.id, chute]));
    const nombre = (id: number | null) =>
      id === null ? '—' : etiquetaChute(porId.get(id)?.nombre ?? String(id));
    const rutas = this.rutasPorChute();
    const conRutas = nuevos
      .filter((id) => (rutas.get(id)?.rutas ?? 0) > 0)
      .sort((a, b) => compararChute(porId.get(a)?.nombre ?? '', porId.get(b)?.nombre ?? ''))
      .map((id) => ({
        etiqueta: nombre(id),
        rutas: rutas.get(id)!.rutas,
        clusters: [...rutas.get(id)!.clusters].sort(compararNombre).join(', '),
      }));
    const nuevosSet = new Set(nuevos);
    const rangos = (cfg?.clusters ?? [])
      .filter(
        (cluster) =>
          (cluster.chuteDesdeId !== null && nuevosSet.has(cluster.chuteDesdeId)) ||
          (cluster.chuteHastaId !== null && nuevosSet.has(cluster.chuteHastaId)),
      )
      .sort((a, b) => compararNombre(a.nombre, b.nombre))
      .map(
        (cluster) =>
          `${cluster.nombre} (${nombre(cluster.chuteDesdeId)} → ${nombre(cluster.chuteHastaId)})`,
      );
    return conRutas.length > 0 || rangos.length > 0 ? { conRutas, rangos } : null;
  }

  /** Confirma el aviso de los chutes bloqueados y guarda. */
  confirmarBloqueo(): void {
    this.bloqueoPendiente.set(null);
    this.guardarAhora();
  }

  actualizar(): void {
    if (!this.datos.ocupado() && !this.avisarCambiosSinGuardar('actualizar')) {
      this.carga.cargarOpciones();
    }
  }

  seleccionarDesdeSelector(id: number | null): void {
    if (this.datos.ocupado()) {
      this.notificaciones.advertencia('Operación en curso', 'Espera a que termine la operación.');
      return;
    }
    if (this.avisarCambiosSinGuardar('cambiar de registro')) {
      return;
    }
    this.carga.seleccionar(id);
  }

  /** Con un parámetro o un límite sin guardar, avisa en lugar de descartarlos. */
  avisarCambiosSinGuardar(accion: string): boolean {
    if (this.dirty()) {
      this.notificaciones.advertencia(
        'Cambios sin guardar',
        `Guarda los parámetros y los límites antes de ${accion}.`,
      );
    }
    return this.dirty();
  }

  setVelocidad(evento: Event): void {
    const input = evento.target as HTMLInputElement;
    const valor = normalizarVelocidad(input.value) ?? this.datos.velocidad();
    input.value = String(valor);
    this.datos.velocidad.set(valor);
  }

  setPorChute(evento: Event): void {
    const input = evento.target as HTMLInputElement;
    const tope = normalizarPorChute(input.value);
    input.value = tope === null ? '' : String(tope);
    this.datos.porChute.set(tope);
  }

  setLimite(clusterId: number, limite: number): void {
    this.datos.limites.set({ ...this.datos.limites(), [clusterId]: limite });
  }

  /** Límite escrito en el panel del cluster: se normaliza (0 a LIMITES.horas) antes de guardarlo. */
  cambiarLimite(clusterId: number, evento: Event): void {
    const input = evento.target as HTMLInputElement;
    const limite = normalizarLimite(input.value);
    input.value = limite > 0 ? String(limite) : '';
    this.setLimite(clusterId, limite);
  }

  /**
   * Lo editado en una sola petición: velocidad, máximo por chute, buff y el límite de cada
   * cluster (el servidor lo aplica a los tres balanceos).
   */
  private peticion(): ConfiguracionSimulacionRequest | null {
    const config = this.datos.configs().LXV;
    if (!config) {
      return null;
    }
    const buff = new Set(this.datos.buffElegidos());
    const buffGuardado = new Set(this.avance.buffGuardado());
    const cambiaBuff =
      buff.size !== buffGuardado.size || [...buff].some((id) => !buffGuardado.has(id));
    const bloqueos = this.bloqueadosCambiados();
    const guardado = equipoNormalizado(config);
    return {
      velocidadBase: this.datos.velocidad(),
      operariosPorChute: this.datos.porChute(),
      // Un solo límite por cluster: el servidor lo aplica a los tres balanceos.
      clusters: config.clusters.map((cluster) => ({
        clusterId: cluster.id,
        limiteHoras: this.datos.limites()[cluster.id] ?? 0,
      })),
      // Solo los chutes que cambian: su buff y/o su bloqueo (lo que no viene no cambia).
      ...(cambiaBuff || bloqueos.size > 0
        ? {
            chutes: config.chutes
              .filter(
                (chute) =>
                  buff.has(chute.id) !== buffGuardado.has(chute.id) || bloqueos.has(chute.id),
              )
              .map((chute) => ({
                chuteId: chute.id,
                operarios: chute.operarios,
                ...(buff.has(chute.id) !== buffGuardado.has(chute.id)
                  ? { buff: buff.has(chute.id) }
                  : {}),
                ...(bloqueos.has(chute.id) ? { manual: bloqueos.get(chute.id) } : {}),
              })),
          }
        : {}),
      // Lo cargado al editar: el servidor aplica solo lo cambiado y avisa si otra persona cambió lo mismo.
      anterior: {
        velocidadBase: guardado.velocidad,
        operariosPorChute: guardado.porChute,
        clusters: config.clusters.map((cluster) => ({
          clusterId: cluster.id,
          limiteHoras: Number(cluster.limiteHoras),
        })),
      },
    };
  }

  /**
   * Guarda lo editado. Con `refrescar`, pide además los otros balanceos (la velocidad o un
   * límite también invalidan operarios allí); antes de un paso no hace falta: el paso los
   * vuelve a pedir al terminar.
   */
  private guardarTodo(id: number, refrescar = true): Observable<void> {
    const peticion = this.peticion();
    if (!peticion) {
      return of(undefined);
    }
    return this.api.guardarConfiguracion(id, peticion, 'LXV').pipe(
      tap((config) => {
        if (this.datos.seleccionado() === id) {
          this.carga.aplicarConfiguracion(config);
          if (refrescar) {
            this.carga.refrescarDemas(id, 'LXV');
          }
        }
      }),
      map(() => undefined),
    );
  }

  /**
   * Guarda la velocidad, el máximo por chute, el buff, los chutes bloqueados y los límites en
   * edición. Si se bloquea un chute que ya tiene rutas (o donde empieza o termina un rango), antes
   * lo confirma.
   */
  guardar(): void {
    const id = this.datos.seleccionado();
    if (!id || this.datos.ocupado()) {
      return;
    }
    const aviso = this.avisoBloqueo();
    if (aviso) {
      this.bloqueoPendiente.set(aviso);
      return;
    }
    this.guardarAhora();
  }

  private guardarAhora(): void {
    const id = this.datos.seleccionado();
    if (!id || this.datos.ocupado()) {
      return;
    }
    this.datos.guardando.set(true);
    this.guardarTodo(id)
      .pipe(
        finalize(() => this.datos.guardando.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () =>
          this.notificaciones.exito(
            'Cambios guardados',
            'Los parámetros y los límites quedaron al día.',
          ),
      });
  }

  /**
   * Guarda lo editado antes de un paso y aplica la respuesta: si el paso
   * falla, lo guardado ya no figura como pendiente.
   */
  conCambiosGuardados<T>(id: number, paso: () => Observable<T>): Observable<T> {
    if (!this.dirty()) {
      return paso();
    }
    return this.guardarTodo(id, false).pipe(switchMap(() => paso()));
  }

  /**
   * Como {@link conCambiosGuardados}, y además dice si el cambio llegó a enviarse: si lo que falló
   * fue el guardado previo, no se recarga (se perdería lo editado, que sigue sin guardar).
   */
  trasGuardar<T>(
    id: number,
    paso: () => Observable<T>,
  ): { cambio: Observable<T>; enviado: () => boolean } {
    let enviado = false;
    const cambio = this.conCambiosGuardados(id, () => {
      enviado = true;
      return paso();
    });
    return { cambio, enviado: () => enviado };
  }

  /** Lo editado sin guardar (velocidad, máximo por chute o su límite) cambia sus operarios. */
  cambiosInvalidanOperarios(clusterId: number): boolean {
    const cfg = this.datos.configs().LXV;
    if (!cfg) {
      return false;
    }
    const guardado = equipoNormalizado(cfg);
    const cluster = cfg.clusters.find((item) => item.id === clusterId);
    const limite = Number(cluster?.limiteHoras ?? 0);
    return (
      guardado.velocidad !== this.datos.velocidad() ||
      guardado.porChute !== this.datos.porChute() ||
      limite !== (this.datos.limites()[clusterId] ?? 0)
    );
  }
}
