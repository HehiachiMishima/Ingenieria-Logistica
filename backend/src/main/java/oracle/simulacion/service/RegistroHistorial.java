package oracle.simulacion.service;

import java.time.Instant;
import oracle.simulacion.model.HistorialBalanceo;
import oracle.simulacion.model.LanzamientoBalanceo;
import oracle.simulacion.model.RutaProyeccion;
import oracle.simulacion.repository.LanzamientoBalanceoRepository;
import oracle.simulacion.request.FaseBalanceo;
import org.springframework.stereotype.Component;

/** Filas del historial: lanzamientos, rutas movidas y operarios asignados. */
@Component
class RegistroHistorial {

  private final LanzamientoBalanceoRepository lanzamientoRepo;

  RegistroHistorial(LanzamientoBalanceoRepository lanzamientoRepo) {
    this.lanzamientoRepo = lanzamientoRepo;
  }

  /** Registra un lanzamiento con su resultado y devuelve su id para enlazar el historial. */
  LanzamientoBalanceo lanzar(
      Contexto ctx,
      Long clusterId,
      FaseBalanceo fase,
      String mensaje,
      Long actor,
      Instant momento) {
    LanzamientoBalanceo lanzamiento = new LanzamientoBalanceo();
    lanzamiento.setArchivoId(ctx.archivo().getId());
    lanzamiento.setBalanceo(ctx.balanceo().name());
    lanzamiento.setClusterId(clusterId);
    lanzamiento.setFase(fase.name());
    lanzamiento.setMensaje(mensaje.length() > 1000 ? mensaje.substring(0, 1000) : mensaje);
    lanzamiento.setCreadoPor(actor);
    lanzamiento.setCreadoEn(momento);
    return lanzamientoRepo.save(lanzamiento);
  }

  /** Ruta movida; lanzamientoId null = movimiento manual. */
  static HistorialBalanceo movimiento(
      Long archivoId,
      Long lanzamientoId,
      Traslado traslado,
      String motivo,
      Long actor,
      Instant momento) {
    HistorialBalanceo log =
        nuevoLog(archivoId, HistorialBalanceo.ACCION_MOVER_RUTA, motivo, actor, momento);
    log.setLanzamientoId(lanzamientoId);
    log.setRutaId(traslado.ruta().getId());
    log.setChuteOrigenId(traslado.origen());
    log.setChuteDestinoId(traslado.destino());
    return log;
  }

  /** Operarios del chute en la ola antes y después de la asignación del paso 2. */
  static HistorialBalanceo asignados(
      Long archivoId,
      Long lanzamientoId,
      Long chuteId,
      int antes,
      int despues,
      Long actor,
      Instant momento) {
    HistorialBalanceo log =
        nuevoLog(
            archivoId,
            HistorialBalanceo.ACCION_ASIGNAR_OPERARIOS,
            HistorialBalanceo.MOTIVO_BALANCEO,
            actor,
            momento);
    log.setLanzamientoId(lanzamientoId);
    log.setChuteModificadoId(chuteId);
    log.setOperariosOrigen(antes);
    log.setOperariosDestino(despues);
    return log;
  }

  static HistorialBalanceo nuevoLog(
      Long archivoId, String accion, String motivo, Long actor, Instant momento) {
    HistorialBalanceo log = new HistorialBalanceo();
    log.setArchivoId(archivoId);
    log.setTipoAccion(accion);
    log.setMotivo(motivo);
    log.setCreadoPor(actor);
    log.setCreadoEn(momento);
    return log;
  }

  /** Ruta que el balanceo cambió de chute y el chute del que salió. */
  record Traslado(RutaProyeccion ruta, Long origen, Long destino) {}
}
