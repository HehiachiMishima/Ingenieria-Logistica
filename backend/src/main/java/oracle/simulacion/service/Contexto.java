package oracle.simulacion.service;

import java.util.Map;
import java.util.Set;
import oracle.simulacion.model.ArchivoExcel;
import oracle.simulacion.model.Balanceo;
import oracle.simulacion.model.Chute;
import oracle.simulacion.model.Cluster;
import oracle.simulacion.model.OperarioOla;
import oracle.simulacion.model.ParametroChute;
import oracle.simulacion.model.ParametroCluster;
import oracle.simulacion.model.SimulacionConfig;

// ------------------------------------------------------------------
// Contexto y respuestas
// ------------------------------------------------------------------

/**
 * Registro, velocidad, parámetros, operarios por ola y nombres de catálogo
 * (sin rutas). operariosOla solo tiene las olas LISTO o CERRADO.
 */
record Contexto(
    ArchivoExcel archivo,
    /** Balanceo en que se trabaja (L-X-V, M-J-S o Diarias). */
    Balanceo balanceo,
    SimulacionConfig config,
    /** Parámetros de cada cluster en cada balanceo (las mismas entidades en toda vista). */
    Map<Balanceo, Map<Long, ParametroCluster>> parametros,
    Map<Long, ParametroChute> parametrosChute,
    /** Operarios de las olas de cada día (Diarias no tiene). */
    Map<Balanceo, Map<Par, OperarioOla>> olas,
    Map<Long, String> clusters,
    Map<Long, String> chutes,
    /** Chutes del plano agregados en memoria (sin fila en parametros_chutes). */
    Set<Long> chutesAgregados,
    /**
     * Clusters con alguna ruta. Uno vacío (recién agregado o que devolvió sus rutas a DATA) se
     * salta en el balanceo. Se puede corregir en memoria tras mover rutas (DATA).
     */
    Set<Long> conRutas) {

  /** El mismo registro visto desde otro balanceo (sin volver a leer nada). */
  Contexto en(Balanceo otro) {
    return otro == balanceo
        ? this
        : new Contexto(
            archivo, otro, config, parametros, parametrosChute, olas, clusters, chutes,
            chutesAgregados, conRutas);
  }

  /** Parámetros de los clusters en este balanceo. */
  Map<Long, ParametroCluster> parametrosCluster() {
    return parametros.get(balanceo);
  }

  Map<Long, ParametroCluster> parametrosDe(Balanceo b) {
    return parametros.get(b);
  }

  /** Fila del cluster en ese balanceo; null si no existe (se trata como pendiente). */
  ParametroCluster parametro(Balanceo b, Long clusterId) {
    return parametros.get(b).get(clusterId);
  }

  /** Operarios de las olas de este balanceo. */
  Map<Par, OperarioOla> operariosOla() {
    return olas.get(balanceo);
  }

  String nombreCluster(Long id) {
    return clusters.getOrDefault(id, "Cluster " + id);
  }

  String nombreChute(Long id) {
    return id == null ? null : chutes.getOrDefault(id, "Chute " + id);
  }
}
