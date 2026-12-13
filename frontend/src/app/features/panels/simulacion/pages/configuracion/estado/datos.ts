import { computed, inject, Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { PERMISOS } from '../../../../../../core/config/permisos';
import { SesionStore } from '../../../../../../core/services/sesion';
import {
  ArchivoSimulacion,
  Balanceo,
  CargaSimulacion,
  ConfiguracionSimulacion,
  RutaSimulacion,
} from '../../../data/simulacion.model';
import { VELOCIDAD_INICIAL } from '../../../simulacion-formato';
import { Paso } from '../configuracion.logica';
import { rutasPorFrecuencia, vistaInicial, vistaValida } from '../configuracion.reglas';
import type { DetalleAbierto, VistaCluster } from '../configuracion.tipos';

/**
 * Estado de la pantalla de Configuración: el registro elegido, sus tres balanceos, las rutas de la
 * matriz, los filtros y qué operación está en curso. Las demás piezas leen y escriben aquí; esta no
 * depende de ninguna.
 */
@Injectable()
export class DatosConfiguracion {
  private readonly sesion = inject(SesionStore);

  readonly puedeModificar = computed(() =>
    this.sesion.permisos().includes(PERMISOS.MODIFICAR_CONFIGURACION_SIMULACION),
  );

  readonly registros = signal<ArchivoSimulacion[]>([]);

  readonly seleccionado = signal<number | null>(null);

  readonly cargandoOpciones = signal(false);

  readonly errorOpciones = signal<string | null>(null);

  readonly cargando = signal(false);

  readonly error = signal<string | null>(null);

  /** Configuración de cada balanceo tal como la manda el servidor. */
  readonly configs = signal<Record<Balanceo, ConfiguracionSimulacion | null>>({
    LXV: null,
    MJS: null,
    DIA: null,
  });

  /** Vista de cada cluster (por id); sin elegir, L-X-V. */
  readonly vistas = signal<Readonly<Record<number, VistaCluster>>>({});

  /** Vista de cada cluster: la elegida si su frecuencia tiene rutas; si no, la primera con rutas. */
  readonly vistasEfectivas = computed<Readonly<Record<number, VistaCluster>>>(() => {
    const elegidas = this.vistas();
    const resultado: Record<number, VistaCluster> = {};
    for (const cluster of this.configs().LXV?.clusters ?? []) {
      const rutas = rutasPorFrecuencia(cluster.avance);
      const elegida = elegidas[cluster.id];
      resultado[cluster.id] =
        elegida && vistaValida(elegida, rutas) ? elegida : vistaInicial(rutas);
    }
    return resultado;
  });

  /**
   * Lo que ve la página: lo del registro (velocidad, chutes, buff) es común y
   * sale de L-X-V; cada cluster trae su avance y su carga del balanceo que
   * muestra. «Ambos» suma los dos días sin contar dos veces las diarias.
   */
  readonly config = computed<ConfiguracionSimulacion | null>(() => {
    const configs = this.configs();
    const lxv = configs.LXV;
    if (!lxv) {
      return null;
    }
    const vistas = this.vistasEfectivas();
    const vistaDe = (clusterId: number): VistaCluster => vistas[clusterId] ?? 'LXV';
    // Un balanceo que aún no llegó se muestra con L-X-V hasta que llegue.
    const cfgDe = (vista: VistaCluster) => (vista === 'AMBOS' ? lxv : (configs[vista] ?? lxv));
    return {
      ...lxv,
      clusters: lxv.clusters.map(
        (cluster) =>
          cfgDe(vistaDe(cluster.id)).clusters.find((c) => c.id === cluster.id) ?? cluster,
      ),
      carga: [
        ...(['LXV', 'MJS'] as const).flatMap(
          (balanceo) =>
            (configs[balanceo] ?? (balanceo === 'LXV' ? lxv : null))?.carga.filter(
              (fila) => vistaDe(fila.clusterId) === balanceo,
            ) ?? [],
        ),
        ...this.cargaDiarias(),
        ...this.cargaAmbos(),
      ],
    };
  });

  /**
   * Carga de los clusters en «Diarias»: sus rutas diarias con los operarios de cada chute como
   * en «Ambos» (Diarias no es una ola: la gente es la de los días, así que va el mayor de los dos).
   */
  private readonly cargaDiarias = computed<CargaSimulacion[]>(() => {
    const vistas = this.vistasEfectivas();
    const { LXV: lxv, MJS: mjs, DIA: dia } = this.configs();
    const filas = (dia?.carga ?? []).filter((fila) => vistas[fila.clusterId] === 'DIA');
    if (filas.length === 0) {
      return [];
    }
    const operarios = new Map<string, number>();
    for (const fila of [...(lxv?.carga ?? []), ...(mjs?.carga ?? [])]) {
      if (fila.operarios !== null && vistas[fila.clusterId] === 'DIA') {
        const clave = `${fila.clusterId}:${fila.chuteId}`;
        operarios.set(clave, Math.max(operarios.get(clave) ?? 0, Number(fila.operarios)));
      }
    }
    return filas.map((fila) => {
      const valor = operarios.get(`${fila.clusterId}:${fila.chuteId}`);
      return valor === undefined ? fila : { ...fila, operarios: valor };
    });
  });

  /**
   * Carga de los clusters en «Ambos»: L-X-V + M-J-S − Diarias por (cluster, chute), así cada
   * diaria cuenta una vez. Sale de la carga agregada del servidor (no de las rutas cargadas:
   * no cambia con la búsqueda ni mientras llegan las páginas). Los operarios no se suman: son
   * la misma gente en días distintos, así que cada chute muestra el mayor de los dos días.
   */
  private readonly cargaAmbos = computed<CargaSimulacion[]>(() => {
    const vistas = this.vistasEfectivas();
    const ambos = new Set(
      Object.entries(vistas)
        .filter(([, vista]) => vista === 'AMBOS')
        .map(([id]) => Number(id)),
    );
    if (ambos.size === 0) {
      return [];
    }
    const { LXV: lxv, MJS: mjs, DIA: dia } = this.configs();
    const porPar = new Map<string, CargaSimulacion>();
    const sumar = (filas: CargaSimulacion[] | undefined, signo: 1 | -1, conOperarios: boolean) => {
      for (const fila of filas ?? []) {
        if (!ambos.has(fila.clusterId)) {
          continue;
        }
        const clave = `${fila.clusterId}:${fila.chuteId}`;
        let total = porPar.get(clave);
        if (!total) {
          total = {
            clusterId: fila.clusterId,
            chuteId: fila.chuteId,
            rutas: 0,
            bultos: 0,
            unidades: 0,
            lineas: 0,
            cod: 0,
            operarios: null,
          };
          porPar.set(clave, total);
        }
        total.rutas += signo * Number(fila.rutas ?? 0);
        total.bultos += signo * Number(fila.bultos ?? 0);
        total.unidades += signo * Number(fila.unidades ?? 0);
        total.lineas += signo * Number(fila.lineas ?? 0);
        total.cod += signo * Number(fila.cod ?? 0);
        if (conOperarios && fila.operarios !== null) {
          total.operarios = Math.max(total.operarios ?? 0, Number(fila.operarios));
        }
      }
    };
    sumar(lxv?.carga, 1, true);
    sumar(mjs?.carga, 1, true);
    sumar(dia?.carga, -1, false);
    return [...porPar.values()].filter((fila) => fila.rutas > 0);
  });

  /** Vista de un cluster: Diarias, L-X-V, M-J-S o Ambos. */
  vistaDe(clusterId: number): VistaCluster {
    return this.vistasEfectivas()[clusterId] ?? 'LXV';
  }

  /** Cambia lo que muestra un cluster (solo la vista: el límite es uno para los tres). */
  cambiarVista(clusterId: number, vista: VistaCluster): void {
    if (vista === this.vistaDe(clusterId) || this.ocupado()) {
      return;
    }
    this.vistas.update((actual) => ({ ...actual, [clusterId]: vista }));
    this.detalle.set(null);
  }

  // Ya no hay «equipo por defecto»: cada ola ingresa su cantidad en el paso 2.
  readonly velocidad = signal(VELOCIDAD_INICIAL);

  /** Máximo de operarios en un chute; null = sin tope propio (hasta toda la ola). */
  readonly porChute = signal<number | null>(null);

  readonly limites = signal<Record<number, number>>({});

  /** Chutes con buff elegidos (aún sin guardar). */
  readonly buffElegidos = signal<number[]>([]);

  /**
   * Chutes bloqueados elegidos (aún sin guardar): el balanceo automático, el rango y el reparto al
   * azar no los usan; reciben rutas solo a mano. Se cambian en cualquier momento.
   */
  readonly bloqueadosElegidos = signal<number[]>([]);

  readonly rutasMatriz = signal<RutaSimulacion[]>([]);

  /**
   * Alguna ruta de la matriz tiene nombre: todas las fichas crecen lo mismo (la cinta del nombre) y
   * las filas siguen alineadas; sin nombres, la matriz queda como siempre.
   */
  readonly hayNombres = computed(() => this.rutasMatriz().some((ruta) => !!ruta.nombre));

  readonly rutasPorId = computed(() => new Map(this.rutasMatriz().map((ruta) => [ruta.id, ruta])));

  readonly cargandoRutas = signal(false);

  readonly rutasCargadas = signal(0);

  readonly totalRutas = signal(0);

  readonly errorRutas = signal<string | null>(null);

  readonly filtroChute = signal<number[]>([]);

  readonly filtroCluster = signal<number[]>([]);

  readonly filtroTexto = signal('');

  /** Lo que muestra el buscador; el filtro se aplica tras la pausa de escritura. */
  readonly textoBusqueda = signal('');

  readonly busqueda$ = new Subject<string>();

  /** Vacía los filtros y descarta una búsqueda pendiente del debounce. */
  reiniciarFiltros(): void {
    this.busqueda$.next('');
    this.textoBusqueda.set('');
    this.filtroChute.set([]);
    this.filtroCluster.set([]);
    this.filtroTexto.set('');
  }

  readonly guardando = signal(false);

  /** Paso que se está ejecutando en el cluster en curso. */
  readonly trabajando = signal<Paso | null>(null);

  readonly restableciendo = signal(false);

  /** Ruta cuyo movimiento (de chute o de cluster) se está guardando. */
  readonly rutaGuardando = signal<number | null>(null);

  /** Rutas de un movimiento en grupo mientras se guardan. */
  readonly rutasGuardando = signal<ReadonlySet<number>>(new Set());

  /** Recarga tras un paso: hasta que llegue, las acciones siguen bloqueadas. */
  readonly recargando = signal(false);

  /** Bloqueando o desbloqueando. */
  readonly fijando = signal(false);

  readonly asignandoData = signal(false);

  readonly cambiandoClusters = signal(false);

  readonly eliminando = signal(false);

  /** Una sola escritura a la vez: los botones de acción se deshabilitan juntos. */
  readonly ocupado = computed(
    () =>
      this.guardando() ||
      this.trabajando() !== null ||
      this.restableciendo() ||
      this.recargando() ||
      this.rutaGuardando() !== null ||
      this.fijando() ||
      this.rutasGuardando().size > 0 ||
      this.cambiandoClusters() ||
      this.asignandoData() ||
      this.eliminando(),
  );

  /** Todos los clusters cerrados: la simulación terminó. */
  readonly finalizado = computed(() => this.config()?.archivo.estado === 'FINALIZADO');

  /** Ficha abierta: qué muestra y dónde se dibuja, junto al elemento que la abrió. */
  readonly detalle = signal<DetalleAbierto | null>(null);

  readonly accionBalanceoGuardado = signal<'guardar' | 'cargar' | null>(null);

  /** Mantiene al día el estado del registro en el selector sin recargar la lista. */
  actualizarEstadoEnLista(id: number, estado: string): void {
    this.registros.update((lista) =>
      lista.map((registro) => (registro.id === id ? { ...registro, estado } : registro)),
    );
  }
}
