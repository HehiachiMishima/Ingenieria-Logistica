package oracle.simulacion.service;

import static oracle.simulacion.service.CargaSimulacion.rutasPorFrecuencia;
import static oracle.simulacion.service.ReglasSimulacion.actualizarEstado;
import static oracle.simulacion.service.ReglasSimulacion.enCursoEn;
import static oracle.simulacion.service.ReglasSimulacion.exigirEnCurso;
import static oracle.simulacion.service.ReglasSimulacion.orden;
import static oracle.simulacion.service.ReglasSimulacion.parametroCluster;
import static oracle.simulacion.service.ReglasSimulacion.participa;
import static oracle.simulacion.service.ReglasSimulacion.pendiente;

import java.util.Arrays;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.extern.slf4j.Slf4j;
import oracle.common.config.Transacciones;
import oracle.common.exception.ConflictoException;
import oracle.common.exception.RecursoNoEncontradoException;
import oracle.common.response.ApiResponse;
import oracle.common.support.ActorActual;
import oracle.common.support.Trazas;
import oracle.simulacion.model.ArchivoExcel;
import oracle.simulacion.model.Balanceo;
import oracle.simulacion.model.Cluster;
import oracle.simulacion.model.HistorialBalanceo;
import oracle.simulacion.model.ParametroCluster;
import oracle.simulacion.repository.ArchivoExcelRepository;
import oracle.simulacion.repository.CambioParaDeshacer;
import oracle.simulacion.repository.HistorialBalanceoRepository;
import oracle.simulacion.repository.LanzamientoBalanceoRepository;
import oracle.simulacion.repository.RutaProyeccionRepository;
import oracle.simulacion.repository.SimulacionLotesRepository;
import oracle.simulacion.response.ConfiguracionSimulacionResponse;
import org.springframework.stereotype.Service;

/** Avance de los clusters: cerrar, reabrir, restablecer y el balanceo de rutas guardado del registro. */
@Slf4j
@Service
public class SimulacionCierreService {

  private final ArchivoExcelRepository archivoRepo;
  private final RutaProyeccionRepository rutaRepo;
  private final HistorialBalanceoRepository historialRepo;
  private final LanzamientoBalanceoRepository lanzamientoRepo;
  private final SimulacionLotesRepository lotes;
  private final Transacciones transacciones;
  private final ContextoSimulacion contextos;
  private final CargaSimulacion cargas;
  private final RespuestaConfiguracion respuestas;

  public SimulacionCierreService(
      ArchivoExcelRepository archivoRepo,
      RutaProyeccionRepository rutaRepo,
      HistorialBalanceoRepository historialRepo,
      LanzamientoBalanceoRepository lanzamientoRepo,
      SimulacionLotesRepository lotes,
      Transacciones transacciones,
      ContextoSimulacion contextos,
      CargaSimulacion cargas,
      RespuestaConfiguracion respuestas) {
    this.archivoRepo = archivoRepo;
    this.rutaRepo = rutaRepo;
    this.historialRepo = historialRepo;
    this.lanzamientoRepo = lanzamientoRepo;
    this.lotes = lotes;
    this.transacciones = transacciones;
    this.contextos = contextos;
    this.cargas = cargas;
    this.respuestas = respuestas;
  }

  public ApiResponse<ConfiguracionSimulacionResponse> cerrar(
      Long archivoId, Balanceo balanceo, Long clusterId) {
    Long actor = ActorActual.id();
    return contextos.escribir(
        log,
        "cerrar id=" + archivoId + " balanceo=" + balanceo + " cluster=" + clusterId,
        () -> {
          Contexto ctx = contextos.contexto(archivoId, balanceo, true);
          exigirEnCurso(ctx, clusterId);
          String nombre = ctx.nombreCluster(clusterId);
          // Los balanceos con fila para el cluster (todos, salvo registros incompletos).
          List<Balanceo> suyos =
              Arrays.stream(Balanceo.values())
                  .filter((b) -> ctx.parametro(b, clusterId) != null)
                  .toList();
          // Un día sin carga (ni rutas propias ni diarias) no tiene operarios ni cierre: no frena.
          Map<Balanceo, Long> propias = cargas.rutasPropias(archivoId, clusterId);
          boolean listo =
              suyos.stream()
                  .allMatch(
                      (b) ->
                          b.esDia()
                              ? !participa(propias, b)
                                  || ParametroCluster.ESTADO_LISTO.equals(ctx.parametro(b, clusterId).getEstado())
                              : !pendiente(ctx.parametro(b, clusterId)));
          if (!listo) {
            throw new ConflictoException(
                "Balancea las diarias, L-X-V y M-J-S y asigna los operarios de "
                    + nombre
                    + " antes de cerrarlo.");
          }
          for (Balanceo b : suyos) {
            if (!clusterId.equals(enCursoEn(ctx, b))) {
              throw new ConflictoException(nombre + " no está en curso en " + b.etiqueta() + ".");
            }
          }
          for (Balanceo b : suyos) {
            ctx.parametro(b, clusterId).setEstado(ParametroCluster.ESTADO_CERRADO);
          }
          actualizarEstado(ctx);
          contextos.tocar(ctx.archivo(), actor);
          return respuestas.aConfiguracion(ctx);
        },
        "Cluster cerrado.");
  }

  public ApiResponse<ConfiguracionSimulacionResponse> reabrir(
      Long archivoId, Balanceo balanceo, Long clusterId) {
    Long actor = ActorActual.id();
    return contextos.escribir(
        log,
        "reabrir id=" + archivoId + " balanceo=" + balanceo + " cluster=" + clusterId,
        () -> {
          Contexto ctx = contextos.contexto(archivoId, balanceo, true);
          ParametroCluster parametro = parametroCluster(ctx, clusterId);
          if (!ParametroCluster.ESTADO_CERRADO.equals(parametro.getEstado())) {
            throw new ConflictoException(ctx.nombreCluster(clusterId) + " no está cerrado.");
          }
          List<Long> orden = orden(ctx);
          // Los siguientes partían de su dotación (en cualquier balanceo): vuelven a la proyección.
          List<Long> siguientes =
              orden.subList(orden.indexOf(clusterId) + 1, orden.size()).stream()
                  .filter(
                      (id) ->
                          Arrays.stream(Balanceo.values())
                              .anyMatch((b) -> !pendiente(ctx.parametro(b, id))))
                  .toList();
          reiniciarTodos(ctx, siguientes);
          // Vuelve al paso anterior a cerrar: diarias balanceadas y los días con operarios.
          for (Balanceo b : Balanceo.values()) {
            ParametroCluster p = ctx.parametro(b, clusterId);
            if (p != null && ParametroCluster.ESTADO_CERRADO.equals(p.getEstado())) {
              p.setEstado(b.esDia() ? ParametroCluster.ESTADO_LISTO : ParametroCluster.ESTADO_RUTAS);
            }
          }
          actualizarEstado(ctx);
          contextos.tocar(ctx.archivo(), actor);
          return respuestas.aConfiguracion(ctx);
        },
        "Cluster reabierto.");
  }

  public ApiResponse<ConfiguracionSimulacionResponse> restablecerCluster(
      Long archivoId, Balanceo balanceo, Long clusterId) {
    Long actor = ActorActual.id();
    return contextos.escribir(
        log,
        "restablecer id=" + archivoId + " balanceo=" + balanceo + " cluster=" + clusterId,
        () -> {
          Contexto ctx = contextos.contexto(archivoId, balanceo, true);
          exigirEnCurso(ctx, clusterId);
          reiniciarTodos(ctx, List.of(clusterId));
          actualizarEstado(ctx);
          contextos.tocar(ctx.archivo(), actor);
          return respuestas.aConfiguracion(ctx);
        },
        "Cluster restablecido.");
  }

  /**
   * Todo el registro vuelve a la proyección en los tres balanceos y en una sola transacción:
   * rutas, operarios, lanzamientos, historial y tramos.
   */
  public ApiResponse<Void> restablecer(Long archivoId) {
    Long actor = ActorActual.id();
    Trazas.medir(
        log,
        "SimulacionCierreService.restablecer id=" + archivoId,
        () ->
            transacciones.<Void>ejecutar(
                () -> {
                  restablecerTodo(contextos.contexto(archivoId, Balanceo.LXV, true), actor);
                  return null;
                }));
    return ApiResponse.ok("Datos restablecidos.", null);
  }

  /**
   * Todo el registro vuelve a la proyección en una sola transacción y en los tres balanceos:
   * rutas a su chute y cluster originales, sin operarios, lanzamientos, historial ni tramos. La
   * simulación empieza de nuevo por el primer cluster.
   */
  private void restablecerTodo(Contexto ctx, Long actor) {
    Long archivoId = ctx.archivo().getId();
    // El chute y el cluster originales quedaron congelados al cargar el Excel, así
    // que basta un UPDATE masivo (sin reconstruir el historial movimiento a movimiento).
    rutaRepo.restaurarTodas(archivoId);
    for (Balanceo b : Balanceo.DIAS) {
      contextos.borrarOlas(ctx.en(b), ctx.parametrosDe(b).keySet());
    }
    // El historial de cada lanzamiento se borra con él (ON DELETE CASCADE); después, los manuales.
    lanzamientoRepo.borrarTodoPorArchivo(archivoId);
    historialRepo.borrarTodoPorArchivo(archivoId);
    Set<Long> clusterIds = new LinkedHashSet<>();
    ctx.parametros().values().forEach((porCluster) -> clusterIds.addAll(porCluster.keySet()));
    lotes.borrarGrupos(archivoId, clusterIds);
    // También el rango de chutes y la cantidad de operarios que cada ola había elegido
    // (si no, los modales los propondrían).
    ctx.parametros()
        .values()
        .forEach(
            (porCluster) ->
                porCluster
                    .values()
                    .forEach(
                        (p) -> {
                          p.setEstado(ParametroCluster.ESTADO_PENDIENTE);
                          p.setChuteDesdeId(null);
                          p.setChuteHastaId(null);
                          p.setOperariosOla(null);
                        }));
    actualizarEstado(ctx);
    contextos.tocar(ctx.archivo(), actor);
  }

  /**
   * Deshace el trabajo hecho mientras esos clusters estaban en curso, en los tres balanceos a la
   * vez: los movimientos de sus lanzamientos y los cambios a mano (mover o cambiar de cluster) con
   * ese cluster de trabajo, del último al primero (los ids del historial son una sola secuencia,
   * así que el orden es el real). Cada ruta vuelve exactamente al chute y cluster que tenía antes,
   * también las diarias. Ninguna ruta de un cluster cerrado se toca (mientras un cluster está en
   * curso, los anteriores están cerrados). Los clusters quedan PENDIENTE, sin operarios de ola y
   * sin tramos; conservan su rango para proponerlo la próxima vez.
   */
  private void reiniciarTodos(Contexto ctx, Collection<Long> clusterIds) {
    if (clusterIds.isEmpty()) {
      return;
    }
    Long archivoId = ctx.archivo().getId();
    Map<Long, Long> chutes = new LinkedHashMap<>();
    Map<Long, Long> clusters = new LinkedHashMap<>();
    for (CambioParaDeshacer cambio : historialRepo.trabajoParaDeshacerAmbos(archivoId, clusterIds)) {
      if (HistorialBalanceo.ACCION_CAMBIAR_CLUSTER.equals(cambio.getTipoAccion())) {
        if (cambio.getClusterOrigenId() != null) {
          clusters.put(cambio.getRutaId(), cambio.getClusterOrigenId());
        }
      } else if (cambio.getChuteOrigenId() != null) {
        chutes.put(cambio.getRutaId(), cambio.getChuteOrigenId());
      }
    }
    historialRepo.borrarManualesDeTrabajoAmbos(archivoId, clusterIds);
    lanzamientoRepo.borrarPorClusters(archivoId, clusterIds);
    for (Long clusterId : clusterIds) {
      for (Balanceo b : Balanceo.values()) {
        ParametroCluster parametro = ctx.parametro(b, clusterId);
        if (parametro != null) {
          parametro.setEstado(ParametroCluster.ESTADO_PENDIENTE);
        }
      }
    }
    lotes.moverRutas(chutes);
    lotes.cambiarClusters(clusters);
    for (Balanceo b : Balanceo.DIAS) {
      contextos.borrarOlas(ctx.en(b), clusterIds);
    }
    lotes.quitarTramos(archivoId, clusterIds);
  }

  /**
   * Guarda dónde está cada ruta, esté o no balanceada (también a medias o movida a mano): no pide
   * nada más que tener rutas en los clusters. Al cargarlo, cada cluster con rutas queda como ya
   * balanceado y solo pide operarios.
   */
  public ApiResponse<Void> guardarBalanceoRutas(Long id) {
    return contextos.escribir(
        log,"guardarBalanceoRutas id=" + id, () -> {
      var ctx = contextos.contexto(id, Balanceo.LXV, true);
      if (rutasPorFrecuencia(rutaRepo.cargaPorArchivo(id)).isEmpty()) {
        throw new ConflictoException(
            "Aún no hay rutas en los clusters: pásalas desde DATA antes de guardar el balanceo.");
      }
      lotes.guardarBalanceoRutas(id);
      contextos.tocar(ctx.archivo(), ActorActual.id());
      return null;
    }, "Balanceo de rutas guardado.");
  }

  public ApiResponse<Void> cargarBalanceoRutas(Long id) {
    return contextos.escribir(
        log,"cargarBalanceoRutas id=" + id, () -> {
      var archivo = bloquearParaBalanceoGuardado(id);
      if (!archivo.isBalanceoGuardado()) {
        throw new ConflictoException("Este archivo aún no tiene un balanceo de rutas guardado.");
      }
      lotes.clusterSinRestablecer(id).ifPresent(nombre -> {
        throw new ConflictoException("Restablece todos los clusters antes de cargar. "
            + nombre + " todavía tiene trabajo en curso o cerrado.");
      });
      lotes.cargarBalanceoRutas(id);
      var ctx = contextos.contexto(id, Balanceo.LXV, false);
      // Cada cluster con rutas debe quedar listo para operarios. Ante un fallo, la transacción
      // revierte la recuperación completa.
      validarBalanceoCargado(ctx);
      actualizarEstado(ctx);
      contextos.tocar(archivo, ActorActual.id());
      return null;
    }, "Balanceo de rutas cargado.");
  }

  private void validarBalanceoCargado(Contexto ctx) {
    var carga = rutasPorFrecuencia(rutaRepo.cargaPorArchivo(ctx.archivo().getId()));
    if (carga.isEmpty()) {
      throw new ConflictoException("El archivo no tiene rutas para asignar operarios.");
    }
    // Los clusters sin rutas (recién agregados o que devolvieron todas a DATA) no cuentan.
    var clusters = new LinkedHashSet<>(orden(ctx));
    clusters.addAll(carga.keySet());
    for (Long id : clusters) {
      String nombre = ctx.nombreCluster(id);
      long[] rutas = carga.get(id);
      if (rutas == null) {
        throw new ConflictoException(nombre + " no tiene rutas para asignar operarios.");
      }
      for (Balanceo b : List.of(Balanceo.DIA, Balanceo.LXV, Balanceo.MJS)) {
        var parametro = ctx.parametro(b, id);
        boolean requerido = b == Balanceo.DIA || rutas[b == Balanceo.LXV ? 1 : 2] > 0;
        if (parametro == null || (requerido && pendiente(parametro))) {
          throw new ConflictoException("El balanceo guardado quedó incompleto en " + nombre + " ("
              + b.etiqueta() + "). Guárdalo de nuevo.");
        }
      }
    }
  }

  private ArchivoExcel bloquearParaBalanceoGuardado(Long id) {
    return archivoRepo.bloquear(id).orElseThrow(() ->
        new RecursoNoEncontradoException("No existe el registro con id " + id + "."));
  }
}
