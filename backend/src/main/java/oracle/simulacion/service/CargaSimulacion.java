package oracle.simulacion.service;

import static oracle.simulacion.service.CalculoSimulacion.ceroSiNulo;
import static oracle.simulacion.service.ReglasSimulacion.visible;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import oracle.simulacion.model.Balanceo;
import oracle.simulacion.repository.CambioClusterRutas;
import oracle.simulacion.repository.CargaGrupo;
import oracle.simulacion.repository.CargaRutas;
import oracle.simulacion.repository.MovimientoRutas;
import oracle.simulacion.repository.RutaProyeccionRepository;
import oracle.simulacion.repository.RutasMovidasCluster;
import org.springframework.stereotype.Component;

/** Agregados de rutas por (cluster, chute) de un registro, con las frecuencias de cada balanceo ya sumadas. */
@Component
class CargaSimulacion {

  private final RutaProyeccionRepository rutaRepo;

  CargaSimulacion(RutaProyeccionRepository rutaRepo) {
    this.rutaRepo = rutaRepo;
  }

  /** Carga por (cluster, chute) de las rutas del balanceo (las suyas y las diarias). */
  List<CargaRutas> cargaVisible(Contexto ctx) {
    return sumarCarga(ctx, rutaRepo.cargaPorArchivo(ctx.archivo().getId()));
  }

  /** Carga original por (cluster original, chute original) de las rutas del balanceo. */
  List<CargaRutas> cargaOriginalVisible(Contexto ctx) {
    return sumarCarga(ctx, rutaRepo.cargaOriginalPorArchivo(ctx.archivo().getId()));
  }

  /** Une las filas de las frecuencias visibles de un mismo (cluster, chute). */
  static List<CargaRutas> sumarCarga(Contexto ctx, List<CargaRutas> filas) {
    Map<Par, Carga> unidas = new LinkedHashMap<>();
    for (CargaRutas fila : filas) {
      if (!visible(ctx, fila.getFrecuencia())) {
        continue;
      }
      unidas.merge(
          new Par(fila.getClusterId(), fila.getChuteId()), Carga.de(fila), Carga::sumar);
    }
    return List.copyOf(unidas.values());
  }

  /**
   * Carga por (cluster, grupo, chute). Con {@code todas}, de las tres frecuencias: los tramos de
   * grupo son del cluster y valen para los dos balanceos, así que se reparten por toda su carga.
   */
  List<CargaGrupo> cargaGrupos(Contexto ctx, boolean todas) {
    Map<String, CargaGrupoUnida> unidas = new LinkedHashMap<>();
    for (CargaGrupo fila : rutaRepo.cargaPorGrupo(ctx.archivo().getId())) {
      if (!todas && !visible(ctx, fila.getFrecuencia())) {
        continue;
      }
      String clave = fila.getClusterId() + "\u0000" + fila.getGrupo() + "\u0000" + fila.getChuteId();
      unidas.merge(clave, CargaGrupoUnida.de(fila), CargaGrupoUnida::sumar);
    }
    return List.copyOf(unidas.values());
  }

  /** Rutas movidas (chute original → actual) del balanceo. */
  List<MovimientoRutas> movimientosVisibles(Contexto ctx, Long clusterId) {
    Map<String, MovimientoUnido> unidos = new LinkedHashMap<>();
    for (MovimientoRutas fila : rutaRepo.movimientosPorArchivo(ctx.archivo().getId(), clusterId)) {
      if (visible(ctx, fila.getFrecuencia())) {
        unidos.merge(
            fila.getOrigen() + ":" + fila.getDestino(), MovimientoUnido.de(fila), MovimientoUnido::sumar);
      }
    }
    return List.copyOf(unidos.values());
  }

  /** Rutas cambiadas de cluster (original → actual) del balanceo. */
  List<CambioClusterRutas> cambiosClusterVisibles(Contexto ctx) {
    Map<String, CambioUnido> unidos = new LinkedHashMap<>();
    for (CambioClusterRutas fila : rutaRepo.cambiosClusterPorArchivo(ctx.archivo().getId())) {
      if (visible(ctx, fila.getFrecuencia())) {
        unidos.merge(fila.getOrigen() + ":" + fila.getDestino(), CambioUnido.de(fila), CambioUnido::sumar);
      }
    }
    return List.copyOf(unidos.values());
  }

  /** Rutas movidas de cada cluster en el balanceo. */
  Map<Long, Integer> movidasPorCluster(Contexto ctx) {
    Map<Long, Integer> resultado = new HashMap<>();
    for (RutasMovidasCluster fila : rutaRepo.rutasMovidasPorCluster(ctx.archivo().getId())) {
      if (visible(ctx, fila.getFrecuencia())) {
        resultado.merge(fila.getClusterId(), Math.toIntExact(fila.getRutas()), Integer::sum);
      }
    }
    return resultado;
  }

  /** Rutas propias del cluster en cada balanceo (las diarias son de {@link Balanceo#DIA}). */
  Map<Balanceo, Long> rutasPropias(Long archivoId, Long clusterId) {
    long[] n =
        rutasPorFrecuencia(rutaRepo.cargaPorArchivo(archivoId))
            .getOrDefault(clusterId, new long[3]);
    if (n[0] + n[1] + n[2] == 0) {
      // Un cluster nunca queda sin rutas: sin datos de carga no se omite nada (se exige todo).
      return Map.of(Balanceo.DIA, 1L, Balanceo.LXV, 1L, Balanceo.MJS, 1L);
    }
    return Map.of(Balanceo.DIA, n[0], Balanceo.LXV, n[1], Balanceo.MJS, n[2]);
  }

  /**
   * Rutas propias de cada cluster por frecuencia: [diarias, L-X-V, M-J-S]. Sale de la carga cruda
   * (una fila por cluster, chute y frecuencia), sin otra consulta.
   */
  static Map<Long, long[]> rutasPorFrecuencia(List<CargaRutas> cruda) {
    Map<Long, long[]> resultado = new HashMap<>();
    for (CargaRutas fila : cruda) {
      if (fila.getRutas() == null || fila.getRutas() == 0) {
        continue;
      }
      Balanceo dueno = Balanceo.deRuta(fila.getFrecuencia());
      int i = dueno == Balanceo.DIA ? 0 : dueno == Balanceo.LXV ? 1 : 2;
      resultado.computeIfAbsent(fila.getClusterId(), (id) -> new long[3])[i] += fila.getRutas();
    }
    return resultado;
  }

  /** Carga de un (cluster, chute) con las frecuencias de un balanceo ya sumadas. */
  private record Carga(
      Long clusterId,
      Long chuteId,
      long rutas,
      BigDecimal bultos,
      BigDecimal unidades,
      BigDecimal lineas,
      BigDecimal cod)
      implements CargaRutas {

    static Carga de(CargaRutas fila) {
      return new Carga(
          fila.getClusterId(),
          fila.getChuteId(),
          ceroSiNulo(fila.getRutas()),
          ceroSiNulo(fila.getBultos()),
          ceroSiNulo(fila.getUnidades()),
          ceroSiNulo(fila.getLineas()),
          ceroSiNulo(fila.getCod()));
    }

    Carga sumar(Carga otra) {
      return new Carga(
          clusterId,
          chuteId,
          rutas + otra.rutas,
          bultos.add(otra.bultos),
          unidades.add(otra.unidades),
          lineas.add(otra.lineas),
          cod.add(otra.cod));
    }

    @Override
    public Long getClusterId() {
      return clusterId;
    }

    @Override
    public Long getChuteId() {
      return chuteId;
    }

    @Override
    public Long getRutas() {
      return rutas;
    }

    @Override
    public BigDecimal getBultos() {
      return bultos;
    }

    @Override
    public BigDecimal getUnidades() {
      return unidades;
    }

    @Override
    public BigDecimal getLineas() {
      return lineas;
    }

    @Override
    public BigDecimal getCod() {
      return cod;
    }

    @Override
    public String getFrecuencia() {
      return null;
    }
  }

  private record CargaGrupoUnida(Long clusterId, String grupo, Long chuteId, long rutas, BigDecimal bultos)
      implements CargaGrupo {

    static CargaGrupoUnida de(CargaGrupo fila) {
      return new CargaGrupoUnida(
          fila.getClusterId(),
          fila.getGrupo(),
          fila.getChuteId(),
          ceroSiNulo(fila.getRutas()),
          ceroSiNulo(fila.getBultos()));
    }

    CargaGrupoUnida sumar(CargaGrupoUnida otra) {
      return new CargaGrupoUnida(clusterId, grupo, chuteId, rutas + otra.rutas, bultos.add(otra.bultos));
    }

    @Override
    public Long getClusterId() {
      return clusterId;
    }

    @Override
    public String getGrupo() {
      return grupo;
    }

    @Override
    public Long getChuteId() {
      return chuteId;
    }

    @Override
    public Long getRutas() {
      return rutas;
    }

    @Override
    public BigDecimal getBultos() {
      return bultos;
    }

    @Override
    public String getFrecuencia() {
      return null;
    }
  }

  private record MovimientoUnido(Long origen, Long destino, long rutas) implements MovimientoRutas {

    static MovimientoUnido de(MovimientoRutas fila) {
      return new MovimientoUnido(fila.getOrigen(), fila.getDestino(), ceroSiNulo(fila.getRutas()));
    }

    MovimientoUnido sumar(MovimientoUnido otro) {
      return new MovimientoUnido(origen, destino, rutas + otro.rutas);
    }

    @Override
    public Long getOrigen() {
      return origen;
    }

    @Override
    public Long getDestino() {
      return destino;
    }

    @Override
    public Long getRutas() {
      return rutas;
    }

    @Override
    public String getFrecuencia() {
      return null;
    }
  }

  private record CambioUnido(
      Long origen,
      Long destino,
      long rutas,
      BigDecimal bultos,
      BigDecimal unidades,
      BigDecimal lineas,
      BigDecimal cod)
      implements CambioClusterRutas {

    static CambioUnido de(CambioClusterRutas fila) {
      return new CambioUnido(
          fila.getOrigen(),
          fila.getDestino(),
          ceroSiNulo(fila.getRutas()),
          ceroSiNulo(fila.getBultos()),
          ceroSiNulo(fila.getUnidades()),
          ceroSiNulo(fila.getLineas()),
          ceroSiNulo(fila.getCod()));
    }

    CambioUnido sumar(CambioUnido otro) {
      return new CambioUnido(
          origen,
          destino,
          rutas + otro.rutas,
          bultos.add(otro.bultos),
          unidades.add(otro.unidades),
          lineas.add(otro.lineas),
          cod.add(otro.cod));
    }

    @Override
    public Long getOrigen() {
      return origen;
    }

    @Override
    public Long getDestino() {
      return destino;
    }

    @Override
    public Long getRutas() {
      return rutas;
    }

    @Override
    public BigDecimal getBultos() {
      return bultos;
    }

    @Override
    public BigDecimal getUnidades() {
      return unidades;
    }

    @Override
    public BigDecimal getLineas() {
      return lineas;
    }

    @Override
    public BigDecimal getCod() {
      return cod;
    }

    @Override
    public String getFrecuencia() {
      return null;
    }
  }
}
