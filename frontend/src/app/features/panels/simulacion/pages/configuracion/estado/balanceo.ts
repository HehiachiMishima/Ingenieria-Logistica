import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, map, Observable } from 'rxjs';
import { Notificaciones } from '../../../../../../core/services/notificaciones';
import { SimulacionApi } from '../../../data/simulacion.api';
import {
  Balanceo,
  BalanceoCuerpo,
  ConfiguracionSimulacion,
  DIAS_BALANCEO,
  ETIQUETA_BALANCEO,
  VistaBalanceo,
} from '../../../data/simulacion.model';
import { compararNombre } from '../../../simulacion-formato';
import { clusterVacio, Paso } from '../configuracion.logica';
import { AvanceClusters } from './avance';
import { CargaConfiguracion } from './carga';
import { DatosConfiguracion } from './datos';
import { ParametrosSimulacion } from './parametros';

/**
 * Ejecuta los pasos de un cluster, los restablece o reabre, y guarda o carga el balanceo de rutas.
 */
@Injectable()
export class BalanceoClusters {
  private readonly notificaciones = inject(Notificaciones);
  private readonly api = inject(SimulacionApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly datos = inject(DatosConfiguracion);
  private readonly avance = inject(AvanceClusters);
  private readonly parametros = inject(ParametrosSimulacion);
  private readonly carga = inject(CargaConfiguracion);

  /**
   * Balancear rutas. Diarias abre el modal del rango (propone el último o, si no hay, del
   * primer al último chute que el cluster usa hoy). Un día no elige nada: usa el rango y
   * los tramos de las diarias, así que se lanza directo.
   */
  balancear(cluster: { id: number; nombre: string }, balanceo: Balanceo): void {
    if (this.datos.ocupado()) {
      return;
    }
    if (balanceo !== 'DIA') {
      this.ejecutarPaso('RUTAS', cluster, {}, balanceo);
      return;
    }
    const cfg = this.datos.configs().DIA ?? this.datos.configs().LXV;
    if (!cfg) {
      return;
    }
    const orden = this.avance.opcionesChute();
    const existe = (id: number | null) => id !== null && orden.some((chute) => chute.id === id);
    const guardado = cfg.clusters.find((item) => item.id === cluster.id);
    let desde = guardado?.chuteDesdeId ?? null;
    let hasta = guardado?.chuteHastaId ?? null;
    if (!existe(desde) || !existe(hasta)) {
      // Sin rango guardado: los chutes que el cluster usa hoy (todas sus rutas).
      const usados = new Set(
        (this.datos.configs().LXV?.carga ?? [])
          .concat(this.datos.configs().MJS?.carga ?? [])
          .filter((fila) => fila.clusterId === cluster.id && fila.rutas > 0)
          .map((fila) => fila.chuteId),
      );
      const indices = orden.flatMap((chute, indice) => (usados.has(chute.id) ? [indice] : []));
      desde = orden[indices[0] ?? 0]?.id ?? null;
      hasta = orden[indices.at(-1) ?? orden.length - 1]?.id ?? null;
    }
    this.rangoDesde.set(desde);
    this.rangoHasta.set(hasta);
    // Grupos del cluster en orden natural: cada uno recibe su tramo.
    this.gruposRango.set((guardado?.grupos ?? []).map((g) => g.nombre).sort(compararNombre));
    this.vistaGrupos.set(null);
    this.rangoPendiente.set({ id: cluster.id, nombre: cluster.nombre });
  }

  /** Cluster cuyas diarias esperan el rango de chutes (modal «Diarias · …»). */
  readonly rangoPendiente = signal<{ id: number; nombre: string } | null>(null);

  readonly rangoDesde = signal<number | null>(null);

  readonly rangoHasta = signal<number | null>(null);

  /** Grupos del cluster del modal en orden natural: con dos o más, cada uno recibe su tramo. */
  readonly gruposRango = signal<string[]>([]);

  /** Vista previa del servidor: el tramo de cada grupo con el rango elegido. */
  readonly vistaGrupos = signal<VistaBalanceo | null>(null);

  /**
   * Paso 2: pide la cantidad de operarios de la ola y los reparte para que
   * cierre lo antes posible, partiendo de donde quedó la ola anterior. Necesita
   * el límite de horas del cluster para decir si cumple.
   */
  asignarOperarios(cluster: { id: number; nombre: string }): void {
    if ((this.datos.limites()[cluster.id] ?? 0) <= 0) {
      this.notificaciones.advertencia(
        'Define el límite',
        `Ingresa el límite de horas de ${cluster.nombre} para asignar sus operarios.`,
      );
      return;
    }
    // Propone la cantidad que usó la ola la última vez (cualquiera de los dos días); si
    // nunca la eligió, el campo queda vacío y el modal sugiere una.
    const guardada = DIAS_BALANCEO.map(
      (b) => this.datos.configs()[b]?.clusters.find((item) => item.id === cluster.id)?.operariosOla,
    ).find((valor) => valor !== null && valor !== undefined);
    this.operariosCantidad.set(guardada ?? null);
    this.operariosPendiente.set(cluster);
  }

  /** Cluster cuyo paso de operarios espera la cantidad (modal «Operarios · …»). */
  readonly operariosPendiente = signal<{ id: number; nombre: string } | null>(null);

  readonly operariosCantidad = signal<number | null>(null);

  /**
   * Paso 3: cierra el cluster y el equipo pasa al siguiente con esta dotación.
   * Si hay un límite o un equipo sin guardar que cambia sus operarios, no se
   * cierra: guardarlos los invalidaría y el cierre fallaría a mitad de camino.
   */
  cerrar(cluster: { id: number; nombre: string }): void {
    if (this.parametros.cambiosInvalidanOperarios(cluster.id)) {
      this.notificaciones.advertencia(
        'Recalcula los operarios',
        `Cambiaste el límite de ${cluster.nombre}, la velocidad o el máximo por chute sin guardar: pulsa «Recalcular operarios» (guarda los cambios) y luego ciérralo.`,
      );
      return;
    }
    this.ejecutarPaso('CERRAR', cluster);
  }

  /**
   * Paso de un cluster. Las rutas son de un balanceo (Diarias, L-X-V o M-J-S); operarios y
   * cerrar valen para todos (el servidor los hace a la vez).
   */
  ejecutarPaso(
    paso: Paso,
    cluster: { id: number; nombre: string },
    cuerpo: BalanceoCuerpo | null = null,
    balanceo: Balanceo = 'LXV',
  ): void {
    const id = this.datos.seleccionado();
    if (!id || this.datos.ocupado()) {
      return;
    }
    this.datos.trabajando.set(paso);
    // Cada paso devuelve la configuración ya actualizada: no hace falta pedirla.
    const operacion: Observable<{ mensaje: string; config: ConfiguracionSimulacion }> =
      this.parametros.conCambiosGuardados(id, () =>
        paso === 'CERRAR'
          ? this.api
              .cerrar(id, cluster.id, balanceo)
              .pipe(map((config) => ({ mensaje: this.mensajeCierre(cluster.nombre), config })))
          : this.api.balancear(id, cluster.id, paso, cuerpo, balanceo).pipe(
              map((resultado) => ({
                mensaje: resultado.mensaje,
                config: resultado.configuracion,
              })),
            ),
      );
    operacion
      .pipe(
        finalize(() => this.datos.trabajando.set(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ mensaje, config }) => {
          this.notificaciones.exito(
            paso === 'RUTAS'
              ? `${cluster.nombre}: ${balanceo === 'DIA' ? 'diarias' : ETIQUETA_BALANCEO[balanceo]} balanceadas`
              : paso === 'OPERARIOS'
                ? `${cluster.nombre}: operarios asignados`
                : `${cluster.nombre} cerrado`,
            mensaje,
          );
          this.datos.actualizarEstadoEnLista(id, config.archivo.estado);
          if (this.datos.seleccionado() === id) {
            this.carga.aplicarConfiguracion(config);
            // Las rutas se recargan cuando llegan los demás balanceos (todo al día a la vez).
            this.carga.refrescarDemas(id, balanceo, 'suave');
          }
        },
      });
  }

  private mensajeCierre(nombre: string): string {
    const indice = (this.datos.config()?.clusters ?? []).findIndex(
      (cluster) => cluster.nombre === nombre,
    );
    // El siguiente con rutas: los vacíos se saltan.
    const siguiente = (this.datos.config()?.clusters ?? [])
      .slice(indice + 1)
      .find((c) => !clusterVacio(c))?.nombre;
    return siguiente
      ? `El equipo pasa a ${siguiente} con la dotación con la que terminó ${nombre}.`
      : 'Era el último cluster: la simulación terminó. Revisa el resumen en el dashboard.';
  }

  /** Cluster cuyo restablecimiento se está confirmando. */
  readonly clusterARestablecer = signal<{ id: number; nombre: string } | null>(null);

  confirmarRestablecerCluster(cluster: { id: number; nombre: string }): void {
    if (
      !this.datos.ocupado() &&
      !this.parametros.avisarCambiosSinGuardar('restablecer el cluster')
    ) {
      this.clusterARestablecer.set({ id: cluster.id, nombre: cluster.nombre });
    }
  }

  restablecerCluster(): void {
    const id = this.datos.seleccionado();
    const cluster = this.clusterARestablecer();
    if (!id || !cluster || this.datos.ocupado()) {
      return;
    }
    const balanceo = this.balanceoDeAccion(cluster.id);
    this.datos.restableciendo.set(true);
    this.api
      .restablecerCluster(id, cluster.id, balanceo)
      .pipe(
        finalize(() => this.datos.restableciendo.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (config) => {
          this.clusterARestablecer.set(null);
          if (this.datos.seleccionado() === id) {
            this.carga.aplicarConfiguracion(config);
            this.carga.refrescarDemas(id, balanceo, 'suave');
          }
          this.notificaciones.info(
            `${cluster.nombre} restablecido`,
            'Se deshizo lo hecho mientras estuvo en curso (diarias, L-X-V, M-J-S y los cambios a mano). Su ola quedó sin operarios.',
          );
        },
      });
  }

  /** Cluster cerrado que se va a reabrir y los siguientes que vuelven a la proyección. */
  readonly clusterAReabrir = signal<{ id: number; nombre: string; siguientes: string[] } | null>(
    null,
  );

  /** Reabrir un cluster devuelve a la proyección a los que se trabajaron después. */
  confirmarReabrir(cluster: { id: number; nombre: string }): void {
    if (this.datos.ocupado() || this.parametros.avisarCambiosSinGuardar('reabrir el cluster')) {
      return;
    }
    const clusters = this.datos.configs().LXV?.clusters ?? [];
    const indice = clusters.findIndex((otro) => otro.id === cluster.id);
    // Como el servidor: vuelven a empezar los siguientes trabajados en cualquier balanceo.
    this.clusterAReabrir.set({
      id: cluster.id,
      nombre: cluster.nombre,
      siguientes: clusters
        .slice(indice + 1)
        .filter((otro) => {
          const a = this.avance.avanceCluster(otro.id);
          return [a.dia, a.lxv, a.mjs].some((estado) => estado !== 'PENDIENTE');
        })
        .map((otro) => otro.nombre),
    });
  }

  reabrir(): void {
    const id = this.datos.seleccionado();
    const cluster = this.clusterAReabrir();
    if (!id || !cluster || this.datos.ocupado()) {
      return;
    }
    const balanceo = this.balanceoDeAccion(cluster.id);
    this.datos.restableciendo.set(true);
    this.api
      .reabrir(id, cluster.id, balanceo)
      .pipe(
        finalize(() => this.datos.restableciendo.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (config) => {
          this.clusterAReabrir.set(null);
          if (this.datos.seleccionado() === id) {
            this.carga.aplicarConfiguracion(config);
            this.carga.refrescarDemas(id, balanceo, 'suave');
          }
          this.datos.actualizarEstadoEnLista(id, config.archivo.estado);
          this.notificaciones.info(
            `${cluster.nombre} reabierto`,
            'Conserva sus rutas y operarios; ya puedes cambiarlos.',
          );
        },
      });
  }

  elegirBalanceoGuardado(accion: 'guardar' | 'cargar'): void {
    if (
      !this.datos.ocupado() &&
      !this.parametros.avisarCambiosSinGuardar(accion + ' el balanceo de rutas')
    ) {
      this.datos.accionBalanceoGuardado.set(accion);
    }
  }

  aplicarBalanceoGuardado(): void {
    const id = this.datos.seleccionado();
    const accion = this.datos.accionBalanceoGuardado();
    if (!id || !accion || this.datos.ocupado()) return;
    this.datos.restableciendo.set(true);
    this.api
      .balanceoGuardado(id, accion)
      .pipe(
        finalize(() => this.datos.restableciendo.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.datos.accionBalanceoGuardado.set(null);
          this.notificaciones.exito(
            accion === 'guardar' ? 'Balanceo guardado' : 'Balanceo cargado',
            'Distribución de rutas del archivo.',
          );
          if (this.datos.seleccionado() === id) this.carga.cargarConfiguracion(id);
        },
      });
  }

  readonly restablecerAbierto = signal(false);

  confirmarRestablecer(): void {
    if (!this.datos.ocupado() && !this.parametros.avisarCambiosSinGuardar('restablecer todo')) {
      this.restablecerAbierto.set(true);
    }
  }

  restablecer(): void {
    const id = this.datos.seleccionado();
    if (!id || this.datos.ocupado()) {
      return;
    }
    this.datos.restableciendo.set(true);
    // Una sola operación en el servidor: los tres balanceos vuelven a la proyección juntos.
    this.api
      .restablecer(id)
      .pipe(
        finalize(() => this.datos.restableciendo.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.restablecerAbierto.set(false);
          this.notificaciones.info(
            'Datos restablecidos',
            'Todo volvió a la proyección: la simulación empieza de nuevo por el primer cluster.',
          );
          if (this.datos.seleccionado() === id) {
            this.carga.cargarConfiguracion(id);
          }
        },
        // El interceptor ya avisa el motivo; la vista se recarga por si algo cambió.
        error: () => {
          if (this.datos.seleccionado() === id) {
            this.carga.cargarConfiguracion(id);
          }
        },
      });
  }

  /** Balanceo con que se piden las acciones del cluster (el servidor las hace en los tres). */
  private balanceoDeAccion(clusterId: number): Balanceo {
    const vista = this.datos.vistaDe(clusterId);
    return vista === 'AMBOS' ? 'LXV' : vista;
  }
}
