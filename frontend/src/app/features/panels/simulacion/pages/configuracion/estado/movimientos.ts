import { DestroyRef, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { Notificaciones } from '../../../../../../core/services/notificaciones';
import { SimulacionApi } from '../../../data/simulacion.api';
import {
  Balanceo,
  DATA_ID,
  ETIQUETA_BALANCEO,
  rutaEnBalanceo,
  RutaSimulacion,
} from '../../../data/simulacion.model';
import { DestinoRuta } from '../arrastre-rutas.directive';
import { clusterVacio } from '../configuracion.logica';
import {
  esDiaria,
  etiquetaChute,
  faltaParaCluster,
  MAX_MOVER,
  SIN_CAMBIO,
  vistaConRutas,
} from '../configuracion.reglas';
import { AvanceClusters } from './avance';
import { CargaConfiguracion } from './carga';
import { DatosConfiguracion } from './datos';
import { ParametrosSimulacion } from './parametros';
import { SeleccionRutas } from './seleccion';

/**
 * Mover rutas a mano: qué destinos valen (las mismas reglas del servidor) y el guardado.
 */
@Injectable()
export class MovimientosRutas {
  private readonly api = inject(SimulacionApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notificaciones = inject(Notificaciones);
  private readonly datos = inject(DatosConfiguracion);
  private readonly avance = inject(AvanceClusters);
  private readonly parametros = inject(ParametrosSimulacion);
  private readonly carga = inject(CargaConfiguracion);
  private readonly seleccion = inject(SeleccionRutas);

  /** Por qué el cluster de una ruta no se puede cambiar (título del chip). */
  motivoClusterFijo(ruta: RutaSimulacion): string {
    const propio = this.datos.config()?.clusters.find((cluster) => cluster.id === ruta.clusterId);
    if (propio?.estado === 'CERRADO') {
      return `${ruta.cluster} está cerrado: reábrelo para cambiar sus rutas de cluster.`;
    }
    return 'No hay otro cluster abierto al que pasar la ruta.';
  }

  /**
   * Mismas reglas que el servidor, para marcar en rojo un destino imposible
   * mientras se arrastra (el servidor vuelve a validar al guardar):
   * clusters cerrados (antes o después de balancear se puede mover) y un
   * cluster no puede quedarse sin rutas.
   */
  readonly motivoNoMover = (rutaId: number, clusterId: number, chuteId: number): string | null => {
    const ruta = this.datos.rutasPorId().get(rutaId);
    const cfg = this.datos.config();
    if (!ruta || !cfg) {
      return 'La ruta ya no está en la matriz.';
    }
    if (this.datos.ocupado()) {
      return 'Espera a que termine la operación en curso.';
    }
    // Una página que llega después pisaría el movimiento con datos de antes.
    if (this.datos.cargandoRutas()) {
      return 'Espera a que terminen de cargar las rutas.';
    }
    if (ruta.clusterId === clusterId && ruta.chuteId === chuteId) {
      return SIN_CAMBIO;
    }
    if (ruta.clusterId === DATA_ID || clusterId === DATA_ID) {
      return this.motivoData(ruta, clusterId, chuteId);
    }
    const destino = cfg.clusters.find((cluster) => cluster.id === clusterId);
    // Chute fuera de servicio (solo visible si un registro antiguo aún tiene rutas ahí):
    // sus rutas pueden salir, pero ninguna puede entrar. Uno bloqueado (la franja) sí recibe a mano.
    const chuteDestino = cfg.chutes.find((chute) => chute.id === chuteId);
    if (chuteDestino?.bloqueado && chuteId !== ruta.chuteId) {
      return `${etiquetaChute(chuteDestino.nombre)} está fuera de servicio: no se pueden mover rutas ahí.`;
    }
    if (this.avance.clusterCerrado(ruta.clusterId)) {
      return `${ruta.cluster} está cerrado: reábrelo para mover sus rutas.`;
    }
    if (!destino || destino.estado === 'CERRADO') {
      return `${destino?.nombre ?? 'Ese cluster'} está cerrado: reábrelo para recibir rutas.`;
    }
    if (clusterId !== ruta.clusterId) {
      const orden = this.motivoOrden(clusterId);
      if (orden) {
        return orden;
      }
      // Soltarla donde no se vería (p. ej. una ruta L-X-V en un cluster que muestra Diarias)
      // la haría desaparecer de la pantalla.
      const vistaDestino = this.datos.vistaDe(clusterId);
      if (vistaDestino !== 'AMBOS' && !rutaEnBalanceo(ruta.frecuencia, vistaDestino)) {
        return `${destino.nombre} muestra ${ETIQUETA_BALANCEO[vistaDestino]}: cambia su filtro para recibir esta ruta.`;
      }
      if (!ruta.clusterEditable) {
        return this.motivoClusterFijo(ruta);
      }
      // Como el servidor: cuentan todas sus rutas (de los dos días y las diarias).
      if (this.avance.rutasDelCluster(ruta.clusterId) <= 1) {
        return `${ruta.codigoRuta} es la única ruta de ${ruta.cluster}: un cluster no puede quedarse sin rutas.`;
      }
    }
    return null;
  };

  /**
   * Reglas de DATA (las mismas del servidor): a un cluster solo pasa una ruta completa, a un cluster
   * abierto y, si está vacío, que no quede antes de uno que ya empezó; a DATA vuelve una ruta cuyo
   * cluster aún no empezó a balancearse. DATA no se balancea: cualquier bloque recibe rutas.
   */
  private motivoData(ruta: RutaSimulacion, clusterId: number, chuteId: number): string | null {
    const cfg = this.datos.config();
    const chute = cfg?.chutes.find((c) => c.id === chuteId);
    if (clusterId !== DATA_ID && chute?.bloqueado && chuteId !== ruta.chuteId) {
      return `${etiquetaChute(chute.nombre)} está fuera de servicio: no se pueden mover rutas ahí.`;
    }
    if (clusterId === DATA_ID) {
      if (ruta.clusterId === DATA_ID) {
        return null;
      }
      const origen = this.avance.avanceCluster(ruta.clusterId);
      if (origen.cerrado) {
        return `${ruta.cluster} está cerrado: reábrelo y restablécelo para devolver sus rutas a DATA.`;
      }
      if (this.avance.empezado(ruta.clusterId)) {
        return `${ruta.cluster} ya empezó a balancearse: restablécelo para devolver sus rutas a DATA.`;
      }
      // Llegó a mano desde otro cluster que ya empezó: su «antes» está ahí.
      if (
        ruta.clusterOriginalId !== ruta.clusterId &&
        ruta.clusterOriginalId !== DATA_ID &&
        this.avance.empezado(ruta.clusterOriginalId)
      ) {
        return `${ruta.codigoRuta} llegó a mano desde ${ruta.clusterOriginal}, que ya empezó a balancearse: devuélvela ahí o restablece ${ruta.clusterOriginal}.`;
      }
      return null;
    }
    const falta = faltaParaCluster(ruta);
    if (falta) {
      return `${ruta.codigoRuta}: asígnale ${falta} en DATA antes de pasarla a un cluster.`;
    }
    const lista = cfg?.clusters ?? [];
    const destino = lista.find((c) => c.id === clusterId);
    if (!destino || this.avance.avanceCluster(clusterId).cerrado) {
      return `${destino?.nombre ?? 'Ese cluster'} está cerrado: reábrelo para recibir rutas.`;
    }
    return this.motivoOrden(clusterId);
  }

  /**
   * Un cluster vacío entra a la secuencia del balanceo al recibir rutas (desde DATA o desde otro
   * cluster): no puede quedar antes de uno que ya empezó, como en el servidor.
   */
  private motivoOrden(clusterId: number): string | null {
    const lista = this.datos.config()?.clusters ?? [];
    const destino = lista.find((c) => c.id === clusterId);
    if (!destino || !clusterVacio(destino)) {
      return null;
    }
    const empezado = lista
      .slice(lista.indexOf(destino) + 1)
      .find((c) => !clusterVacio(c) && this.avance.empezado(c.id));
    return empezado
      ? `${destino.nombre} va antes de ${empezado.nombre}, que ya empezó a balancearse: usa un cluster posterior.`
      : null;
  }

  /**
   * Las reglas de mover una ruta, para varias: basta una que no pueda para que no se mueva
   * ninguna (como el servidor), y ningún cluster puede quedarse sin rutas.
   */
  readonly motivoNoMoverRutas = (
    rutaIds: readonly number[],
    clusterId: number,
    chuteId: number,
  ): string | null => {
    // Topes del servidor: hasta 500 rutas por movimiento.
    if (rutaIds.length > MAX_MOVER) {
      return `Mueve hasta ${MAX_MOVER} rutas a la vez (elegiste ${rutaIds.length}).`;
    }
    if (rutaIds.length === 1) {
      return this.motivoNoMover(rutaIds[0], clusterId, chuteId);
    }
    const porId = this.datos.rutasPorId();
    // Con DATA de por medio no hay regla de «cluster sin rutas»: basta que cada una pueda.
    const conData = rutaIds.some((id) => porId.get(id)?.clusterId === DATA_ID);
    if (conData || clusterId === DATA_ID) {
      // Hacia un cluster no se mezclan rutas de DATA con rutas de otros clusters.
      if (clusterId !== DATA_ID) {
        const cambian = rutaIds
          .map((id) => porId.get(id))
          .filter(
            (r): r is RutaSimulacion => !!r && (r.clusterId !== clusterId || r.chuteId !== chuteId),
          );
        if (
          cambian.some((r) => r.clusterId === DATA_ID) &&
          cambian.some((r) => r.clusterId !== DATA_ID)
        ) {
          return 'Mueve por separado las rutas de DATA y las de los clusters.';
        }
      }
      let cambia = false;
      for (const id of rutaIds) {
        const motivo = this.motivoNoMover(id, clusterId, chuteId);
        if (motivo === SIN_CAMBIO) {
          continue;
        }
        if (motivo !== null) {
          const ruta = porId.get(id);
          return ruta ? `Ruta ${ruta.codigoRuta}: ${motivo}` : motivo;
        }
        cambia = true;
      }
      return cambia ? null : SIN_CAMBIO;
    }
    const salenDe = new Map<number, number>();
    let cambia = false;
    for (const id of rutaIds) {
      const motivo = this.motivoNoMover(id, clusterId, chuteId);
      if (motivo === SIN_CAMBIO) {
        continue;
      }
      // Que el grupo sí pueda dejar su cluster se mira abajo, con todas las que salen.
      const ruta = porId.get(id);
      const soloQuedaUna = ruta && motivo?.endsWith('un cluster no puede quedarse sin rutas.');
      if (motivo !== null && !soloQuedaUna) {
        return ruta ? `Ruta ${ruta.codigoRuta}: ${motivo}` : motivo;
      }
      if (ruta && ruta.clusterId !== clusterId) {
        salenDe.set(ruta.clusterId, (salenDe.get(ruta.clusterId) ?? 0) + 1);
      }
      cambia = true;
    }
    for (const [origen, salen] of salenDe) {
      if (this.avance.rutasDelCluster(origen) <= salen) {
        const nombre =
          this.datos.config()?.clusters.find((c) => c.id === origen)?.nombre ?? 'su cluster';
        return `Se llevarían todas las rutas de ${nombre}: un cluster no puede quedarse sin rutas.`;
      }
    }
    return cambia ? null : SIN_CAMBIO;
  };

  /**
   * Varias rutas a una celda en un solo llamado: el servidor las mueve todas o ninguna (y dice
   * cuál falló). La matriz se corrige en el sitio y los otros balanceos se refrescan.
   */
  private moverVarias(rutaIds: readonly number[], clusterId: number, chuteId: number): void {
    const id = this.datos.seleccionado();
    const cfg = this.datos.config();
    if (id === null || !cfg) {
      return;
    }
    const porId = this.datos.rutasPorId();
    const rutas = rutaIds
      .map((rutaId) => porId.get(rutaId))
      .filter(
        (ruta): ruta is RutaSimulacion =>
          !!ruta && (ruta.clusterId !== clusterId || ruta.chuteId !== chuteId),
      );
    if (rutas.length === 0) {
      return;
    }
    const nombreCluster = cfg.clusters.find((c) => c.id === clusterId)?.nombre ?? '';
    const nombreChute = cfg.chutes.find((c) => c.id === chuteId)?.nombre ?? '';
    // La respuesta trae la configuración de lo que muestra el destino («Ambos»: L-X-V).
    const vista = this.datos.vistaDe(clusterId);
    const balanceo: Balanceo = vista === 'AMBOS' ? 'LXV' : vista;
    const diarias = rutas.filter(esDiaria).length;
    const ids = new Set(rutas.map((ruta) => ruta.id));

    this.datos.rutasGuardando.set(ids);
    this.parametros
      .conCambiosGuardados(id, () =>
        this.api.moverRutas(id, [...ids], clusterId, chuteId, balanceo),
      )
      .pipe(
        finalize(() => this.datos.rutasGuardando.set(new Set())),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (config) => {
          if (this.datos.seleccionado() === id) {
            this.carga.aplicarConfiguracion(config);
            this.carga.actualizarRutas(ids, {
              clusterId,
              cluster: nombreCluster,
              chuteId,
              chute: nombreChute,
            });
            this.carga.refrescarDemas(id, balanceo);
            this.seleccion.limpiarSeleccion();
          }
          const texto = `${rutas.length} rutas → ${nombreCluster} · chute ${nombreChute}.`;
          if (diarias > 0) {
            this.notificaciones.advertencia(
              'Rutas movidas',
              `${texto} ${diarias === 1 ? 'Una es diaria: cambia' : `${diarias} son diarias: cambian`} en L-X-V y en M-J-S.`,
            );
          } else {
            this.notificaciones.exito('Rutas movidas', texto);
          }
        },
        // El interceptor ya muestra el motivo del servidor; el cambio es todo o nada.
        error: () => undefined,
      });
  }

  /**
   * Suelta una ruta en otra celda. Mismo cluster → cambia de chute; otra fila
   * de cluster → cambia de cluster (y de chute si también cambió de columna).
   * La matriz se corrige en el sitio, sin volver a pedir todas las rutas.
   */
  soltarRuta({ rutaId, rutaIds, clusterId, chuteId, motivo }: DestinoRuta): void {
    if (motivo !== null) {
      if (motivo !== SIN_CAMBIO) {
        this.notificaciones.advertencia(
          rutaIds.length > 1 ? 'No se pueden mover las rutas' : 'No se puede mover la ruta',
          motivo,
        );
      }
      return;
    }
    const porId = this.datos.rutasPorId();
    if (clusterId === DATA_ID || rutaIds.some((id) => porId.get(id)?.clusterId === DATA_ID)) {
      this.moverData(rutaIds, clusterId, chuteId);
      return;
    }
    if (rutaIds.length > 1) {
      this.moverVarias(rutaIds, clusterId, chuteId);
      return;
    }
    const ruta = this.datos.rutasPorId().get(rutaId);
    const id = this.datos.seleccionado();
    const cfg = this.datos.config();
    if (!ruta || id === null || !cfg) {
      return;
    }
    const nombreCluster = cfg.clusters.find((c) => c.id === clusterId)?.nombre ?? ruta.cluster;
    const nombreChute = cfg.chutes.find((c) => c.id === chuteId)?.nombre ?? ruta.chute;
    const cambiaCluster = clusterId !== ruta.clusterId;
    const cambiaChute = chuteId !== ruta.chuteId;
    const diaria = esDiaria(ruta);
    // Se mueve en su dueño: una diaria en Diarias (cambia en los dos días), las demás en su día.
    const balanceo: Balanceo = diaria ? 'DIA' : ruta.frecuencia === 'MJS' ? 'MJS' : 'LXV';

    this.datos.rutaGuardando.set(ruta.id);
    // Cambio de cluster (con o sin chute) en un solo llamado: el servidor valida
    // el destino final, sin un estado intermedio que pueda rechazar.
    this.parametros
      .conCambiosGuardados(id, () =>
        cambiaCluster
          ? this.api.cambiarCluster(id, ruta.id, clusterId, cambiaChute ? chuteId : null, balanceo)
          : this.api.moverRuta(id, ruta.id, chuteId, balanceo),
      )
      .pipe(
        finalize(() => this.datos.rutaGuardando.set(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (config) => {
          if (this.datos.seleccionado() === id) {
            this.carga.aplicarConfiguracion(config);
            this.carga.actualizarRutas(new Set([ruta.id]), {
              clusterId,
              cluster: nombreCluster,
              chuteId,
              chute: nombreChute,
            });
            // Los otros balanceos también cambiaron (carga, operarios invalidados).
            this.carga.refrescarDemas(id, balanceo);
          }
          const desde = `${ruta.cluster} · chute ${ruta.chute}`;
          const hasta = `${nombreCluster} · chute ${nombreChute}`;
          if (diaria) {
            this.notificaciones.advertencia(
              'Ruta diaria movida',
              `${ruta.codigoRuta}: ${desde} → ${hasta}. Cambia en L-X-V y en M-J-S.`,
            );
          } else {
            this.notificaciones.exito('Ruta movida', `${ruta.codigoRuta}: ${desde} → ${hasta}.`);
          }
        },
        // El interceptor ya muestra el motivo del servidor; el cambio es todo o nada.
        error: () => undefined,
      });
  }

  /**
   * Rutas de DATA a un cluster, de vuelta a DATA o de un bloque de DATA a otro: quedan en la celda
   * donde se sueltan. Si entra o sale de un cluster cambia su carga y su avance, así que se recarga
   * la configuración entera (y la matriz, sin parpadeo); entre bloques de DATA basta corregir la ruta.
   */
  private moverData(rutaIds: readonly number[], clusterId: number, chuteId: number): void {
    const id = this.datos.seleccionado();
    if (id === null) {
      return;
    }
    const porId = this.datos.rutasPorId();
    const ids = new Set(
      rutaIds.filter((rutaId) => {
        const ruta = porId.get(rutaId);
        return !!ruta && (ruta.clusterId !== clusterId || ruta.chuteId !== chuteId);
      }),
    );
    if (ids.size === 0) {
      return;
    }
    // La ficha de una de ellas quedaría con datos viejos (p. ej. Editar en una que ya salió de DATA).
    const abierta = this.datos.detalle();
    if (abierta?.tipo === 'ruta' && ids.has(abierta.id)) {
      this.datos.detalle.set(null);
    }
    const frecuencias = new Set([...ids].map((rutaId) => porId.get(rutaId)?.frecuencia));
    const entreBloques =
      clusterId === DATA_ID && [...ids].every((rutaId) => porId.get(rutaId)?.clusterId === DATA_ID);
    this.datos.rutasGuardando.set(ids);
    const { cambio: pedido, enviado } = this.parametros.trasGuardar(id, () =>
      this.api.moverData(id, [...ids], clusterId, chuteId),
    );
    pedido
      .pipe(
        finalize(() => this.datos.rutasGuardando.set(new Set())),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (cambio) => {
          const titulo = entreBloques
            ? 'Cambio de bloque en DATA'
            : clusterId === DATA_ID
              ? 'Rutas a DATA'
              : 'Rutas a un cluster';
          this.notificaciones.exito(titulo, cambio.mensaje);
          this.seleccion.limpiarSeleccion();
          if (entreBloques) {
            // DATA no se balancea: la carga de los clusters no cambia.
            if (this.datos.seleccionado() === id) {
              const chute = this.datos.config()?.chutes.find((c) => c.id === chuteId)?.nombre ?? '';
              this.carga.actualizarRutas(ids, {
                chuteId,
                chute,
                chuteOriginalId: chuteId,
                chuteOriginal: chute,
              });
            }
            return;
          }
          if (clusterId !== DATA_ID) {
            // El cluster muestra lo que acaba de recibir (L-X-V, M-J-S o los dos).
            this.datos.vistas.update((actual) => ({
              ...actual,
              [clusterId]: vistaConRutas(this.datos.vistaDe(clusterId), frecuencias),
            }));
          }
          this.carga.recargarTodo(id);
        },
        // El interceptor ya muestra el motivo; la vista se pone al día por si otra persona cambió algo
        // (si falló el guardado previo, no: se perdería lo editado).
        error: () => {
          if (enviado()) {
            this.carga.recargarTodo(id);
          }
        },
      });
  }
}
