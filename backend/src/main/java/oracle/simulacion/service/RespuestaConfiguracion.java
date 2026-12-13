package oracle.simulacion.service;

import static oracle.simulacion.service.CalculoSimulacion.cod;
import static oracle.simulacion.service.CalculoSimulacion.diferenciasPorCluster;
import static oracle.simulacion.service.CalculoSimulacion.limites;
import static oracle.simulacion.service.CalculoSimulacion.operariosBase;
import static oracle.simulacion.service.CalculoSimulacion.operariosMaximos;
import static oracle.simulacion.service.CalculoSimulacion.topePorChute;
import static oracle.simulacion.service.CargaSimulacion.rutasPorFrecuencia;
import static oracle.simulacion.service.CargaSimulacion.sumarCarga;
import static oracle.simulacion.service.ReglasSimulacion.ORDEN_NATURAL;
import static oracle.simulacion.service.ReglasSimulacion.buffBloqueado;
import static oracle.simulacion.service.ReglasSimulacion.diariasFijas;
import static oracle.simulacion.service.ReglasSimulacion.estadoEn;
import static oracle.simulacion.service.ReglasSimulacion.ordenNatural;
import static oracle.simulacion.service.ReglasSimulacion.pendiente;
import static oracle.simulacion.service.ReglasSimulacion.visible;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import oracle.simulacion.model.Balanceo;
import oracle.simulacion.model.NombresSimulacion;
import oracle.simulacion.model.OperarioOla;
import oracle.simulacion.repository.CargaGrupo;
import oracle.simulacion.repository.CargaRutas;
import oracle.simulacion.repository.GrupoGuardado;
import oracle.simulacion.repository.RutaProyeccionRepository;
import oracle.simulacion.repository.SimulacionLotesRepository;
import oracle.simulacion.response.CargaSimulacionResponse;
import oracle.simulacion.response.ChuteParametroResponse;
import oracle.simulacion.response.ClusterParametroResponse;
import oracle.simulacion.response.ConfiguracionSimulacionResponse;
import oracle.simulacion.response.GrupoClusterResponse;
import org.springframework.stereotype.Component;

/** Arma la configuración de un balanceo (clusters, chutes, carga y grupos): la respuesta de casi toda escritura. */
@Component
class RespuestaConfiguracion {

  private final RutaProyeccionRepository rutaRepo;
  private final SimulacionLotesRepository lotes;
  private final PlanoChutes plano;
  private final ContextoSimulacion contextos;
  private final CargaSimulacion cargas;

  RespuestaConfiguracion(
      RutaProyeccionRepository rutaRepo,
      SimulacionLotesRepository lotes,
      PlanoChutes plano,
      ContextoSimulacion contextos,
      CargaSimulacion cargas) {
    this.rutaRepo = rutaRepo;
    this.lotes = lotes;
    this.plano = plano;
    this.contextos = contextos;
    this.cargas = cargas;
  }

  ConfiguracionSimulacionResponse aConfiguracion(Contexto ctx) {
    // Una sola lectura de la carga: la del balanceo y las rutas por frecuencia salen de ahí.
    List<CargaRutas> cruda = rutaRepo.cargaPorArchivo(ctx.archivo().getId());
    List<CargaRutas> carga = sumarCarga(ctx, cruda);
    Map<Long, long[]> porFrecuencia = rutasPorFrecuencia(cruda);
    Map<Long, BigDecimal> limites = limites(ctx);
    Map<Long, Integer> operarios = operariosBase(ctx);
    Map<Long, Integer> diferenciasOriginales =
        diferenciasPorCluster(cargas.cargaOriginalVisible(ctx));
    Map<Long, List<GrupoClusterResponse>> grupos = gruposPorCluster(ctx);
    List<ClusterParametroResponse> clusters =
        ctx.parametrosCluster().keySet().stream()
            .map(
                (id) ->
                    new ClusterParametroResponse(
                        id,
                        ctx.nombreCluster(id),
                        limites.getOrDefault(id, BigDecimal.ZERO),
                        ctx.parametrosCluster().get(id).getEstado(),
                        diferenciasOriginales.get(id),
                        ctx.parametrosCluster().get(id).getChuteDesdeId(),
                        ctx.parametrosCluster().get(id).getChuteHastaId(),
                        ctx.parametrosCluster().get(id).getOperariosOla(),
                        grupos.getOrDefault(id, List.of()),
                        ctx.balanceo().name(),
                        new ClusterParametroResponse.AvanceClusterResponse(
                            estadoEn(ctx, Balanceo.DIA, id),
                            estadoEn(ctx, Balanceo.LXV, id),
                            estadoEn(ctx, Balanceo.MJS, id),
                            porFrecuencia.getOrDefault(id, new long[3])[0],
                            porFrecuencia.getOrDefault(id, new long[3])[1],
                            porFrecuencia.getOrDefault(id, new long[3])[2]),
                        diariasFijas(ctx, id)))
            .sorted(Comparator.comparing(ClusterParametroResponse::nombre, ORDEN_NATURAL))
            .toList();
    Map<Long, List<Long>> clustersEnChute = new HashMap<>();
    carga.forEach(
        (fila) -> {
          if (fila.getRutas() > 0) {
            clustersEnChute
                .computeIfAbsent(fila.getChuteId(), (id) -> new ArrayList<>())
                .add(fila.getClusterId());
          }
        });
    // Los fuera de servicio no se muestran. Solo si un registro anterior aún tiene
    // rutas en uno, va marcado (no recibe rutas; las suyas se pueden sacar).
    // Los bloqueados (la franja) se ven siempre, marcados: reciben rutas solo a mano.
    List<ChuteParametroResponse> chutes =
        ctx.parametrosChute().entrySet().stream()
            .filter((entrada) -> !contextos.bloqueado(ctx, entrada.getKey()) || clustersEnChute.containsKey(entrada.getKey()))
            .map(
                (entrada) ->
                    new ChuteParametroResponse(
                        entrada.getKey(),
                        ctx.nombreChute(entrada.getKey()),
                        operarios.get(entrada.getKey()),
                        clustersEnChute.getOrDefault(entrada.getKey(), List.of()),
                        contextos.bloqueado(ctx, entrada.getKey()),
                        entrada.getValue().isBuff(),
                        contextos.manual(ctx, entrada.getKey())))
            .sorted(Comparator.comparing(ChuteParametroResponse::nombre, PlanoChutes.ORDEN))
            .toList();
    List<CargaSimulacionResponse> cargaResponse =
        carga.stream()
            .map(
                (fila) ->
                    new CargaSimulacionResponse(
                        fila.getClusterId(),
                        fila.getChuteId(),
                        fila.getRutas(),
                        fila.getBultos(),
                        fila.getUnidades(),
                        fila.getLineas(),
                        cod(fila.getCod()),
                        Optional.ofNullable(
                                ctx.operariosOla()
                                    .get(new Par(fila.getClusterId(), fila.getChuteId())))
                            .map(OperarioOla::getOperarios)
                            .orElse(null)))
            .toList();
    return new ConfiguracionSimulacionResponse(
        SimulacionRespuestas.archivo(ctx.archivo()),
        ctx.config().getVelocidadBase(),
        operariosMaximos(ctx, operarios),
        ctx.config().getOperariosPorChute(),
        topePorChute(ctx, operarios),
        clusters,
        chutes,
        cargaResponse,
        plano.nombresBloqueados(),
        ctx.balanceo().name(),
        buffBloqueado(ctx), ctx.archivo().isBalanceoGuardado());
  }

  /**
   * Grupos de cada cluster en orden natural, con su carga en este balanceo (las rutas que se ven
   * en él: así cuadran con la hoja de rutas y los totales) y el tramo de chutes que les dieron las
   * diarias. Un grupo sin rutas en este balanceo sigue en la lista (su tramo es del cluster), con
   * cero.
   */
  private Map<Long, List<GrupoClusterResponse>> gruposPorCluster(Contexto ctx) {
    Long archivoId = ctx.archivo().getId();
    Map<Long, Map<String, long[]>> rutas = new HashMap<>();
    Map<Long, Map<String, BigDecimal>> bultos = new HashMap<>();
    // En un día ya balanceado cada grupo tiene sus propios tramos: van de su primer a su último
    // chute con rutas de ese día (cada frecuencia es independiente; las diarias solo si el grupo no
    // tiene otras). Si no, los que guardaron las diarias.
    boolean porDia = ctx.balanceo().esDia();
    List<Long> ordenados =
        porDia
            ? ctx.parametrosChute().keySet().stream()
                .sorted(Comparator.comparing(ctx::nombreChute, PlanoChutes.ORDEN))
                .toList()
            : List.of();
    Map<Long, Integer> posicion = new HashMap<>();
    for (int i = 0; i < ordenados.size(); i++) {
      posicion.put(ordenados.get(i), i);
    }
    Map<Long, Map<String, int[]>> delDia = new HashMap<>();
    Map<Long, Map<String, int[]>> soloDiarias = new HashMap<>();
    for (CargaGrupo fila : cargas.cargaGrupos(ctx, true)) {
      if (fila.getRutas() == null || fila.getRutas() == 0) {
        continue;
      }
      String g = fila.getGrupo() == null ? "" : fila.getGrupo();
      boolean suma = visible(ctx, fila.getFrecuencia());
      Integer donde = fila.getChuteId() == null ? null : posicion.get(fila.getChuteId());
      if (suma && donde != null) {
        (ctx.balanceo().mueve(fila.getFrecuencia()) ? delDia : soloDiarias)
            .computeIfAbsent(fila.getClusterId(), (id) -> new HashMap<>())
            .merge(g, new int[] {donde, donde}, (a, b) -> new int[] {Math.min(a[0], b[0]), Math.max(a[1], b[1])});
      }
      rutas
          .computeIfAbsent(fila.getClusterId(), (id) -> new HashMap<>())
          .computeIfAbsent(g, (k) -> new long[1])[0] += suma ? fila.getRutas() : 0;
      bultos
          .computeIfAbsent(fila.getClusterId(), (id) -> new HashMap<>())
          .merge(
              g,
              !suma || fila.getBultos() == null ? BigDecimal.ZERO : fila.getBultos(),
              BigDecimal::add);
    }
    Map<Long, Map<String, GrupoGuardado>> guardados = new HashMap<>();
    lotes
        .grupos(archivoId)
        .forEach(
            (g) ->
                guardados
                    .computeIfAbsent(g.clusterId(), (id) -> new HashMap<>())
                    .put(NombresSimulacion.clave(g.grupo()), g));
    Map<Long, List<GrupoClusterResponse>> resultado = new HashMap<>();
    rutas.forEach(
        (clusterId, porGrupo) -> {
          Map<String, GrupoGuardado> suyos = guardados.getOrDefault(clusterId, Map.of());
          List<String> orden = ordenNatural(porGrupo.keySet());
          List<GrupoClusterResponse> lista = new ArrayList<>();
          for (int i = 0; i < orden.size(); i++) {
            String g = orden.get(i);
            GrupoGuardado guardado = suyos.get(NombresSimulacion.clave(g));
            Long desde = guardado == null ? null : guardado.chuteDesdeId();
            Long hasta = guardado == null ? null : guardado.chuteHastaId();
            int[] delGrupo = delDia.getOrDefault(clusterId, Map.of()).get(g);
            if (delGrupo == null) {
              delGrupo = soloDiarias.getOrDefault(clusterId, Map.of()).get(g);
            }
            if (porDia && delGrupo != null && !pendiente(ctx.parametrosCluster().get(clusterId))) {
              desde = ordenados.get(delGrupo[0]);
              hasta = ordenados.get(delGrupo[1]);
            }
            lista.add(
                new GrupoClusterResponse(
                    g,
                    i + 1,
                    porGrupo.get(g)[0],
                    bultos.get(clusterId).get(g),
                    desde,
                    ctx.nombreChute(desde),
                    hasta,
                    ctx.nombreChute(hasta)));
          }
          resultado.put(clusterId, lista);
        });
    return resultado;
  }
}
