package oracle.simulacion.service;

import static oracle.simulacion.service.CalculoSimulacion.ceroSiNulo;
import static oracle.simulacion.service.CalculoSimulacion.diferenciaBultos;
import static oracle.simulacion.service.RangoChutes.exigirChutesParaGrupos;
import static oracle.simulacion.service.RangoChutes.gruposDe;
import static oracle.simulacion.service.RangoChutes.maximoPorFrecuencia;
import static oracle.simulacion.service.RegistroHistorial.movimiento;
import static oracle.simulacion.service.ReglasSimulacion.actualizarEstado;
import static oracle.simulacion.service.ReglasSimulacion.exigirEnCurso;
import static oracle.simulacion.service.ReglasSimulacion.grupo;
import static oracle.simulacion.service.ReglasSimulacion.ordenNatural;
import static oracle.simulacion.service.ReglasSimulacion.parametroCluster;
import static oracle.simulacion.service.ReglasSimulacion.pendiente;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.extern.slf4j.Slf4j;
import oracle.common.config.Transacciones;
import oracle.common.exception.ConflictoException;
import oracle.common.exception.SolicitudInvalidaException;
import oracle.common.response.ApiResponse;
import oracle.common.support.ActorActual;
import oracle.common.support.Trazas;
import oracle.simulacion.model.Balanceo;
import oracle.simulacion.model.HistorialBalanceo;
import oracle.simulacion.model.LanzamientoBalanceo;
import oracle.simulacion.model.ParametroCluster;
import oracle.simulacion.model.RutaProyeccion;
import oracle.simulacion.repository.GrupoGuardado;
import oracle.simulacion.repository.RutaProyeccionRepository;
import oracle.simulacion.repository.SimulacionLotesRepository;
import oracle.simulacion.request.BalanceoRequest;
import oracle.simulacion.request.FaseBalanceo;
import oracle.simulacion.response.BalanceoResponse;
import oracle.simulacion.response.TramoGrupoResponse;
import oracle.simulacion.response.VistaBalanceoResponse;
import oracle.simulacion.service.RegistroHistorial.Traslado;
import org.springframework.stereotype.Service;

/**
 * Balanceo de un cluster. Cada cluster (ola) se lanza por separado: paso 1 (rutas, aquí) y paso 2
 * (operarios de su ola, {@link AsignacionOperarios}). Es lo único que carga todas las rutas del
 * cluster, porque las mueve una a una.
 */
@Slf4j
@Service
public class SimulacionBalanceoService {

  private final RutaProyeccionRepository rutaRepo;
  private final SimulacionLotesRepository lotes;
  private final Transacciones transacciones;
  private final ContextoSimulacion contextos;
  private final CargaSimulacion cargas;
  private final RegistroHistorial registro;
  private final RespuestaConfiguracion respuestas;
  private final RangoChutes rangos;
  private final AsignacionOperarios asignacion;

  public SimulacionBalanceoService(
      RutaProyeccionRepository rutaRepo,
      SimulacionLotesRepository lotes,
      Transacciones transacciones,
      ContextoSimulacion contextos,
      CargaSimulacion cargas,
      RegistroHistorial registro,
      RespuestaConfiguracion respuestas,
      RangoChutes rangos,
      AsignacionOperarios asignacion) {
    this.rutaRepo = rutaRepo;
    this.lotes = lotes;
    this.transacciones = transacciones;
    this.contextos = contextos;
    this.cargas = cargas;
    this.registro = registro;
    this.respuestas = respuestas;
    this.rangos = rangos;
    this.asignacion = asignacion;
  }

  /**
   * Un paso de un cluster. RUTAS en Diarias: reparte las diarias y define el rango y los tramos
   * de los grupos (sin rango, el último elegido o, si nunca se eligió, los chutes que ya usa). RUTAS
   * en un día: reparte las rutas de ese día dentro del rango y los tramos de las diarias.
   * OPERARIOS: la misma cantidad para los dos días (sin cantidad, la última usada).
   */
  public ApiResponse<BalanceoResponse> balancear(
      Long archivoId,
      Balanceo balanceo,
      Long clusterId,
      FaseBalanceo fase,
      BalanceoRequest pedido) {
    Long actor = ActorActual.id();
    BalanceoResponse datos =
        Trazas.medir(
            log,
        "SimulacionBalanceoService.balancear id="
                + archivoId
                + " balanceo="
                + balanceo
                + " cluster="
                + clusterId
                + " fase="
                + fase,
            () ->
                transacciones.ejecutar(
                    () ->
                        fase == FaseBalanceo.RUTAS
                            ? balancearRutas(archivoId, balanceo, clusterId, pedido, actor)
                            : asignacion.operariosAmbos(
                                archivoId,
                                balanceo,
                                clusterId,
                                pedido == null ? null : pedido.operarios(),
                                actor)));
    return ApiResponse.ok(datos.mensaje(), datos);
  }

  /**
   * Paso 1 del cluster en curso en una frecuencia. Cada frecuencia se balancea sola y en orden
   * (Diarias primero; después L-X-V y M-J-S): solo mueve sus propias rutas y no mira las de las
   * otras, así que no chocan. Las diarias, ya balanceadas, quedan fijas en los dos días y se apilan
   * con sus rutas en el mismo chute.
   *
   * <p>Por dentro ({@link RepartoFrecuencia}), en orden: primero por grupos (chutes según sus bultos,
   * en chutes seguidos y nivelados), después el buff estratégico (columnas completas: el grupo con
   * más bultos al buff con su chute más cargado) y al final la verificación (sin chutes vacíos entre
   * los usados). Diarias elige el rango del cluster, solo mientras los dos días sigan pendientes;
   * los días lo heredan. Sin rango (un solo grupo), se nivela entre los chutes que ya usa. Invalida
   * los operarios del cluster.
   */
  private BalanceoResponse balancearRutas(
      Long archivoId, Balanceo balanceo, Long clusterId, BalanceoRequest pedido, Long actor) {
    Contexto ctx = contextos.contexto(archivoId, balanceo, true);
    ParametroCluster parametro = exigirEnCurso(ctx, clusterId);
    String nombre = ctx.nombreCluster(clusterId);
    ParametroCluster diarias = ctx.parametro(Balanceo.DIA, clusterId);
    if (balanceo == Balanceo.DIA) {
      for (Balanceo dia : Balanceo.DIAS) {
        if (!pendiente(ctx.parametro(dia, clusterId))) {
          throw new ConflictoException(
              nombre
                  + " ya tiene balanceado "
                  + dia.etiqueta()
                  + " sobre estas diarias: restablece el cluster para volver a balancearlas.");
        }
      }
    } else if (pendiente(diarias)) {
      throw new ConflictoException(
          "Primero balancea las diarias de " + nombre + ": ahí se elige el rango de chutes.");
    } else if (cargas.rutasPropias(archivoId, clusterId).get(balanceo) == 0) {
      // Sin rutas propias no hay nada que mover: el día no se balancea (no frena los operarios).
      throw new ConflictoException(
          nombre + " no tiene rutas " + balanceo.etiqueta() + ": no hay nada que balancear.");
    }
    // Las rutas que se dejaron a mano en un chute bloqueado (la franja) quedan donde están: el
    // balanceo no las mueve ni cuenta su carga para nivelar los demás chutes.
    List<RutaProyeccion> todasClusterConManuales =
        rutaRepo.findByArchivoIdAndClusterIdOrderByIdAsc(archivoId, clusterId);
    List<RutaProyeccion> todasCluster =
        todasClusterConManuales.stream()
            .filter((r) -> r.getChuteId() == null || !contextos.manual(ctx, r.getChuteId()))
            .toList();
    long fijasAMano =
        todasClusterConManuales.stream()
            .filter((r) -> balanceo.mueve(r.getFrecuencia()) && r.getChuteId() != null && contextos.manual(ctx, r.getChuteId()))
            .count();
    // Cada frecuencia es independiente: solo sus rutas. En un día, las diarias quedan donde están.
    List<RutaProyeccion> propias =
        todasCluster.stream().filter((r) -> balanceo.mueve(r.getFrecuencia())).toList();
    long diariasFijas =
        balanceo.esDia()
            ? todasCluster.stream().filter((r) -> Balanceo.diaria(r.getFrecuencia())).count()
            : 0;
    Set<Long> chutesBuff = rangos.chutesConBuff(ctx);
    // Rango del cluster: lo elige Diarias (recortado a lo que alguna frecuencia llena) y lo
    // heredan los días. rangoPedido es el que eligió el usuario, para contar lo recortado.
    List<Long> rangoPedido = null;
    List<Long> rangoCluster;
    if (balanceo.esDia()) {
      rangoCluster = rangos.rangoGuardado(ctx, diarias);
    } else {
      rangoPedido = rangos.rangoDeBalanceo(ctx, parametro, pedido);
      int gruposCluster = gruposDe(todasCluster).size();
      if (gruposCluster > 1 && rangoPedido == null) {
        throw new SolicitudInvalidaException(
            nombre
                + " tiene "
                + gruposCluster
                + " grupos: elige el chute inicial y el final del rango para repartirlos.");
      }
      if (rangoPedido != null) {
        exigirChutesParaGrupos(nombre, rangoPedido.size(), maximoPorFrecuencia(todasCluster, true));
      }
      rangoCluster =
          rangoPedido == null
              ? null
              : RepartoFrecuencia.rangoUsado(rangoPedido, chutesBuff, maximoPorFrecuencia(todasCluster, false));
    }
    List<Long> rango = rangoCluster != null ? rangoCluster : rangos.chutesQueUsan(ctx, propias);
    List<String> orden = ordenNatural(gruposDe(propias));
    exigirChutesParaGrupos(nombre, rango.size(), orden.size());
    // Volver a balancear un cluster ya balanceado reparte desde como está hoy; si ya tenía
    // operarios, su carga cambia y vuelve al paso 2.
    contextos.invalidarOperarios(ctx, List.of(clusterId));
    Integer dispersionAntes = dispersionPorChute(propias);
    RepartoFrecuencia.Plan plan =
        RepartoFrecuencia.planificar(
            rango,
            chutesBuff,
            orden,
            propias.stream()
                .map(
                    (r) ->
                        new RepartoFrecuencia.Ruta(
                            r.getId(), grupo(r), ceroSiNulo(r.getTotalBultos()), r.getChuteId()))
                .toList());
    Map<String, List<Long>> tramoDe = new HashMap<>();
    plan.tramos().forEach((t) -> tramoDe.put(t.grupo(), t.chutes()));
    Set<Long> usados = new HashSet<>(plan.usados());
    List<Traslado> nivelaciones = new ArrayList<>();
    Map<Long, Long> chutesNuevos = new LinkedHashMap<>();
    int fueraDelTramo = 0;
    for (RutaProyeccion ruta : propias) {
      Long origen = ruta.getChuteId();
      Long destino = plan.destino().get(ruta.getId());
      if (destino == null || destino.equals(origen)) {
        continue;
      }
      boolean venia =
          origen != null
              && (orden.size() > 1 ? tramoDe.get(grupo(ruta)).contains(origen) : usados.contains(origen));
      if (!venia) {
        fueraDelTramo++;
      }
      nivelaciones.add(new Traslado(ruta, origen, destino));
      ruta.setChuteId(destino);
      chutesNuevos.put(ruta.getId(), destino);
    }

    int movidas = nivelaciones.size();
    StringBuilder mensaje = new StringBuilder(nombre);
    if (rangoCluster != null) {
      mensaje
          .append(" (")
          .append(ctx.nombreChute(rangoCluster.getFirst()))
          .append(" → ")
          .append(ctx.nombreChute(rangoCluster.getLast()))
          .append(")");
    }
    mensaje.append(": ").append(movidas).append(" ruta(s) movida(s)");
    if (fueraDelTramo > 0) {
      mensaje
          .append(", ")
          .append(fueraDelTramo)
          .append(orden.size() > 1 ? " desde chutes fuera de su tramo" : " desde chutes fuera del rango");
    }
    mensaje.append(".");
    if (diariasFijas > 0) {
      mensaje.append(" ").append(diariasFijas).append(" ruta(s) diaria(s) ya fijas: no se movieron.");
    }
    if (fijasAMano > 0) {
      mensaje
          .append(" ")
          .append(fijasAMano)
          .append(" ruta(s) en chutes bloqueados: quedan donde las pusiste.");
    }
    boolean mayorDicho = false;
    for (Map.Entry<Long, String> buff : plan.buffs().entrySet()) {
      boolean esMayor = orden.size() > 1 && !mayorDicho && buff.getValue().equals(plan.mayor());
      mayorDicho |= esMayor;
      mensaje
          .append(" Buff ")
          .append(ctx.nombreChute(buff.getKey()))
          .append(": grupo ")
          .append(buff.getValue())
          .append(" (")
          .append(plan.carga().get(buff.getKey()).stripTrailingZeros().toPlainString())
          .append(" bultos")
          .append(esMayor ? "; el grupo con más bultos" : "")
          .append(").");
    }
    int libres = rango.size() - plan.usados().size();
    if (libres > 0 && !propias.isEmpty()) {
      mensaje
          .append(" ")
          .append(libres)
          .append(
              balanceo.esDia()
                  ? " chute(s) del rango quedan fuera de este día (sin rutas ni operarios)."
                  : " chute(s) del rango quedan sin diarias (los usan L-X-V y M-J-S).");
    }
    if (balanceo.esDia()) {
      mensaje.append(" Rango: el de las diarias; tramos propios de este día.");
    }
    if (plan.tramos().size() > 1) {
      mensaje.append(" Tramos de grupos: ");
      for (int i = 0; i < plan.tramos().size(); i++) {
        TramosGrupos.Tramo tramo = plan.tramos().get(i);
        mensaje
            .append(i == 0 ? "" : "; ")
            .append(tramo.grupo())
            .append(" ")
            .append(ctx.nombreChute(tramo.chutes().getFirst()));
        if (tramo.chutes().size() > 1) {
          mensaje.append(" → ").append(ctx.nombreChute(tramo.chutes().getLast()));
        }
        mensaje.append(" (").append(tramo.chutes().size()).append(" chute(s))");
      }
      mensaje.append(".");
    }
    if (rangoPedido != null && rangoCluster.size() < rangoPedido.size()) {
      mensaje
          .append(" Rango usado: ")
          .append(rangoCluster.size())
          .append(" de ")
          .append(rangoPedido.size())
          .append(" chutes; ninguna frecuencia tiene rutas para los demás.");
    }
    Integer dispersionDespues = dispersionPorChute(propias);
    if (dispersionAntes != null) {
      mensaje
          .append(" Diferencia de carga entre sus chutes: ")
          .append(dispersionAntes)
          .append(" % → ")
          .append(dispersionDespues == null ? 0 : dispersionDespues)
          .append(" %.");
    }
    if (plan.tope()) {
      mensaje.append(" Se alcanzó el máximo de movimientos por ejecución.");
    }

    // Las rutas se leyeron en solo lectura: los chutes nuevos se guardan en lote.
    lotes.moverRutas(chutesNuevos);
    if (rangoCluster != null) {
      parametro.setChuteDesdeId(rangoCluster.getFirst());
      parametro.setChuteHastaId(rangoCluster.getLast());
    }
    // Diarias guarda el tramo de cada grupo con diarias (los demás no tienen: se arman en cada
    // día) para mostrar dónde quedó y proponerlo la próxima vez.
    if (!balanceo.esDia()) {
      List<String> todos = ordenNatural(gruposDe(todasCluster));
      List<GrupoGuardado> guardar = new ArrayList<>();
      for (int i = 0; i < todos.size(); i++) {
        List<Long> chutes = tramoDe.get(todos.get(i));
        guardar.add(
            new GrupoGuardado(
                clusterId,
                todos.get(i),
                i + 1,
                chutes == null ? null : chutes.getFirst(),
                chutes == null ? null : chutes.getLast()));
      }
      lotes.guardarGrupos(archivoId, clusterId, guardar);
    }
    Instant momento = Instant.now();
    LanzamientoBalanceo lanzamiento =
        registro.lanzar(ctx, clusterId, FaseBalanceo.RUTAS, mensaje.toString(), actor, momento);
    lanzamiento.setRutas(nivelaciones.size());
    Long lanzamientoId = lanzamiento.getId();
    List<HistorialBalanceo> logs = new ArrayList<>();
    nivelaciones.forEach(
        (t) ->
            logs.add(
                movimiento(
                    archivoId,
                    lanzamientoId,
                    t,
                    HistorialBalanceo.MOTIVO_BALANCEO,
                    actor,
                    momento)));
    logs.forEach((l) -> l.setBalanceo(ctx.balanceo().name()));
    lotes.insertarHistorial(logs);
    parametro.setEstado(ParametroCluster.ESTADO_RUTAS);
    actualizarEstado(ctx);
    contextos.tocar(ctx.archivo(), actor);
    return new BalanceoResponse(
        clusterId,
        nombre,
        FaseBalanceo.RUTAS.name(),
        parametro.getEstado(),
        movidas,
        0,
        mensaje.toString(),
        respuestas.aConfiguracion(ctx));
  }

  public ApiResponse<VistaBalanceoResponse> vistaBalanceo(
      Long archivoId, Balanceo balanceo, Long clusterId, BalanceoRequest pedido) {
    return contextos.leer(
        log,
        "vista balanceo id=" + archivoId + " balanceo=" + balanceo + " cluster=" + clusterId,
        () -> {
          Contexto ctx = contextos.contexto(archivoId, balanceo, false);
          ParametroCluster parametro = parametroCluster(ctx, clusterId);
          String nombre = ctx.nombreCluster(clusterId);
          List<RutaProyeccion> todas = rutaRepo.findByArchivoIdAndClusterIdOrderByIdAsc(archivoId, clusterId);
          List<RutaProyeccion> propias =
              todas.stream().filter((r) -> balanceo.mueve(r.getFrecuencia())).toList();
          List<String> orden = ordenNatural(gruposDe(propias));
          Set<Long> chutesBuff = rangos.chutesConBuff(ctx);
          boolean heredado = balanceo.esDia();
          String aviso = null;
          List<Long> rango = null;
          List<Long> donde = null;
          try {
            if (heredado) {
              ParametroCluster diarias = ctx.parametro(Balanceo.DIA, clusterId);
              if (pendiente(diarias)) {
                aviso = "Primero balancea las diarias de " + nombre + ": ahí se elige el rango de chutes.";
              } else {
                rango = rangos.rangoGuardado(ctx, diarias);
                donde = rango;
              }
            } else {
              rango = rangos.rangoDeBalanceo(ctx, parametro, pedido);
              int gruposCluster = gruposDe(todas).size();
              if (rango == null && gruposCluster > 1) {
                aviso = "Elige el chute inicial y el final del rango para repartir sus " + gruposCluster + " grupos.";
              } else if (rango != null) {
                exigirChutesParaGrupos(nombre, rango.size(), maximoPorFrecuencia(todas, true));
                donde = RepartoFrecuencia.rangoUsado(rango, chutesBuff, maximoPorFrecuencia(todas, false));
              }
            }
            if (aviso == null && donde != null) {
              exigirChutesParaGrupos(nombre, donde.size(), orden.size());
            }
          } catch (SolicitudInvalidaException error) {
            aviso = error.getMessage();
          }
          Map<String, List<RutaProyeccion>> porGrupo = new LinkedHashMap<>();
          propias.forEach((r) -> porGrupo.computeIfAbsent(grupo(r), (g) -> new ArrayList<>()).add(r));
          List<TramoGrupoResponse> respuesta = new ArrayList<>();
          int sinUsar = 0;
          String usadoDesde = null;
          String usadoHasta = null;
          if (aviso == null && donde != null && !orden.isEmpty()) {
            RepartoFrecuencia.Plan plan =
                RepartoFrecuencia.planificar(
                    donde,
                    chutesBuff,
                    orden,
                    propias.stream()
                        .map(
                            (r) ->
                                new RepartoFrecuencia.Ruta(
                                    r.getId(), grupo(r), ceroSiNulo(r.getTotalBultos()), r.getChuteId()))
                        .toList());
            for (TramosGrupos.Tramo t : plan.tramos()) {
              Set<Long> dentro = new HashSet<>(t.chutes());
              long fuera = porGrupo.get(t.grupo()).stream().filter((r) -> !dentro.contains(r.getChuteId())).count();
              respuesta.add(
                  new TramoGrupoResponse(
                      t.grupo(),
                      t.prioridad(),
                      t.rutas(),
                      t.bultos(),
                      t.chutes().size(),
                      t.chutes().getFirst(),
                      ctx.nombreChute(t.chutes().getFirst()),
                      t.chutes().getLast(),
                      ctx.nombreChute(t.chutes().getLast()),
                      fuera));
            }
            // Diarias: chutes que ninguna frecuencia llena (el rango se recorta). Un día: los que
            // ese día deja fuera.
            List<Long> usados = heredado ? plan.usados() : donde;
            sinUsar = rango.size() - usados.size();
            if (!usados.isEmpty()) {
              usadoDesde = ctx.nombreChute(usados.getFirst());
              usadoHasta = ctx.nombreChute(usados.getLast());
            }
          } else {
            for (String g : orden) {
              List<RutaProyeccion> suyas = porGrupo.get(g);
              respuesta.add(
                  new TramoGrupoResponse(
                      g,
                      respuesta.size() + 1,
                      suyas.size(),
                      suyas.stream().map((r) -> ceroSiNulo(r.getTotalBultos())).reduce(BigDecimal.ZERO, BigDecimal::add),
                      0,
                      null,
                      null,
                      null,
                      null,
                      0));
            }
          }
          return new VistaBalanceoResponse(
              clusterId,
              nombre,
              rango == null ? null : rango.size(),
              sinUsar,
              aviso,
              respuesta,
              heredado ? Balanceo.DIA.name() : null,
              usadoDesde,
              usadoHasta);
        },
        "Vista previa del balanceo.");
  }

  /** Diferencia de carga entre los chutes de esas rutas (todas de un cluster), en %. */
  private static Integer dispersionPorChute(List<RutaProyeccion> rutas) {
    Map<Long, BigDecimal> porChute = new HashMap<>();
    rutas.forEach(
        (r) ->
            porChute.merge(
                r.getChuteId(),
                r.getTotalBultos() == null ? BigDecimal.ZERO : r.getTotalBultos(),
                BigDecimal::add));
    return diferenciaBultos(porChute.values());
  }
}
