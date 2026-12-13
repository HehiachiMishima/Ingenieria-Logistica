import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  linkedSignal,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, finalize, map, of, startWith, switchMap } from 'rxjs';
import { mensajeDeError } from '../../../../../../core/errors/error.util';
import { Notificaciones } from '../../../../../../core/services/notificaciones';
import { SimulacionApi } from '../../../data/simulacion.api';
import { Balanceo, DATA_ID, RutaSimulacion } from '../../../data/simulacion.model';
import { compararNombre, formatearHoras, redondearArriba } from '../../../simulacion-formato';
import { SueltaLocales } from '../arrastre-locales.directive';
import {
  ANCHO_DETALLE,
  ANCHO_DETALLE_RUTA,
  pestanaFrecuencia,
  posicionDetalle,
  SIN_CAMBIO,
} from '../configuracion.reglas';
import type { DetalleAbierto } from '../configuracion.tipos';
import type { DestinoLocales, EstadoLocales } from '../ficha-detalle/ficha-detalle';
import { AvanceClusters } from './avance';
import { CargaConfiguracion } from './carga';
import { DatosConfiguracion } from './datos';
import { ParametrosSimulacion } from './parametros';
import { PasosCluster } from './pasos';
import { ResumenClusters } from './resumen';

/**
 * Ficha flotante de una ruta o de un cluster, y los locales de la ruta: cargarlos y pasarlos a otra.
 */
@Injectable()
export class FichaRutaCluster {
  private readonly api = inject(SimulacionApi);
  private readonly notificaciones = inject(Notificaciones);
  private readonly destroyRef = inject(DestroyRef);
  private readonly datos = inject(DatosConfiguracion);
  private readonly avance = inject(AvanceClusters);
  private readonly resumen = inject(ResumenClusters);
  private readonly parametros = inject(ParametrosSimulacion);
  private readonly carga = inject(CargaConfiguracion);
  private readonly pasos = inject(PasosCluster);

  /** Ruta de la ficha, siempre la versión vigente (si se mueve, se actualiza). */
  readonly rutaDetalle = computed(() => {
    const abierto = this.datos.detalle();
    if (abierto?.tipo !== 'ruta') {
      return null;
    }
    const ruta = this.datos.rutasPorId().get(abierto.id);
    if (!ruta) {
      return null;
    }
    // En «Ambos», la parte se mide en el día de la ruta (una diaria, en L-X-V): sumar los
    // dos días la haría parecer más chica.
    const vista = this.datos.vistaDe(ruta.clusterId);
    const balanceo: Balanceo =
      vista !== 'AMBOS' ? vista : ruta.frecuencia === 'MJS' ? 'MJS' : 'LXV';
    const chute = (this.datos.configs()[balanceo]?.carga ?? []).find(
      (fila) => fila.clusterId === ruta.clusterId && fila.chuteId === ruta.chuteId,
    );
    const bultosChute = Number(chute?.bultos ?? 0);
    const cerrado = this.avance.clusterCerrado(ruta.clusterId);
    return {
      ruta,
      /** En DATA: el número de su bloque y eliminar desde su ficha (con permiso). */
      enData: ruta.clusterId === DATA_ID,
      /** En DATA: el número de su bloque (null en una columna bloqueada). */
      bloque:
        ruta.clusterId === DATA_ID ? (this.avance.numeroBloque().get(ruta.chuteId) ?? null) : null,
      /** Número y locales: en DATA o en un cluster que no esté cerrado (control manual). */
      editable: this.datos.puedeModificar() && (ruta.clusterId === DATA_ID || !cerrado),
      /** Eliminar: solo en DATA (una ruta de un cluster vuelve antes a DATA). */
      eliminable: ruta.clusterId === DATA_ID && this.datos.puedeModificar(),
      color:
        this.resumen.resumenClusters().find((cluster) => cluster.id === ruta.clusterId)?.color ??
        null,
      /** El mismo color de la pestaña del grupo en la cuadrícula y en el PDF. */
      colorGrupo: ruta.grupo
        ? (this.avance.coloresGrupo().get(ruta.clusterId)?.get(ruta.grupo) ?? null)
        : null,
      frecuencia: pestanaFrecuencia(ruta),
      cerrado,
      movida: ruta.chuteId !== ruta.chuteOriginalId || ruta.clusterId !== ruta.clusterOriginalId,
      /** Parte de los bultos de su chute (en este cluster) que lleva la ruta. */
      parte:
        bultosChute > 0
          ? Math.min(100, redondearArriba((Number(ruta.totalBultos ?? 0) / bultosChute) * 100))
          : null,
      operarios: chute?.operarios ?? null,
      aviso: !this.datos.puedeModificar()
        ? null
        : cerrado
          ? `${ruta.cluster} está cerrado: reábrelo para mover sus rutas.`
          : '',
    };
  });

  /** Registro y ruta de la ficha de ruta abierta (null con otra ficha o ninguna). */
  private readonly rutaConLocales = computed(
    () => {
      const abierto = this.datos.detalle();
      const registro = this.datos.seleccionado();
      return abierto?.tipo === 'ruta' && registro !== null ? { registro, ruta: abierto.id } : null;
    },
    { equal: (a, b) => a?.registro === b?.registro && a?.ruta === b?.ruta },
  );

  /** Pide otra vez los locales de la ruta abierta (tras un error). */
  private readonly reintentoLocales = signal(0);

  /**
   * Locales del Excel de la ruta abierta. Se piden al abrir su ficha; abrir otra ruta cancela la
   * petición anterior (switchMap) y cerrar la ficha la descarta.
   */
  readonly localesRuta = signal<EstadoLocales | null>(null);

  private readonly cargaLocales = toObservable(
    computed(() => ({ clave: this.rutaConLocales(), intento: this.reintentoLocales() })),
  )
    .pipe(
      switchMap(({ clave }) =>
        clave === null
          ? of(null)
          : this.api.localesRuta(clave.registro, clave.ruta).pipe(
              map((datos): EstadoLocales => ({ estado: 'listo', datos })),
              catchError((error: unknown) =>
                of<EstadoLocales>({ estado: 'error', mensaje: mensajeDeError(error) }),
              ),
              startWith<EstadoLocales>({ estado: 'cargando' }),
            ),
      ),
      takeUntilDestroyed(),
    )
    .subscribe((estado) => this.localesRuta.set(estado));

  reintentarLocales(): void {
    this.reintentoLocales.update((n) => n + 1);
  }

  /**
   * Locales (por su orden) que se arrastran desde la ficha; null si ninguno. Se olvidan al cerrar la
   * ficha o abrir otra ruta: si la ficha se cierra a mitad del arrastre, su fin nunca llega.
   */
  readonly localesEnArrastre = linkedSignal<number | null, readonly number[] | null>({
    source: () => {
      const abierto = this.datos.detalle();
      return abierto?.tipo === 'ruta' ? abierto.id : null;
    },
    computation: () => null,
  });

  /**
   * Por qué una ruta no puede dar ni recibir locales (null si puede). Control manual, como mover una
   * ruta: en DATA y en cualquier cluster que no esté cerrado, antes, durante o después de balancear
   * (las mismas reglas del servidor). Un cluster cerrado ya lo dice la ficha con su candado.
   */
  private motivoLocales(ruta: RutaSimulacion): string | null {
    if (ruta.clusterId !== DATA_ID && this.avance.clusterCerrado(ruta.clusterId)) {
      return `${ruta.cluster} está cerrado: reábrelo para mover los locales de la ruta ${ruta.codigoRuta}.`;
    }
    return null;
  }

  /** La ruta de la ficha abierta puede dar locales: se eligen y se arrastran a otra ruta. */
  readonly localesMovibles = computed(() => {
    const ruta = this.rutaDetalle()?.ruta;
    return !!ruta && this.datos.puedeModificar() && this.motivoLocales(ruta) === null;
  });

  /** Rutas que pueden recibir los locales de la ficha («Mover a…»): DATA primero y luego cada cluster. */
  readonly destinosLocales = computed<DestinoLocales[]>(() => {
    const origen = this.rutaDetalle()?.ruta;
    if (!origen || !this.localesMovibles()) {
      return [];
    }
    const puesto = new Map((this.datos.config()?.clusters ?? []).map((c, i) => [c.id, i + 1]));
    const bloques = this.avance.numeroBloque();
    return this.datos
      .rutasMatriz()
      .filter((ruta) => ruta.id !== origen.id && this.motivoLocales(ruta) === null)
      .map((ruta) => ({
        ruta,
        puesto:
          ruta.clusterId === DATA_ID ? 0 : (puesto.get(ruta.clusterId) ?? Number.MAX_SAFE_INTEGER),
      }))
      .sort(
        (a, b) =>
          a.puesto - b.puesto ||
          compararNombre(a.ruta.codigoRuta, b.ruta.codigoRuta) ||
          a.ruta.id - b.ruta.id,
      )
      .map(({ ruta }) => ({
        id: ruta.id,
        grupo: ruta.clusterId === DATA_ID ? 'DATA' : ruta.cluster,
        etiqueta:
          `${ruta.codigoRuta}${ruta.tipo ? ' ' + ruta.tipo : ''} · ` +
          (ruta.clusterId === DATA_ID
            ? `Bloque ${bloques.get(ruta.chuteId) ?? '—'}`
            : `chute ${ruta.chute}`),
      }));
  });

  /** Por qué los locales en camino no pueden ir a esa ruta (null si pueden); el servidor valida igual. */
  readonly motivoNoRecibirLocales = (destinoId: number): string | null => {
    const ordenes = this.localesEnArrastre();
    const origen = this.rutaDetalle()?.ruta;
    if (!ordenes || !origen || destinoId === origen.id) {
      return SIN_CAMBIO;
    }
    if (this.datos.ocupado()) {
      return 'Espera a que termine la operación en curso.';
    }
    if (this.datos.cargandoRutas()) {
      return 'Espera a que terminen de cargar las rutas.';
    }
    const destino = this.datos.rutasPorId().get(destinoId);
    if (!destino) {
      return 'La ruta ya no está en la matriz.';
    }
    const motivo = this.motivoLocales(destino);
    if (motivo) {
      return motivo;
    }
    const locales = this.localesRuta();
    if (
      locales?.estado === 'listo' &&
      !locales.datos.truncado &&
      ordenes.length >= locales.datos.locales.length
    ) {
      return `${origen.codigoRuta} se quedaría sin locales: deja al menos uno.`;
    }
    return null;
  };

  /** Locales soltados sobre una ruta: si se puede, pasan; si no, se dice por qué. */
  soltarLocales({ destinoId, motivo }: SueltaLocales): void {
    const ordenes = this.localesEnArrastre();
    if (motivo !== null) {
      if (motivo !== SIN_CAMBIO) {
        this.notificaciones.advertencia(
          ordenes && ordenes.length > 1
            ? 'No se pueden mover los locales'
            : 'No se puede mover el local',
          motivo,
        );
      }
      return;
    }
    if (ordenes) {
      this.moverLocalesA(ordenes, destinoId);
    }
  }

  /**
   * Pasa locales de la ruta de la ficha a otra (todos o ninguno). Cambian los totales de las dos y,
   * en un cluster, su carga: se recargan la configuración, la matriz y los locales de la ficha.
   */
  moverLocalesA(ordenes: readonly number[], destinoId: number): void {
    const id = this.datos.seleccionado();
    const origen = this.rutaDetalle()?.ruta;
    if (
      id === null ||
      !origen ||
      ordenes.length === 0 ||
      destinoId === origen.id ||
      this.datos.ocupado()
    ) {
      return;
    }
    this.datos.rutasGuardando.set(new Set([origen.id, destinoId]));
    // Los códigos que se ven en la ficha: si otra persona cambió los locales, el servidor no mueve otro.
    const estado = this.localesRuta();
    const codPorOrden = new Map(
      estado?.estado === 'listo' ? estado.datos.locales.map((l) => [l.orden, l.cod] as const) : [],
    );
    const cods = ordenes.every((orden) => codPorOrden.has(orden))
      ? ordenes.map((orden) => codPorOrden.get(orden) ?? null)
      : undefined;
    const { cambio: pedido, enviado } = this.parametros.trasGuardar(id, () =>
      this.api.moverLocales(id, origen.id, destinoId, ordenes, cods),
    );
    pedido
      .pipe(
        finalize(() => this.datos.rutasGuardando.set(new Set())),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (cambio) => {
          this.notificaciones.exito(
            ordenes.length > 1 ? 'Locales movidos' : 'Local movido',
            cambio.mensaje,
          );
          this.carga.recargarTodo(id);
          this.reintentarLocales();
        },
        // El interceptor ya muestra el motivo; la vista se pone al día por si otra persona cambió algo
        // (si falló el guardado previo, no: se perdería lo editado).
        error: () => {
          if (enviado()) {
            this.carga.recargarTodo(id);
            this.reintentarLocales();
          }
        },
      });
  }

  /** Cluster de la ficha, con sus métricas vigentes. */
  readonly clusterDetalle = computed(() => {
    const abierto = this.datos.detalle();
    if (abierto?.tipo !== 'cluster') {
      return null;
    }
    const cluster = this.resumen.resumenClusters().find((c) => c.id === abierto.id);
    if (!cluster) {
      return null;
    }
    const a = this.avance.avanceCluster(cluster.id);
    const vista = this.datos.vistaDe(cluster.id);
    const configs = this.datos.configs();
    // «Por día»: cada día (L-X-V y M-J-S, con sus diarias) con su carga, la diferencia entre sus
    // chutes y, ya con operarios, su cierre (las diarias no son una ola: no tienen cierre propio).
    const dias = this.resumen.resumenPorDia().flatMap(({ etiqueta, balanceo, porCluster }) => {
      const dia = porCluster.get(cluster.id);
      if (!dia) {
        return [];
      }
      // Locales, unidades y líneas del día: su carga (la que ya trajo el servidor para ese día).
      let cod = 0;
      let unidades = 0;
      let lineas = 0;
      for (const fila of configs[balanceo]?.carga ?? []) {
        if (fila.clusterId === cluster.id) {
          cod += Number(fila.cod ?? 0);
          unidades += Number(fila.unidades ?? 0);
          lineas += Number(fila.lineas ?? 0);
        }
      }
      const medible = dia.conOperarios && dia.limite > 0 && Number.isFinite(dia.tiempo);
      const exceso = medible ? Math.max(0, dia.tiempo - dia.limite) : 0;
      return [
        {
          etiqueta,
          balanceo,
          /** El día que se mira en la matriz (en «Ambos» o «Diarias», ninguno). */
          actual: vista === balanceo,
          rutas: dia.rutas,
          bultos: dia.bultos,
          cod,
          unidades,
          lineas,
          operarios: dia.conOperarios ? dia.operarios : null,
          dispersion: dia.dispersion,
          tiempo: dia.conOperarios ? dia.tiempo : null,
          limite: dia.limite,
          medible,
          cumple: dia.cumple,
          exceso,
          tituloCierre: !dia.conOperarios
            ? `${etiqueta}: sin operarios todavía`
            : `${etiqueta}: cierra en ${formatearHoras(dia.tiempo)}` +
              (dia.limite > 0 ? ` de ${formatearHoras(dia.limite)}` : '') +
              (medible
                ? dia.cumple
                  ? ' · cumple'
                  : ` · fuera por ${formatearHoras(exceso)}`
                : ''),
        },
      ];
    });
    const conOperarios = dias.flatMap((dia) => (dia.operarios === null ? [] : [dia.operarios]));
    // Cierre de los totales: el del día que se mira; en «Ambos» o «Diarias», el del día que más tarda.
    const mirados = dias.some((dia) => dia.actual) ? dias.filter((dia) => dia.actual) : dias;
    const conCierre = mirados.filter((dia) => dia.tiempo !== null);
    return {
      c: cluster,
      m: this.resumen.metricasCluster().get(cluster.id) ?? null,
      /** En «Ambos» la carga es de los dos días: la dispersión de un día no aplica. */
      ambos: vista === 'AMBOS',
      /** La misma cantidad trabaja los dos días: la mayor que se repartió. */
      operarios: conOperarios.length > 0 ? Math.max(...conOperarios) : null,
      dias,
      cierre:
        conCierre.length > 0
          ? conCierre.reduce((a, b) => ((b.tiempo ?? 0) > (a.tiempo ?? 0) ? b : a))
          : null,
      /** El límite de horas es del cluster (el mismo para los dos días); 0 = sin límite. */
      limite: dias[0]?.limite ?? 0,
      etiquetaVista: this.resumen.etiquetaVista(cluster.id),
      estado: a.cerrado ? 'Cerrado' : a.enCurso ? 'En curso' : 'En espera',
      iconoEstado: a.cerrado ? 'lock' : a.enCurso ? 'activity' : 'reloj',
      pasos: this.pasos.pasosDe(cluster.id),
    };
  });

  /** Abre (o cierra, si ya estaba abierta) la ficha de una ruta junto a ella. */
  abrirDetalleRuta(evento: Event, rutaId: number): void {
    this.abrirDetalle(evento, 'ruta', rutaId, 560, ANCHO_DETALLE_RUTA);
  }

  /** Abre (o cierra) la ficha con el detalle de un cluster junto a su botón. */
  abrirDetalleCluster(evento: Event, clusterId: number): void {
    this.abrirDetalle(evento, 'cluster', clusterId, 380);
  }

  cerrarDetalle(): void {
    this.datos.detalle.set(null);
  }

  private abrirDetalle(
    evento: Event,
    tipo: DetalleAbierto['tipo'],
    id: number,
    alto: number,
    ancho = ANCHO_DETALLE,
  ): void {
    const ancla = evento.currentTarget;
    if (!(ancla instanceof HTMLElement)) {
      return;
    }
    if (evento instanceof KeyboardEvent) {
      evento.preventDefault();
    }
    const actual = this.datos.detalle();
    if (actual?.tipo === tipo && actual.id === id) {
      this.datos.detalle.set(null);
      return;
    }
    this.datos.detalle.set({ tipo, id, ancla, pos: posicionDetalle(ancla, alto, ancho) });
  }

  /**
   * Mientras hay una ficha abierta: se cierra con Escape, al tocar fuera, al
   * desplazar la página o la matriz (quedaría lejos de su ruta) y al cambiar
   * el tamaño de la ventana. Listeners nativos (sin zone.js): solo tocan la señal.
   */
  private readonly cierreDetalle = effect((alLimpiar) => {
    const abierto = this.datos.detalle();
    if (!abierto) {
      return;
    }
    const dentro = (objetivo: EventTarget | null): boolean => {
      if (!(objetivo instanceof Node)) {
        return false;
      }
      const elemento = objetivo instanceof Element ? objetivo : objetivo.parentElement;
      return abierto.ancla.contains(objetivo) || !!elemento?.closest('.detalle-pop');
    };
    const alTocar = (e: PointerEvent) => {
      if (!dentro(e.target)) {
        this.datos.detalle.set(null);
      }
    };
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        this.datos.detalle.set(null);
        abierto.ancla.focus({ preventScroll: true });
      }
    };
    const alDesplazar = (e: Event) => {
      // Arrastrando locales, la pantalla se desplaza sola hacia la ruta destino: la ficha sigue.
      if (!dentro(e.target) && this.localesEnArrastre() === null) {
        this.datos.detalle.set(null);
      }
    };
    // Solo si cambia el ancho (giro o ventana): abrir el teclado del celular para buscar un local
    // cambia el alto en algunos navegadores y no debe cerrar la ficha.
    const anchoAlAbrir = window.innerWidth;
    const alRedimensionar = () => {
      if (window.innerWidth !== anchoAlAbrir) {
        this.datos.detalle.set(null);
      }
    };
    document.addEventListener('pointerdown', alTocar, true);
    document.addEventListener('keydown', alTeclear);
    document.addEventListener('scroll', alDesplazar, { capture: true, passive: true });
    window.addEventListener('resize', alRedimensionar);
    alLimpiar(() => {
      document.removeEventListener('pointerdown', alTocar, true);
      document.removeEventListener('keydown', alTeclear);
      document.removeEventListener('scroll', alDesplazar, true);
      window.removeEventListener('resize', alRedimensionar);
    });
  });
}
