package oracle.simulacion.service;

import static oracle.simulacion.service.RegistroHistorial.movimiento;
import static oracle.simulacion.service.RegistroHistorial.nuevoLog;
import static oracle.simulacion.service.ReglasSimulacion.balanceosDe;
import static oracle.simulacion.service.ReglasSimulacion.enCurso;
import static oracle.simulacion.service.ReglasSimulacion.etiquetaChute;
import static oracle.simulacion.service.ReglasSimulacion.exigirAbiertoEn;
import static oracle.simulacion.service.ReglasSimulacion.exigirOrdenAlLlenar;
import static oracle.simulacion.service.ReglasSimulacion.visible;

import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.extern.slf4j.Slf4j;
import oracle.common.exception.ConflictoException;
import oracle.common.exception.RecursoNoEncontradoException;
import oracle.common.exception.SolicitudInvalidaException;
import oracle.common.response.ApiResponse;
import oracle.common.support.ActorActual;
import oracle.simulacion.model.Balanceo;
import oracle.simulacion.model.Chute;
import oracle.simulacion.model.HistorialBalanceo;
import oracle.simulacion.model.NombresSimulacion;
import oracle.simulacion.model.RutaProyeccion;
import oracle.simulacion.repository.HistorialBalanceoRepository;
import oracle.simulacion.repository.RutaProyeccionRepository;
import oracle.simulacion.request.CambiarClusterRequest;
import oracle.simulacion.request.MoverRutaRequest;
import oracle.simulacion.request.MoverRutasRequest;
import oracle.simulacion.response.ConfiguracionSimulacionResponse;
import oracle.simulacion.service.RegistroHistorial.Traslado;
import org.springframework.stereotype.Service;

/** Cambios a mano: mover rutas de chute y pasarlas de cluster. */
@Slf4j
@Service
public class SimulacionMovimientoService {

  private final RutaProyeccionRepository rutaRepo;
  private final HistorialBalanceoRepository historialRepo;
  private final ContextoSimulacion contextos;
  private final RespuestaConfiguracion respuestas;

  public SimulacionMovimientoService(
      RutaProyeccionRepository rutaRepo,
      HistorialBalanceoRepository historialRepo,
      ContextoSimulacion contextos,
      RespuestaConfiguracion respuestas) {
    this.rutaRepo = rutaRepo;
    this.historialRepo = historialRepo;
    this.contextos = contextos;
    this.respuestas = respuestas;
  }

  /**
   * Mueve a mano una ruta que se ve en el balanceo. A mano todo se puede mover, también las
   * diarias fijas; como una diaria tiene un solo chute, moverla la cambia en los dos días. El
   * cambio queda en el historial de su dueño (Diarias, para una diaria) y los días donde aparece
   * vuelven al paso de operarios.
   */
  public ApiResponse<ConfiguracionSimulacionResponse> mover(
      Long archivoId, Balanceo balanceo, Long rutaId, MoverRutaRequest req) {
    Long actor = ActorActual.id();
    return contextos.escribir(
        log,
        "mover archivo=" + archivoId + " balanceo=" + balanceo + " ruta=" + rutaId,
        () -> {
          Contexto ctx = contextos.contexto(archivoId, balanceo, true);
          RutaProyeccion ruta = rutaDelBalanceo(ctx, rutaId);
          List<Balanceo> afectados = balanceosDe(ruta);
          if (!ctx.parametrosChute().containsKey(req.chuteId())) {
            throw new SolicitudInvalidaException(
                "El chute " + req.chuteId() + " no pertenece al registro.");
          }
          contextos.exigirNoBloqueado(ctx, req.chuteId());
          exigirAbiertoEn(ctx, afectados, ruta.getClusterId(), "mover sus rutas");
          if (ruta.getChuteId().equals(req.chuteId())) {
            throw new ConflictoException(
                "La ruta ya pertenece al chute " + ctx.nombreChute(req.chuteId()) + ".");
          }
          Long origen = ruta.getChuteId();
          ruta.setChuteId(req.chuteId());
          HistorialBalanceo manual =
              movimiento(
                  archivoId,
                  null,
                  new Traslado(ruta, origen, req.chuteId()),
                  HistorialBalanceo.MOTIVO_MANUAL,
                  actor,
                  Instant.now());
          manual.setBalanceo(Balanceo.deRuta(ruta.getFrecuencia()).name());
          // Trabajo del cluster en curso: restablecerlo (o reabrir uno anterior) lo deshace.
          manual.setClusterTrabajoId(enCurso(ctx));
          historialRepo.save(manual);
          // Mover una ruta cambia la carga sobre la que se asignaron los operarios de su ola:
          // ese cluster vuelve al paso de operarios en cada día donde aparece la ruta.
          contextos.invalidarOperariosEn(ctx, afectados, List.of(ruta.getClusterId()));
          contextos.tocar(ctx.archivo(), actor);
          return respuestas.aConfiguracion(ctx);
        },
        "Ruta movida.");
  }

  /**
   * Mueve varias rutas a una misma celda (cluster y chute) en una sola transacción, con las reglas
   * de mover y cambiar de cluster una por una: si una no puede, no se mueve ninguna y el mensaje
   * dice cuál y por qué. Cada ruta deja su historial en su dueño (Diarias, para una diaria) y los
   * operarios se invalidan solo en los días y clusters que cambiaron. La respuesta es la
   * configuración del balanceo indicado.
   */
  public ApiResponse<ConfiguracionSimulacionResponse> moverVarias(
      Long archivoId, Balanceo balanceo, MoverRutasRequest req) {
    Long actor = ActorActual.id();
    List<Long> ids = req.rutaIds().stream().distinct().toList();
    return contextos.escribir(
        log,
        "mover varias archivo=" + archivoId + " balanceo=" + balanceo + " rutas=" + ids.size(),
        () -> {
          Contexto ctx = contextos.contexto(archivoId, balanceo, true);
          Long clusterDestino = req.clusterId();
          Long chuteDestino = req.chuteId();
          if (!ctx.parametrosCluster().containsKey(clusterDestino)) {
            throw new SolicitudInvalidaException(
                "El cluster " + clusterDestino + " no pertenece al registro.");
          }
          if (!ctx.parametrosChute().containsKey(chuteDestino)) {
            throw new SolicitudInvalidaException(
                "El chute " + chuteDestino + " no pertenece al registro.");
          }
          exigirOrdenAlLlenar(ctx, clusterDestino);
          Map<Long, RutaProyeccion> porId = new HashMap<>();
          for (RutaProyeccion ruta : rutaRepo.findByArchivoIdAndIdIn(archivoId, ids)) {
            porId.put(ruta.getId(), ruta);
          }
          List<RutaProyeccion> cambian = new ArrayList<>();
          Map<Long, Integer> salenDe = new HashMap<>();
          for (Long id : ids) {
            RutaProyeccion ruta = porId.get(id);
            if (ruta == null) {
              throw new RecursoNoEncontradoException("No existe la ruta " + id + ".");
            }
            if (ruta.getClusterId() == null) {
              throw new ConflictoException(
                  "La ruta " + ruta.getCodigoRuta() + " está en DATA: arrástrala desde DATA a un cluster.");
            }
            boolean otroCluster = !ruta.getClusterId().equals(clusterDestino);
            boolean otroChute = !ruta.getChuteId().equals(chuteDestino);
            if (!otroCluster && !otroChute) {
              continue;
            }
            List<Balanceo> afectados = balanceosDe(ruta);
            String accion = otroCluster ? "cambiar rutas de cluster" : "mover sus rutas";
            try {
              exigirAbiertoEn(ctx, afectados, ruta.getClusterId(), accion);
              if (otroCluster) {
                exigirAbiertoEn(ctx, afectados, clusterDestino, accion);
              }
              if (otroChute) {
                contextos.exigirNoBloqueado(ctx, chuteDestino);
              }
            } catch (ConflictoException e) {
              throw new ConflictoException("Ruta " + ruta.getCodigoRuta() + ": " + e.getMessage());
            }
            if (otroCluster) {
              salenDe.merge(ruta.getClusterId(), 1, Integer::sum);
            }
            cambian.add(ruta);
          }
          if (cambian.isEmpty()) {
            throw new ConflictoException(
                "Las rutas ya están en "
                    + ctx.nombreCluster(clusterDestino)
                    + " · "
                    + etiquetaChute(ctx, chuteDestino)
                    + ".");
          }
          // Un cluster no puede quedarse sin rutas: las que salen no pueden ser todas las suyas.
          for (Map.Entry<Long, Integer> sale : salenDe.entrySet()) {
            if (rutaRepo.countByArchivoIdAndClusterId(archivoId, sale.getKey()) <= sale.getValue()) {
              throw new ConflictoException(
                  "Se llevarían todas las rutas de "
                      + ctx.nombreCluster(sale.getKey())
                      + ": un cluster no puede quedarse sin rutas.");
            }
          }
          Long trabajo = enCurso(ctx);
          Map<Balanceo, Set<Long>> invalidar = new EnumMap<>(Balanceo.class);
          for (RutaProyeccion ruta : cambian) {
            String dueno = Balanceo.deRuta(ruta.getFrecuencia()).name();
            Long clusterAntes = ruta.getClusterId();
            Long chuteAntes = ruta.getChuteId();
            if (!clusterAntes.equals(clusterDestino)) {
              ruta.setClusterId(clusterDestino);
              HistorialBalanceo log =
                  nuevoLog(
                      archivoId,
                      HistorialBalanceo.ACCION_CAMBIAR_CLUSTER,
                      HistorialBalanceo.MOTIVO_MANUAL,
                      actor,
                      Instant.now());
              log.setRutaId(ruta.getId());
              log.setChuteOrigenId(chuteAntes);
              log.setChuteDestinoId(chuteAntes);
              log.setClusterOrigenId(clusterAntes);
              log.setClusterDestinoId(clusterDestino);
              log.setBalanceo(dueno);
              log.setClusterTrabajoId(trabajo);
              historialRepo.save(log);
            }
            if (!chuteAntes.equals(chuteDestino)) {
              // Como al cambiar una sola: primero el cluster y después el chute, así deshacer
              // devuelve primero el chute.
              ruta.setChuteId(chuteDestino);
              HistorialBalanceo movimiento =
                  movimiento(
                      archivoId,
                      null,
                      new Traslado(ruta, chuteAntes, chuteDestino),
                      HistorialBalanceo.MOTIVO_MANUAL,
                      actor,
                      Instant.now());
              movimiento.setBalanceo(dueno);
              movimiento.setClusterTrabajoId(trabajo);
              historialRepo.save(movimiento);
            }
            for (Balanceo b : balanceosDe(ruta)) {
              Set<Long> clusters = invalidar.computeIfAbsent(b, (k) -> new HashSet<>());
              clusters.add(clusterAntes);
              clusters.add(clusterDestino);
            }
          }
          // Cada día vuelve al paso de operarios solo en los clusters cuya carga cambió.
          invalidar.forEach((b, clusters) -> contextos.invalidarOperariosEn(ctx, List.of(b), clusters));
          contextos.tocar(ctx.archivo(), actor);
          return respuestas.aConfiguracion(ctx);
        },
        "Rutas movidas.");
  }

  /** Igual, desde un balanceo: una ruta diaria cambia de cluster en los dos días. */
  public ApiResponse<ConfiguracionSimulacionResponse> cambiarCluster(
      Long archivoId, Balanceo balanceo, Long rutaId, CambiarClusterRequest req) {
    Long actor = ActorActual.id();
    return contextos.escribir(
        log,
        "cambiar cluster archivo=" + archivoId + " balanceo=" + balanceo + " ruta=" + rutaId,
        () -> {
          Contexto ctx = contextos.contexto(archivoId, balanceo, true);
          RutaProyeccion ruta = rutaDelBalanceo(ctx, rutaId);
          List<Balanceo> afectados = balanceosDe(ruta);
          Long origen = ruta.getClusterId();
          Long destino = req.clusterId();
          if (!ctx.parametrosCluster().containsKey(destino)) {
            throw new SolicitudInvalidaException(
                "El cluster " + destino + " no pertenece al registro.");
          }
          if (destino.equals(origen)) {
            throw new ConflictoException(
                "La ruta " + ruta.getCodigoRuta() + " ya pertenece a " + ctx.nombreCluster(origen) + ".");
          }
          exigirAbiertoEn(ctx, afectados, origen, "cambiar rutas de cluster");
          exigirAbiertoEn(ctx, afectados, destino, "cambiar rutas de cluster");
          exigirOrdenAlLlenar(ctx, destino);
          if (!rutaRepo.existsByArchivoIdAndClusterIdAndIdNot(archivoId, origen, rutaId)) {
            throw new ConflictoException(
                "La ruta "
                    + ruta.getCodigoRuta()
                    + " es la única de "
                    + ctx.nombreCluster(origen)
                    + ": un cluster no puede quedarse sin rutas.");
          }
          // Chute final: el de la petición (cambio de cluster y de chute en un solo
          // paso, sin estado intermedio) o el suyo.
          Long chuteAntes = ruta.getChuteId();
          Long chuteFinal = req.chuteId() == null ? chuteAntes : req.chuteId();
          if (!ctx.parametrosChute().containsKey(chuteFinal)) {
            throw new SolicitudInvalidaException(
                "El chute " + chuteFinal + " no pertenece al registro.");
          }
          if (!chuteFinal.equals(chuteAntes)) {
            // Quedarse donde está se permite (registros anteriores al bloqueo);
            // llevarla a un chute bloqueado, no.
            contextos.exigirNoBloqueado(ctx, chuteFinal);
          }
          String dueno = Balanceo.deRuta(ruta.getFrecuencia()).name();
          ruta.setClusterId(destino);
          HistorialBalanceo log =
              nuevoLog(
                  archivoId,
                  HistorialBalanceo.ACCION_CAMBIAR_CLUSTER,
                  HistorialBalanceo.MOTIVO_MANUAL,
                  actor,
                  Instant.now());
          log.setRutaId(rutaId);
          log.setChuteOrigenId(ruta.getChuteId());
          log.setChuteDestinoId(ruta.getChuteId());
          log.setClusterOrigenId(origen);
          log.setClusterDestinoId(destino);
          log.setBalanceo(dueno);
          log.setClusterTrabajoId(enCurso(ctx));
          historialRepo.save(log);
          if (!chuteFinal.equals(chuteAntes)) {
            // El cambio de chute va después en el historial: deshacerlo devuelve
            // primero el chute y luego el cluster.
            ruta.setChuteId(chuteFinal);
            HistorialBalanceo movimiento =
                movimiento(
                    archivoId,
                    null,
                    new Traslado(ruta, chuteAntes, chuteFinal),
                    HistorialBalanceo.MOTIVO_MANUAL,
                    actor,
                    Instant.now());
            movimiento.setBalanceo(dueno);
            movimiento.setClusterTrabajoId(enCurso(ctx));
            historialRepo.save(movimiento);
          }
          // Cambia la carga de los dos clusters: si ya tenían operarios, vuelven al paso 2.
          contextos.invalidarOperariosEn(ctx, afectados, List.of(origen, destino));
          contextos.tocar(ctx.archivo(), actor);
          return respuestas.aConfiguracion(ctx);
        },
        "Ruta cambiada de cluster.");
  }

  /** La ruta existe y aparece en el balanceo del contexto. */
  private RutaProyeccion rutaDelBalanceo(Contexto ctx, Long rutaId) {
    RutaProyeccion ruta =
        rutaRepo
            .findByIdAndArchivoId(rutaId, ctx.archivo().getId())
            .orElseThrow(() -> new RecursoNoEncontradoException("No existe la ruta " + rutaId + "."));
    if (ruta.getClusterId() == null) {
      throw new ConflictoException(
          "La ruta " + ruta.getCodigoRuta() + " está en DATA: arrástrala desde DATA a un cluster.");
    }
    if (!visible(ctx, ruta.getFrecuencia())) {
      String dias =
          ruta.getDias() != null && !ruta.getDias().isBlank()
              ? ruta.getDias()
              : NombresSimulacion.textoFrecuencia(ruta.getFrecuencia());
      throw new ConflictoException(
          "La ruta "
              + ruta.getCodigoRuta()
              + " es de "
              + dias
              + ": no aparece en "
              + ctx.balanceo().etiqueta()
              + ".");
    }
    return ruta;
  }
}
