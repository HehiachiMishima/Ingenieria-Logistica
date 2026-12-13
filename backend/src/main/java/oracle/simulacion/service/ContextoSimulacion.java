package oracle.simulacion.service;

import static oracle.simulacion.service.ReglasSimulacion.etiquetaChute;

import java.util.ArrayList;
import java.util.Collection;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.function.Supplier;
import java.util.stream.Collectors;
import oracle.common.config.CacheRespuestas;
import oracle.common.config.Transacciones;
import oracle.common.exception.ConflictoException;
import oracle.common.exception.RecursoNoEncontradoException;
import oracle.common.response.ApiResponse;
import oracle.common.support.Auditoria;
import oracle.common.support.Trazas;
import oracle.simulacion.model.ArchivoExcel;
import oracle.simulacion.model.Balanceo;
import oracle.simulacion.model.Chute;
import oracle.simulacion.model.Cluster;
import oracle.simulacion.model.OperarioOla;
import oracle.simulacion.model.ParametroChute;
import oracle.simulacion.model.ParametroChuteId;
import oracle.simulacion.model.ParametroCluster;
import oracle.simulacion.model.SimulacionConfig;
import oracle.simulacion.repository.ArchivoExcelRepository;
import oracle.simulacion.repository.ChuteRepository;
import oracle.simulacion.repository.ClusterRepository;
import oracle.simulacion.repository.OperarioOlaRepository;
import oracle.simulacion.repository.ParametroChuteRepository;
import oracle.simulacion.repository.ParametroClusterRepository;
import oracle.simulacion.repository.RutaProyeccionRepository;
import oracle.simulacion.repository.SimulacionConfigRepository;
import org.slf4j.Logger;
import org.springframework.stereotype.Component;

/**
 * Entrada a un registro: lo lee (o lo bloquea para escribir), cachea las lecturas por versión y
 * guarda lo que toda escritura comparte. Toda escritura empieza bloqueando el registro (SELECT …
 * FOR UPDATE), así que dos usuarios sobre el mismo registro se serializan.
 */
@Component
class ContextoSimulacion {

  /** Tope total de la transacción de una lectura: corta la consulta en el servidor. */
  static final int TOPE_TRANSACCION_LECTURA_S = 18;

  private final ArchivoExcelRepository archivoRepo;
  private final SimulacionConfigRepository configRepo;
  private final ClusterRepository clusterRepo;
  private final ChuteRepository chuteRepo;
  private final ParametroClusterRepository parametroClusterRepo;
  private final ParametroChuteRepository parametroChuteRepo;
  private final RutaProyeccionRepository rutaRepo;
  private final OperarioOlaRepository operarioOlaRepo;
  private final PlanoChutes plano;
  private final Transacciones transacciones;
  private final CacheRespuestas cache;

  ContextoSimulacion(
      ArchivoExcelRepository archivoRepo,
      SimulacionConfigRepository configRepo,
      ClusterRepository clusterRepo,
      ChuteRepository chuteRepo,
      ParametroClusterRepository parametroClusterRepo,
      ParametroChuteRepository parametroChuteRepo,
      RutaProyeccionRepository rutaRepo,
      OperarioOlaRepository operarioOlaRepo,
      PlanoChutes plano,
      Transacciones transacciones,
      CacheRespuestas cache) {
    this.archivoRepo = archivoRepo;
    this.configRepo = configRepo;
    this.clusterRepo = clusterRepo;
    this.chuteRepo = chuteRepo;
    this.parametroClusterRepo = parametroClusterRepo;
    this.parametroChuteRepo = parametroChuteRepo;
    this.rutaRepo = rutaRepo;
    this.operarioOlaRepo = operarioOlaRepo;
    this.plano = plano;
    this.transacciones = transacciones;
    this.cache = cache;
  }

  Contexto contexto(Long archivoId, Balanceo balanceo, boolean bloquear) {
    ArchivoExcel archivo =
        (bloquear ? archivoRepo.bloquear(archivoId) : archivoRepo.findById(archivoId))
            .orElseThrow(
                () ->
                    new RecursoNoEncontradoException(
                        "No existe el registro con id " + archivoId + "."));
    SimulacionConfig config =
        configRepo
            .findById(archivoId)
            .orElseGet(
                () -> {
                  SimulacionConfig inicial = new SimulacionConfig();
                  inicial.setArchivoId(archivoId);
                  inicial.setVelocidadBase(SimulacionConfig.VELOCIDAD_INICIAL);
                  return inicial;
                });
    // Las filas de los tres balanceos, por cluster.
    Map<Balanceo, Map<Long, ParametroCluster>> parametros = new EnumMap<>(Balanceo.class);
    for (Balanceo b : Balanceo.values()) {
      parametros.put(b, new LinkedHashMap<>());
    }
    for (ParametroCluster p : parametroClusterRepo.findByIdArchivoId(archivoId)) {
      parametros
          .get(balanceoGuardado(p.getId().getBalanceo()))
          .putIfAbsent(p.getId().getClusterId(), p);
    }
    Map<Long, ParametroChute> parametrosChute =
        parametroChuteRepo.findByIdArchivoId(archivoId).stream()
            .collect(
                Collectors.toMap(
                    (p) -> p.getId().getChuteId(), Function.identity(), (a, b) -> a, LinkedHashMap::new));
    // Nombres de los chutes que el registro ya tiene (los del Excel).
    Map<Long, String> chutes =
        new HashMap<>(
            chuteRepo.findAllById(parametrosChute.keySet()).stream()
                .collect(Collectors.toMap(Chute::getId, Chute::getNombre)));
    // Los chutes del plano (1–33 sin bloqueados) existen en todo registro aunque su
    // Excel no los traiga: los números que falten se agregan sin carga y sin
    // guardarse (registros antiguos). Se compara por número, no por id: si el
    // registro ya tiene «CHUTE 5», no se agrega otro chute 5 con el nombre «5».
    Set<Integer> presentes =
        chutes.values().stream()
            .map(PlanoChutes::numero)
            .filter(Objects::nonNull)
            .collect(Collectors.toSet());
    Set<Long> agregados = new LinkedHashSet<>();
    plano
        .idsVisiblesPorNumero()
        .forEach(
            (numero, chuteId) -> {
              if (presentes.contains(numero) || parametrosChute.containsKey(chuteId)) {
                return;
              }
              ParametroChute vacio = new ParametroChute();
              vacio.setId(new ParametroChuteId(archivoId, chuteId));
              vacio.setOperarios(ParametroChute.OPERARIOS_INICIALES);
              // Sin fila guardada vale el bloqueo del plano (19, 20 y 21 nacen bloqueados).
              vacio.setManual(plano.manual(numero));
              parametrosChute.put(chuteId, vacio);
              chutes.put(chuteId, plano.nombreCatalogo(numero));
              agregados.add(chuteId);
            });
    Map<Balanceo, Map<Par, OperarioOla>> olas = new EnumMap<>(Balanceo.class);
    for (Balanceo b : Balanceo.values()) {
      olas.put(b, new HashMap<>());
    }
    operarioOlaRepo
        .findByIdArchivoId(archivoId)
        .forEach(
            (ola) ->
                olas.get(balanceoGuardado(ola.getId().getBalanceo()))
                    .put(new Par(ola.getId().getClusterId(), ola.getId().getChuteId()), ola));
    Set<Long> clusterIds = new LinkedHashSet<>();
    parametros.values().forEach((porCluster) -> clusterIds.addAll(porCluster.keySet()));
    Map<Long, String> clusters =
        clusterRepo.findAllById(clusterIds).stream()
            .collect(Collectors.toMap(Cluster::getId, Cluster::getNombre));
    return new Contexto(
        archivo, balanceo, config, parametros, parametrosChute, olas, clusters, chutes,
        Set.copyOf(agregados), new HashSet<>(rutaRepo.clustersConRutas(archivoId)));
  }

  /** Balanceo de una fila guardada; sin dato (filas anteriores a las frecuencias), L-X-V. */
  private static Balanceo balanceoGuardado(String guardado) {
    return guardado == null ? Balanceo.LXV : Balanceo.de(guardado);
  }

  /**
   * Respuesta de solo lectura cacheada por registro y versión. La clave incluye la última
   * actualización del registro, que cambia en cada escritura (tocar): una respuesta vieja nunca se
   * sirve y no hace falta invalidar a mano. Un acierto cuesta una consulta (el registro) y el
   * contexto completo solo se carga para recalcular; con muchos usuarios mirando el mismo registro,
   * Caffeine calcula una sola vez por clave y los demás esperan ese resultado.
   */
  <T> T cacheado(
      Long archivoId, Balanceo balanceo, String vista, Function<Contexto, T> calculo) {
    ArchivoExcel archivo =
        archivoRepo
            .findById(archivoId)
            .orElseThrow(
                () ->
                    new RecursoNoEncontradoException(
                        "No existe el registro con id " + archivoId + "."));
    String clave =
        "simulacion:" + archivo.getId() + ":" + archivo.getActualizadoEn() + ":" + balanceo + ":" + vista;
    return cache.obtener(clave, () -> calculo.apply(contexto(archivoId, balanceo, false)));
  }

  /**
   * Lecturas: con tope TOTAL en la transacción (Spring reparte el tiempo
   * restante entre sus sentencias y PostgreSQL las cancela; cada una además
   * bajo statement_timeout). Si vence, TransactionTimedOutException -> 503.
   */
  <T> ApiResponse<T> leer(Logger log, String operacion, Supplier<T> trabajo, String mensaje) {
    T datos =
        Trazas.medir(
            log,
            nombre(log) + operacion,
            () -> transacciones.consultar(trabajo, TOPE_TRANSACCION_LECTURA_S));
    return ApiResponse.ok(mensaje, datos);
  }

  /**
   * Escrituras: sin tope total (cortarlas a mitad dejaría al usuario con un
   * error de algo que sí se guardó); las acota statement_timeout por sentencia.
   */
  <T> ApiResponse<T> escribir(Logger log, String operacion, Supplier<T> trabajo, String mensaje) {
    T datos =
        Trazas.medir(
            log, nombre(log) + operacion, () -> transacciones.ejecutar(trabajo));
    return ApiResponse.ok(mensaje, datos);
  }

  void tocar(ArchivoExcel archivo, Long actor) {
    Auditoria.alActualizar(archivo, actor);
    archivoRepo.save(archivo);
  }

  /** El chute está fuera de servicio en el plano: no recibe rutas (ni a mano). */
  boolean bloqueado(Contexto ctx, Long chuteId) {
    return plano.bloqueado(ctx.nombreChute(chuteId));
  }

  /**
   * Chute bloqueado (la franja de peligro): recibe rutas solo a mano y lo automático no lo usa. Lo
   * elige el escenario (su fila en parametros_chutes); sin fila, vale el plano (19, 20, 21).
   */
  boolean manual(Contexto ctx, Long chuteId) {
    if (chuteId == null || bloqueado(ctx, chuteId)) {
      return false;
    }
    ParametroChute parametro = ctx.parametrosChute().get(chuteId);
    return parametro != null ? parametro.isManual() : plano.manual(ctx.nombreChute(chuteId));
  }

  /** Lo automático (rango, nivelar, buff, reparto al azar) no usa el chute: fuera de servicio o bloqueado. */
  boolean fueraDelAutomatico(Contexto ctx, Long chuteId) {
    return bloqueado(ctx, chuteId) || manual(ctx, chuteId);
  }

  void exigirNoBloqueado(Contexto ctx, Long chuteId) {
    if (bloqueado(ctx, chuteId)) {
      throw new ConflictoException(
          "El " + etiquetaChute(ctx, chuteId) + " está fuera de servicio: no se pueden mover rutas ahí.");
    }
  }

  /** Invalida los operarios de esos clusters en los días de la lista (Diarias no tiene). */
  void invalidarOperariosEn(
      Contexto ctx, Collection<Balanceo> balanceos, Collection<Long> clusterIds) {
    for (Balanceo b : balanceos) {
      if (b.esDia()) {
        invalidarOperarios(ctx.en(b), clusterIds);
      }
    }
  }

  /**
   * Un cambio manual (límite, velocidad, topes o una ruta movida) deja
   * desactualizados los operarios de esas olas: los clusters LISTO vuelven a
   * RUTAS y su ola deja de tener operarios asignados.
   */
  void invalidarOperarios(Contexto ctx, Collection<Long> clusterIds) {
    List<Long> listos =
        clusterIds.stream()
            .filter(
                (id) -> {
                  ParametroCluster parametro = ctx.parametrosCluster().get(id);
                  return parametro != null
                      && ParametroCluster.ESTADO_LISTO.equals(parametro.getEstado());
                })
            .toList();
    listos.forEach(
        (id) -> ctx.parametrosCluster().get(id).setEstado(ParametroCluster.ESTADO_RUTAS));
    borrarOlas(ctx, listos);
  }

  /** Quita los operarios asignados a esas olas (entidades ya cargadas en el contexto). */
  void borrarOlas(Contexto ctx, Collection<Long> clusterIds) {
    List<OperarioOla> borrar = new ArrayList<>();
    ctx.operariosOla()
        .entrySet()
        .removeIf(
            (entrada) -> {
              if (clusterIds.contains(entrada.getKey().clusterId())) {
                borrar.add(entrada.getValue());
                return true;
              }
              return false;
            });
    if (!borrar.isEmpty()) {
      operarioOlaRepo.deleteAll(borrar);
    }
  }

  /** «SimulacionBalanceoService.» para las trazas: el servicio que hace la operación. */
  private static String nombre(Logger log) {
    return log.getName().substring(log.getName().lastIndexOf('.') + 1) + ".";
  }
}
