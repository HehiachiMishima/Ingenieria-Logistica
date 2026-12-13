package oracle.simulacion.service;

import static oracle.simulacion.service.ReglasSimulacion.clusterEditable;
import static oracle.simulacion.service.ReglasSimulacion.diariasFijas;
import static oracle.simulacion.service.ReglasSimulacion.grupo;

import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import lombok.extern.slf4j.Slf4j;
import oracle.common.exception.RecursoNoEncontradoException;
import oracle.common.response.ApiResponse;
import oracle.common.response.PaginaResponse;
import oracle.common.support.Filtros;
import oracle.simulacion.model.Balanceo;
import oracle.simulacion.model.RutaProyeccion;
import oracle.simulacion.model.TipoRuta;
import oracle.simulacion.repository.ResumenRutasFiltro;
import oracle.simulacion.repository.RutaProyeccionRepository;
import oracle.simulacion.repository.SimulacionLotesRepository;
import oracle.simulacion.request.LadoChute;
import oracle.simulacion.response.LocalesRutaResponse;
import oracle.simulacion.response.PaginaRutasResponse;
import oracle.simulacion.response.ResumenRutasDashboardResponse;
import oracle.simulacion.response.RutaSimulacionResponse;
import oracle.simulacion.response.RutasDashboardResponse;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;

/** Consultas de rutas: la planilla (keyset), el detalle del dashboard, los locales y el reporte. Solo lee. */
@Slf4j
@Service
public class SimulacionRutasService {

  private static final int MAX_TAMANO_PAGINA = 100;
  /**
   * Página de la planilla de rutas (keyset por id): la pide entera de corrido, así
   * que páginas grandes ahorran viajes en serie (5 000 rutas: 5 peticiones, no 50).
   */
  private static final int MAX_TAMANO_RUTAS = 1_000;
  /** Lote interno al leer todas las rutas: menos idas a la base que con la página pública. */
  private static final int LOTE_TODAS_RUTAS = 5_000;
  /** Página máxima de los listados paginados con OFFSET (detalle del dashboard e historial). */
  private static final int MAX_PAGINA = 2_000;
  /**
   * Letras desde las que también se busca por nombre: los trigramas de idx_rutas_nombre_trgm
   * necesitan 3. Con menos, «contiene» recorrería toda la tabla (40–86 ms con 1 M de rutas): solo
   * se busca por número, como antes.
   */
  static final int MIN_BUSQUEDA_NOMBRE = 3;

  private final RutaProyeccionRepository rutaRepo;
  private final SimulacionLotesRepository lotes;
  private final ContextoSimulacion contextos;

  public SimulacionRutasService(
      RutaProyeccionRepository rutaRepo,
      SimulacionLotesRepository lotes,
      ContextoSimulacion contextos) {
    this.rutaRepo = rutaRepo;
    this.lotes = lotes;
    this.contextos = contextos;
  }

  /**
   * Rutas de la planilla por keyset: `despues` es el id de la última ruta recibida (null en la
   * primera página), y la respuesta trae `siguiente` mientras queden. Con idx_rutas_archivo_id
   * cada página sale del índice desde ese id, sin recorrer las anteriores como OFFSET. El total
   * solo se cuenta en la primera página (para la barra de progreso).
   */
  public ApiResponse<PaginaRutasResponse> rutas(
      Long archivoId,
      Long despues,
      int tamano,
      String texto,
      List<Long> clusterIds,
      List<Long> chuteIds) {
    int t = Math.min(Math.max(tamano, 1), MAX_TAMANO_RUTAS);
    String termino = Filtros.normalizar(texto);
    // El número por prefijo (lo resuelve el índice único archivo, código, tipo) o el nombre que
    // contiene el texto (idx_rutas_nombre_trgm).
    Specification<RutaProyeccion> filtros =
        (root, query, cb) -> {
          List<Predicate> condiciones = new ArrayList<>();
          condiciones.add(cb.equal(root.get("archivoId"), archivoId));
          if (clusterIds != null && !clusterIds.isEmpty()) {
            condiciones.add(root.get("clusterId").in(clusterIds));
          }
          if (chuteIds != null && !chuteIds.isEmpty()) {
            // También DATA: sus bloques son las mismas columnas que los chutes.
            condiciones.add(root.get("chuteId").in(chuteIds));
          }
          if (termino != null) {
            condiciones.add(codigoONombre(root, cb, termino));
          }
          return cb.and(condiciones.toArray(Predicate[]::new));
        };
    Specification<RutaProyeccion> pagina =
        despues == null
            ? filtros
            : filtros.and((root, query, cb) -> cb.greaterThan(root.get("id"), despues));
    return contextos.leer(
        log,
        "rutas id=" + archivoId,
        () -> {
          Contexto ctx = contextos.contexto(archivoId, Balanceo.LXV, false);
          List<RutaProyeccion> filas =
              rutaRepo.findBy(pagina, (q) -> q.sortBy(Sort.by("id").ascending()).limit(t).all());
          List<RutaSimulacionResponse> lista = filas.stream().map((ruta) -> aRuta(ctx, ruta)).toList();
          Long siguiente = filas.size() < t ? null : filas.getLast().getId();
          Long total = despues == null ? rutaRepo.count(filtros) : null;
          return new PaginaRutasResponse(lista, total, siguiente);
        },
        "Rutas del registro.");
  }

  /**
   * Todas las rutas del registro en una sola lectura (reporte, PDF y Excel): el contexto se arma
   * una vez y las rutas se leen por lotes de 5 000 con keyset, sin el conteo de la
   * paginación. Antes, cada página de 1 000 volvía a armar el contexto (unas 5 consultas).
   */
  /**
   * Los locales de una ruta tal como vinieron en el Excel. Un archivo subido antes de guardar los
   * locales devuelve {@code conDetalle = false}; una ruta de otro archivo, 404.
   */
  public ApiResponse<LocalesRutaResponse> localesRuta(Long archivoId, Long rutaId) {
    return contextos.leer(
        log,
        "localesRuta id=" + archivoId + " ruta=" + rutaId,
        () -> {
          List<LocalesRutaResponse.Local> locales = lotes.localesDeRuta(archivoId, rutaId);
          if (locales.isEmpty()) {
            if (!lotes.rutaDelArchivo(archivoId, rutaId)) {
              throw new RecursoNoEncontradoException("La ruta no pertenece a este registro.");
            }
            return new LocalesRutaResponse(rutaId, false, false, List.of());
          }
          boolean truncado = locales.size() > SimulacionLotesRepository.MAX_LOCALES_DETALLE;
          return new LocalesRutaResponse(
              rutaId,
              true,
              truncado,
              truncado ? locales.subList(0, SimulacionLotesRepository.MAX_LOCALES_DETALLE) : locales);
        },
        "Locales de la ruta.");
  }

  public ApiResponse<List<RutaSimulacionResponse>> todasLasRutas(Long archivoId) {
    return contextos.leer(
        log,
        "todas las rutas id=" + archivoId,
        () -> {
          Contexto ctx = contextos.contexto(archivoId, Balanceo.LXV, false);
          List<RutaSimulacionResponse> todas = new ArrayList<>();
          Long despues = null;
          while (true) {
            Long desde = despues;
            // Solo las rutas de los clusters: las de DATA no se balancean ni van al reporte.
            Specification<RutaProyeccion> lote =
                (root, query, cb) ->
                    desde == null
                        ? cb.and(cb.equal(root.get("archivoId"), archivoId), cb.isNotNull(root.get("clusterId")))
                        : cb.and(
                            cb.equal(root.get("archivoId"), archivoId),
                            cb.isNotNull(root.get("clusterId")),
                            cb.greaterThan(root.get("id"), desde));
            List<RutaProyeccion> filas =
                rutaRepo.findBy(lote, (q) -> q.sortBy(Sort.by("id").ascending()).limit(LOTE_TODAS_RUTAS).all());
            filas.forEach((ruta) -> todas.add(aRuta(ctx, ruta)));
            if (filas.size() < LOTE_TODAS_RUTAS) {
              return todas;
            }
            despues = filas.getLast().getId();
          }
        },
        "Rutas del registro.");
  }

  /** Igual, solo con las rutas del balanceo (las suyas y las diarias). */
  public ApiResponse<RutasDashboardResponse> rutasDashboard(
      Long archivoId,
      Balanceo balanceo,
      int pagina,
      int tamano,
      String texto,
      TipoRuta tipoRuta,
      List<Long> chuteIds,
      LadoChute lado,
      Long clusterId,
      boolean soloCambios) {
    List<String> frecuencias = List.of(balanceo.name(), Balanceo.DIARIA);
    // Tope de página: un OFFSET enorme recorrería todo el índice del registro.
    int p = Math.min(Math.max(pagina, 1), MAX_PAGINA) - 1;
    int t = Math.min(Math.max(tamano, 1), MAX_TAMANO_PAGINA);
    boolean antes = lado == LadoChute.ANTES;
    // Cada lado agrupa por el cluster que la ruta tenía entonces.
    PageRequest pageable =
        PageRequest.of(
            p,
            t,
            Sort.by(antes ? "clusterOriginalId" : "clusterId", "codigoRuta", "id").ascending());
    String termino = Filtros.normalizar(texto);
    String patron = termino == null ? null : Filtros.escaparLike(termino) + "%";
    Specification<RutaProyeccion> spec =
        (root, query, cb) -> {
          List<Predicate> condiciones = new ArrayList<>();
          condiciones.add(cb.equal(root.get("archivoId"), archivoId));
          // Las rutas de DATA no se balancean: el dashboard no las cuenta.
          condiciones.add(cb.isNotNull(root.get("clusterId")));
          if (termino != null) {
            condiciones.add(codigoONombre(root, cb, termino));
          }
          if (tipoRuta != null) {
            condiciones.add(cb.equal(root.get("tipo"), tipoRuta));
          }
          condiciones.add(root.get(antes ? "chuteOriginalId" : "chuteId").in(chuteIds));
          condiciones.add(root.get("frecuencia").in(frecuencias));
          // Cada lado con el cluster que la ruta tenía entonces: antes, el original.
          if (clusterId != null) {
            condiciones.add(
                cb.equal(root.get(antes ? "clusterOriginalId" : "clusterId"), clusterId));
          }
          if (soloCambios) {
            condiciones.add(
                cb.or(cb.isTrue(root.get("movida")), cb.isTrue(root.get("clusterCambiado"))));
          }
          return cb.and(condiciones.toArray(Predicate[]::new));
        };
    return contextos.leer(
        log,
        "rutas dashboard id=" + archivoId,
        () -> {
          Contexto ctx = contextos.contexto(archivoId, balanceo, false);
          Page<RutaProyeccion> page = rutaRepo.findAll(spec, pageable);
          List<RutaSimulacionResponse> lista =
              page.getContent().stream().map((ruta) -> aRuta(ctx, ruta)).toList();
          ResumenRutasFiltro fila =
              rutaRepo.resumenFiltrado(
                  archivoId,
                  patron,
                  tipoRuta == null ? null : tipoRuta.name(),
                  chuteIds,
                  antes,
                  clusterId,
                  soloCambios,
                  frecuencias);
          ResumenRutasDashboardResponse resumen =
              new ResumenRutasDashboardResponse(
                  fila == null || fila.getRutas() == null ? 0 : fila.getRutas(),
                  fila == null || fila.getRutasB2c() == null ? 0 : fila.getRutasB2c(),
                  fila == null || fila.getRutasB2b() == null ? 0 : fila.getRutasB2b(),
                  fila == null || fila.getCambios() == null ? 0 : fila.getCambios(),
                  fila == null || fila.getBultos() == null ? BigDecimal.ZERO : fila.getBultos(),
                  fila == null || fila.getUnidades() == null
                      ? BigDecimal.ZERO
                      : fila.getUnidades(),
                  fila == null || fila.getLineas() == null ? BigDecimal.ZERO : fila.getLineas(),
                  fila == null || fila.getCod() == null ? 0 : fila.getCod().longValue());
          return new RutasDashboardResponse(resumen, PaginaResponse.de(page, lista));
        },
        "Rutas del dashboard.");
  }

  /**
   * Búsqueda de rutas: el número empieza con el texto o, desde {@link #MIN_BUSQUEDA_NOMBRE} letras,
   * el nombre lo contiene sin distinguir mayúsculas. Igual que el resumen del Dashboard
   * ({@code RutaProyeccionRepository.RESUMEN}).
   */
  static Predicate codigoONombre(Root<RutaProyeccion> root, CriteriaBuilder cb, String termino) {
    String patron = Filtros.escaparLike(termino) + "%";
    Predicate porCodigo = cb.like(root.get("codigoRuta"), patron, '\\');
    if (termino.length() < MIN_BUSQUEDA_NOMBRE) {
      return porCodigo;
    }
    return cb.or(
        porCodigo,
        cb.and(
            cb.isNotNull(root.get("nombre")),
            cb.like(cb.lower(root.get("nombre")), "%" + patron.toLowerCase(Locale.ROOT), '\\')));
  }

  private static RutaSimulacionResponse aRuta(Contexto ctx, RutaProyeccion ruta) {
    // En DATA (sin cluster) tipo, frecuencia y grupo van tal cual, aunque falten: no se balancea.
    boolean enData = ruta.getClusterId() == null;
    return new RutaSimulacionResponse(
        ruta.getId(),
        ruta.getChuteId(),
        ctx.nombreChute(ruta.getChuteId()),
        ruta.getChuteOriginalId(),
        ctx.nombreChute(ruta.getChuteOriginalId()),
        ruta.getClusterId(),
        enData ? null : ctx.nombreCluster(ruta.getClusterId()),
        ruta.getClusterOriginalId(),
        enData ? null : ctx.nombreCluster(ruta.getClusterOriginalId()),
        !enData && rutaEditable(ctx, ruta),
        ruta.getCodigoRuta(),
        ruta.getTipo() == null ? null : ruta.getTipo().name(),
        ruta.getTotalBultos(),
        ruta.getTotalUnidades(),
        ruta.getTotalLineas(),
        ruta.getConteoCod(),
        enData ? ruta.getGrupo() : grupo(ruta),
        enData ? ruta.getFrecuencia() : frecuencia(ruta),
        !enData && Balanceo.diaria(ruta.getFrecuencia()) && diariasFijas(ctx, ruta.getClusterId()),
        ruta.getDias(),
        ruta.getNombre());
  }

  /** DIARIA, LXV o MJS; las rutas sin dato (anteriores a las frecuencias) son diarias. */
  private static String frecuencia(RutaProyeccion ruta) {
    return ruta.getFrecuencia() == null ? Balanceo.DIARIA : ruta.getFrecuencia();
  }

  /**
   * La ruta puede cambiar de cluster en cada balanceo donde aparece (las diarias, en los tres): su
   * cluster y al menos otro siguen sin cerrar.
   */
  private static boolean rutaEditable(Contexto ctx, RutaProyeccion ruta) {
    for (Balanceo b : Balanceo.values()) {
      if (b.incluye(ruta.getFrecuencia())
          && !clusterEditable(ctx.parametrosDe(b), ruta.getClusterId())) {
        return false;
      }
    }
    return true;
  }
}
