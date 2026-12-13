package oracle.simulacion.service;

import static oracle.simulacion.service.CalculoSimulacion.SIN_OPERARIOS;
import static oracle.simulacion.service.CalculoSimulacion.TOLERANCIA;
import static oracle.simulacion.service.CalculoSimulacion.anulable;
import static oracle.simulacion.service.CalculoSimulacion.cod;
import static oracle.simulacion.service.CalculoSimulacion.estadistica;
import static oracle.simulacion.service.CalculoSimulacion.horas;
import static oracle.simulacion.service.CalculoSimulacion.limites;
import static oracle.simulacion.service.CalculoSimulacion.operariosBase;
import static oracle.simulacion.service.CalculoSimulacion.operariosDeOla;
import static oracle.simulacion.service.CalculoSimulacion.operariosMaximos;
import static oracle.simulacion.service.CalculoSimulacion.sinOperarios;
import static oracle.simulacion.service.ReglasSimulacion.ORDEN_NATURAL;
import static oracle.simulacion.service.ReglasSimulacion.anterior;
import static oracle.simulacion.service.ReglasSimulacion.orden;
import static oracle.simulacion.service.ReglasSimulacion.parametroCluster;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.ToIntFunction;
import lombok.extern.slf4j.Slf4j;
import oracle.common.response.ApiResponse;
import oracle.simulacion.model.Balanceo;
import oracle.simulacion.model.OperarioOla;
import oracle.simulacion.model.ParametroCluster;
import oracle.simulacion.model.SimulacionConfig;
import oracle.simulacion.repository.CambioClusterRutas;
import oracle.simulacion.repository.CargaRutas;
import oracle.simulacion.repository.MovimientoRutas;
import oracle.simulacion.response.CambioClusterResponse;
import oracle.simulacion.response.ChuteComparativoResponse;
import oracle.simulacion.response.ClusterComparativoResponse;
import oracle.simulacion.response.DashboardSimulacionResponse;
import oracle.simulacion.response.DotacionChuteResponse;
import oracle.simulacion.response.FlujoChuteResponse;
import oracle.simulacion.response.FlujoOperariosResponse;
import oracle.simulacion.response.MovimientoChuteResponse;
import oracle.simulacion.response.OlaSimulacionResponse;
import oracle.simulacion.response.SimulacionKpisResponse;
import oracle.simulacion.service.CalculoSimulacion.Estadistica;
import org.springframework.stereotype.Service;

/** Dashboard comparativo: la simulación contra la distribución original. Solo lee. */
@Slf4j
@Service
public class SimulacionDashboardService {

  private final ContextoSimulacion contextos;
  private final CargaSimulacion cargas;

  public SimulacionDashboardService(ContextoSimulacion contextos, CargaSimulacion cargas) {
    this.contextos = contextos;
    this.cargas = cargas;
  }

  public ApiResponse<DashboardSimulacionResponse> dashboard(
      Long archivoId, Balanceo balanceo, Long clusterId) {
    return contextos.leer(
        log,
        "dashboard id=" + archivoId + " balanceo=" + balanceo + " cluster=" + clusterId,
        () ->
            contextos.cacheado(
                archivoId,
                balanceo,
                "dashboard:" + clusterId,
                (ctx) -> {
                  if (clusterId != null) {
                    parametroCluster(ctx, clusterId);
                  }
                  return calcularDashboard(ctx, clusterId);
                }),
        "Dashboard de simulación.");
  }

  /**
   * Comparativo antes vs. después sobre la carga agregada por (cluster,
   * chute). La carga de antes sale del chute congelado al cargar el Excel
   * ({@code chute_original_id}). Los operarios de después son los asignados a
   * cada ola; una ola con solo sus rutas repartidas aún no tiene.
   * Con clusterId solo cuenta ese cluster, y el «antes» de sus tiempos es su
   * carga ya balanceada con los operarios que recibe de la ola anterior (si
   * nadie se moviera), junto con el paso de gente desde esa ola. Sin él, el
   * resumen del registro completo con el flujo entre todas las olas.
   */
  private DashboardSimulacionResponse calcularDashboard(Contexto ctx, Long clusterId) {
    Long archivoId = ctx.archivo().getId();
    BigDecimal velocidad = ctx.config().getVelocidadBase();
    if (velocidad == null || velocidad.signum() <= 0) {
      velocidad = SimulacionConfig.VELOCIDAD_INICIAL;
    }

    List<CargaRutas> filasActuales = cargas.cargaVisible(ctx);
    Map<Par, Estadistica> cargaActual = new HashMap<>();
    for (CargaRutas fila : filasActuales) {
      if (clusterId == null || clusterId.equals(fila.getClusterId())) {
        cargaActual.put(new Par(fila.getClusterId(), fila.getChuteId()), estadistica(fila));
      }
    }
    List<CargaRutas> filasOriginales = cargas.cargaOriginalVisible(ctx);
    Map<Par, Estadistica> cargaOriginal = new HashMap<>();
    for (CargaRutas fila : filasOriginales) {
      if (fila.getChuteId() != null
          && (clusterId == null || clusterId.equals(fila.getClusterId()))) {
        cargaOriginal.put(new Par(fila.getClusterId(), fila.getChuteId()), estadistica(fila));
      }
    }

    Map<Long, Integer> salieron = new HashMap<>();
    Map<Long, Integer> llegaron = new HashMap<>();
    int rutasMovidas = 0;
    List<MovimientoChuteResponse> movimientos = new ArrayList<>();
    for (MovimientoRutas movimiento : cargas.movimientosVisibles(ctx, clusterId)) {
      int rutas = Math.toIntExact(movimiento.getRutas());
      salieron.merge(movimiento.getOrigen(), rutas, Integer::sum);
      llegaron.merge(movimiento.getDestino(), rutas, Integer::sum);
      rutasMovidas += rutas;
      movimientos.add(
          new MovimientoChuteResponse(movimiento.getOrigen(), movimiento.getDestino(), rutas));
    }

    // Rutas que cambiaron de cluster (original → actual). En la vista de un
    // cluster, solo las que entraron o salieron de él.
    Map<Long, Integer> entraron = new HashMap<>();
    Map<Long, Integer> salieronCluster = new HashMap<>();
    List<CambioClusterResponse> cambiosCluster = new ArrayList<>();
    for (CambioClusterRutas cambio : cargas.cambiosClusterVisibles(ctx)) {
      if (clusterId != null
          && !clusterId.equals(cambio.getOrigen())
          && !clusterId.equals(cambio.getDestino())) {
        continue;
      }
      int rutas = Math.toIntExact(cambio.getRutas());
      salieronCluster.merge(cambio.getOrigen(), rutas, Integer::sum);
      entraron.merge(cambio.getDestino(), rutas, Integer::sum);
      cambiosCluster.add(
          new CambioClusterResponse(
              cambio.getOrigen(),
              ctx.nombreCluster(cambio.getOrigen()),
              cambio.getDestino(),
              ctx.nombreCluster(cambio.getDestino()),
              rutas,
              cambio.getBultos(),
              cambio.getUnidades(),
              cambio.getLineas(),
              (int) Math.min(Integer.MAX_VALUE, cod(cambio.getCod()))));
    }
    cambiosCluster.sort(
        Comparator.comparing(CambioClusterResponse::origen, ORDEN_NATURAL)
            .thenComparing(CambioClusterResponse::destino, ORDEN_NATURAL));

    Long previo = clusterId == null ? null : anterior(ctx, clusterId);
    Map<Long, Integer> heredados = previo == null ? Map.of() : operariosDeOla(ctx, previo);
    ToIntFunction<Par> operariosHeredados = (par) -> heredados.getOrDefault(par.chuteId(), 0);
    ToIntFunction<Par> operariosActuales =
        (par) -> operariosOla(ctx, par.clusterId(), par.chuteId());
    Metricas actual = Metricas.de(cargaActual, operariosActuales, velocidad);
    // Totales de antes (carga del Excel) y tiempos de antes: rutas ya
    // balanceadas con el equipo tal como llega de la ola anterior.
    Metricas original = Metricas.de(cargaOriginal, operariosHeredados, velocidad);
    Metricas sinMoverGente = Metricas.de(cargaActual, operariosHeredados, velocidad);
    BigDecimal tiempoOriginal = sinMoverGente.tiempoTotal();
    BigDecimal tiempoBalanceado = actual.tiempoTotal();
    Map<Long, BigDecimal> limites = limites(ctx);

    Set<Long> clusterIds = new LinkedHashSet<>(actual.porCluster().keySet());
    clusterIds.addAll(original.porCluster().keySet());
    List<ClusterComparativoResponse> clusters =
        clusterIds.stream()
            .sorted(Comparator.comparing(ctx::nombreCluster, ORDEN_NATURAL))
            .map(
                (id) -> {
                  Estadistica antes = original.porCluster().getOrDefault(id, Estadistica.VACIA);
                  Estadistica despues = actual.porCluster().getOrDefault(id, Estadistica.VACIA);
                  BigDecimal limite = limites.getOrDefault(id, BigDecimal.ZERO);
                  BigDecimal tiempo = actual.tiempoCluster(id);
                  return new ClusterComparativoResponse(
                      id,
                      ctx.nombreCluster(id),
                      anulable(sinMoverGente.tiempoCluster(id)),
                      anulable(tiempo),
                      limite,
                      limite.signum() > 0
                          && (sinOperarios(tiempo)
                              || tiempo.compareTo(limite.add(TOLERANCIA)) > 0),
                      Math.toIntExact(antes.rutas()),
                      Math.toIntExact(despues.rutas()),
                      entraron.getOrDefault(id, 0),
                      salieronCluster.getOrDefault(id, 0),
                      antes.unidades(),
                      despues.unidades(),
                      antes.bultos(),
                      despues.bultos(),
                      antes.lineas(),
                      despues.lineas(),
                      antes.codEntero(),
                      despues.codEntero());
                })
            .toList();

    Map<Long, Set<String>> clustersPorChute = new HashMap<>();
    for (Map<Par, Estadistica> carga : List.of(cargaActual, cargaOriginal)) {
      carga.forEach(
          (par, valor) -> {
            if (valor.rutas() > 0) {
              clustersPorChute
                  .computeIfAbsent(par.chuteId(), (id) -> new TreeSet<>(ORDEN_NATURAL))
                  .add(ctx.nombreCluster(par.clusterId()));
            }
          });
    }
    Map<Long, Set<Long>> clustersOriginales = clustersPorChute(cargaOriginal);
    Map<Long, Set<Long>> clustersActuales = clustersPorChute(cargaActual);
    // Operarios del chute tras el balanceo: los de su ola en la vista de un
    // cluster; en el resumen, el máximo entre sus olas. Un chute que se quedó
    // sin carga ya no trabaja en ninguna: 0.
    Map<Long, Integer> operariosDespues = new HashMap<>();
    cargaActual.forEach(
        (par, valor) -> {
          if (valor.rutas() > 0) {
            operariosDespues.merge(
                par.chuteId(), operariosActuales.applyAsInt(par), Math::max);
          }
        });

    Set<Long> chuteIds = new LinkedHashSet<>(actual.porChute().keySet());
    chuteIds.addAll(original.porChute().keySet());
    List<ChuteComparativoResponse> chutes =
        chuteIds.stream()
            .sorted(Comparator.comparing(ctx::nombreChute, PlanoChutes.ORDEN))
            .map(
                (chuteId) -> {
                  Estadistica antes = original.porChute().getOrDefault(chuteId, Estadistica.VACIA);
                  Estadistica despues = actual.porChute().getOrDefault(chuteId, Estadistica.VACIA);
                  BigDecimal tiempoAntes = sinMoverGente.tiempoChute(chuteId);
                  BigDecimal tiempoDespues = actual.tiempoChute(chuteId);
                  String estado;
                  if (sinOperarios(tiempoAntes) && !sinOperarios(tiempoDespues)) {
                    estado = "MEJORO";
                  } else if (!sinOperarios(tiempoAntes) && sinOperarios(tiempoDespues)) {
                    estado = "AUMENTO";
                  } else if (sinOperarios(tiempoAntes)) {
                    estado = "IGUAL";
                  } else if (tiempoDespues.compareTo(tiempoAntes.subtract(TOLERANCIA)) < 0) {
                    estado = "MEJORO";
                  } else if (tiempoDespues.compareTo(tiempoAntes.add(TOLERANCIA)) > 0) {
                    estado = "AUMENTO";
                  } else {
                    estado = "IGUAL";
                  }
                  int operariosAntes = heredados.getOrDefault(chuteId, 0);
                  return new ChuteComparativoResponse(
                      chuteId,
                      ctx.nombreChute(chuteId),
                      operariosAntes,
                      operariosDespues.getOrDefault(chuteId, 0),
                      Math.toIntExact(antes.rutas()),
                      Math.toIntExact(despues.rutas()),
                      salieron.getOrDefault(chuteId, 0),
                      llegaron.getOrDefault(chuteId, 0),
                      anulable(tiempoAntes),
                      anulable(tiempoDespues),
                      estado,
                      antes.bultos(),
                      despues.bultos(),
                      antes.unidades(),
                      despues.unidades(),
                      antes.lineas(),
                      despues.lineas(),
                      antes.codEntero(),
                      despues.codEntero(),
                      List.copyOf(clustersPorChute.getOrDefault(chuteId, Set.of())),
                      nombresCluster(clustersOriginales.get(chuteId), ctx),
                      nombresCluster(clustersActuales.get(chuteId), ctx));
                })
            .toList();

    SimulacionKpisResponse kpis =
        new SimulacionKpisResponse(anulable(tiempoOriginal), anulable(tiempoBalanceado), rutasMovidas);
    List<Long> orden = orden(ctx);
    Map<Long, Integer> rutasMovidasPorCluster = cargas.movidasPorCluster(ctx);
    // Cuadro de cada ola sobre todos los clusters, aunque la vista sea de uno.
    Map<Par, Estadistica> todoActual = new HashMap<>();
    filasActuales.forEach(
        (fila) ->
            todoActual.put(new Par(fila.getClusterId(), fila.getChuteId()), estadistica(fila)));
    Metricas cuadro = Metricas.de(todoActual, operariosActuales, velocidad);
    List<OlaSimulacionResponse> olas =
        orden.stream()
            .map(
                (id) -> {
                  Estadistica carga = cuadro.porCluster().getOrDefault(id, Estadistica.VACIA);
                  return new OlaSimulacionResponse(
                      id,
                      ctx.nombreCluster(id),
                      ctx.parametrosCluster().get(id).getEstado(),
                      rutasMovidasPorCluster.getOrDefault(id, 0),
                      limites.getOrDefault(id, BigDecimal.ZERO),
                      anulable(cuadro.tiempoCluster(id)),
                      carga.bultos(),
                      carga.unidades(),
                      carga.lineas(),
                      carga.codEntero());
                })
            .toList();
    return new DashboardSimulacionResponse(
        kpis,
        clusters,
        chutes,
        movimientos,
        cambiosCluster,
        olas,
        flujoOperarios(ctx, filasActuales, orden).stream()
            .filter((paso) -> clusterId == null || paso.destinoId().equals(clusterId))
            .toList(),
        equipoDeVista(ctx, clusterId),
        ctx.config().getOperariosPorChute(),
        clusterId == null ? dotacion(ctx, orden) : List.of());
  }

  /**
   * Operarios de cada chute en cada ola, en el orden de las olas: dónde
   * estuvo el equipo a lo largo de la operación. Solo chutes con gente en
   * alguna ola.
   */
  private static List<DotacionChuteResponse> dotacion(Contexto ctx, List<Long> orden) {
    Set<Long> chutes = new HashSet<>();
    ctx.operariosOla()
        .forEach(
            (par, ola) -> {
              if (ola.getOperarios() > 0) {
                chutes.add(par.chuteId());
              }
            });
    return chutes.stream()
        .sorted(Comparator.comparing(ctx::nombreChute, PlanoChutes.ORDEN))
        .map(
            (chute) ->
                new DotacionChuteResponse(
                    chute,
                    ctx.nombreChute(chute),
                    orden.stream().map((ola) -> operariosOla(ctx, ola, chute)).toList()))
        .toList();
  }

  /**
   * Paso de operarios de cada ola a la siguiente, solo entre olas seguidas que
   * ya tienen operarios (LISTO o CERRADO). Por chute: los que tenía en una ola y en la
   * siguiente; se quedan los que coinciden, salen o llegan los que sobran o
   * faltan.
   */
  private static List<FlujoOperariosResponse> flujoOperarios(
      Contexto ctx, List<CargaRutas> filas, List<Long> orden) {
    Map<Long, Set<Long>> chutesPorOla = new HashMap<>();
    for (CargaRutas fila : filas) {
      if (fila.getRutas() > 0) {
        chutesPorOla
            .computeIfAbsent(fila.getClusterId(), (id) -> new HashSet<>())
            .add(fila.getChuteId());
      }
    }
    List<FlujoOperariosResponse> flujo = new ArrayList<>();
    for (int i = 0; i + 1 < orden.size(); i++) {
      Long origen = orden.get(i);
      Long destino = orden.get(i + 1);
      if (!tieneOperarios(ctx, origen) || !tieneOperarios(ctx, destino)) {
        continue;
      }
      Set<Long> chutes = new HashSet<>(chutesPorOla.getOrDefault(origen, Set.of()));
      chutes.addAll(chutesPorOla.getOrDefault(destino, Set.of()));
      int quedan = 0;
      int salen = 0;
      int llegan = 0;
      List<FlujoChuteResponse> detalle = new ArrayList<>();
      for (Long chute : chutes) {
        int antes = operariosOla(ctx, origen, chute);
        int despues = operariosOla(ctx, destino, chute);
        if (antes == 0 && despues == 0) {
          continue;
        }
        quedan += Math.min(antes, despues);
        salen += Math.max(0, antes - despues);
        llegan += Math.max(0, despues - antes);
        detalle.add(new FlujoChuteResponse(chute, ctx.nombreChute(chute), antes, despues));
      }
      detalle.sort(Comparator.comparing(FlujoChuteResponse::chute, PlanoChutes.ORDEN));
      flujo.add(
          new FlujoOperariosResponse(
              origen,
              ctx.nombreCluster(origen),
              destino,
              ctx.nombreCluster(destino),
              quedan,
              salen,
              llegan,
              detalle));
    }
    return flujo;
  }

  private static boolean tieneOperarios(Contexto ctx, Long clusterId) {
    ParametroCluster parametro = ctx.parametrosCluster().get(clusterId);
    return parametro != null
        && (ParametroCluster.ESTADO_LISTO.equals(parametro.getEstado())
            || ParametroCluster.ESTADO_CERRADO.equals(parametro.getEstado()));
  }

  /**
   * Operarios contra los que se lee la dotación: en la vista de un cluster, los
   * que eligió su ola; en el resumen o si nunca eligió, el equipo del registro.
   */
  private static int equipoDeVista(Contexto ctx, Long clusterId) {
    ParametroCluster parametro = clusterId == null ? null : ctx.parametrosCluster().get(clusterId);
    return parametro != null && parametro.getOperariosOla() != null
        ? parametro.getOperariosOla()
        : operariosMaximos(ctx, operariosBase(ctx));
  }

  /** Operarios asignados al chute en esa ola; 0 si el chute no trabaja en ella. */
  private static int operariosOla(Contexto ctx, Long clusterId, Long chuteId) {
    OperarioOla ola = ctx.operariosOla().get(new Par(clusterId, chuteId));
    return ola == null ? 0 : ola.getOperarios();
  }

  /** Clusters con rutas en cada chute para una distribución de carga. */
  private static Map<Long, Set<Long>> clustersPorChute(Map<Par, Estadistica> carga) {
    Map<Long, Set<Long>> resultado = new HashMap<>();
    carga.forEach(
        (par, valor) -> {
          if (valor.rutas() > 0) {
            resultado.computeIfAbsent(par.chuteId(), (id) -> new HashSet<>()).add(par.clusterId());
          }
        });
    return resultado;
  }

  private static List<String> nombresCluster(Set<Long> clusters, Contexto ctx) {
    return clusters == null
        ? List.of()
        : clusters.stream().map(ctx::nombreCluster).sorted(ORDEN_NATURAL).toList();
  }

  /** Totales y tiempos por chute y cluster para una distribución de carga. */
  private record Metricas(
      Map<Long, Estadistica> porChute,
      Map<Long, Estadistica> porCluster,
      Map<Long, BigDecimal> tiemposChute,
      Map<Long, BigDecimal> tiemposCluster) {

    static Metricas de(
        Map<Par, Estadistica> carga, ToIntFunction<Par> operarios, BigDecimal velocidad) {
      Map<Long, Estadistica> porChute = new LinkedHashMap<>();
      Map<Long, Estadistica> porCluster = new LinkedHashMap<>();
      carga.forEach(
          (par, valor) -> {
            if (valor.rutas() > 0) {
              porChute.merge(par.chuteId(), valor, Estadistica::sumar);
              porCluster.merge(par.clusterId(), valor, Estadistica::sumar);
            }
          });
      // En cada ola el chute solo procesa las rutas de ese cluster con los
      // operarios de esa ola. El chute suma el tiempo de todas sus olas y la
      // ola cierra con su chute más lento.
      Map<Long, BigDecimal> tiemposChute = new HashMap<>();
      Map<Long, BigDecimal> tiemposCluster = new HashMap<>();
      carga.forEach(
          (par, valor) -> {
            if (valor.rutas() <= 0) {
              return;
            }
            BigDecimal tiempo =
                horas(valor.bultos(), velocidad, operarios.applyAsInt(par));
            tiemposChute.merge(par.chuteId(), tiempo, CalculoSimulacion::sumarHoras);
            tiemposCluster.merge(par.clusterId(), tiempo, BigDecimal::max);
          });
      return new Metricas(porChute, porCluster, tiemposChute, tiemposCluster);
    }

    BigDecimal tiempoChute(Long chute) {
      return tiemposChute.getOrDefault(chute, BigDecimal.ZERO);
    }

    BigDecimal tiempoCluster(Long cluster) {
      return tiemposCluster.getOrDefault(cluster, BigDecimal.ZERO);
    }

    /**
     * Cierre de la operación: los clusters se ejecutan en secuencia, así que el
     * total es la suma de sus tiempos. Si alguna ola se queda sin operarios, el
     * total tampoco es calculable.
     */
    BigDecimal tiempoTotal() {
      BigDecimal total = BigDecimal.ZERO;
      for (BigDecimal tiempo : tiemposCluster.values()) {
        if (sinOperarios(tiempo)) {
          return SIN_OPERARIOS;
        }
        total = total.add(tiempo);
      }
      return total;
    }
  }
}
