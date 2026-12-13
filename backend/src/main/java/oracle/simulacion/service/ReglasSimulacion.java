package oracle.simulacion.service;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import oracle.common.exception.ConflictoException;
import oracle.common.exception.SolicitudInvalidaException;
import oracle.simulacion.model.ArchivoExcel;
import oracle.simulacion.model.Balanceo;
import oracle.simulacion.model.Cluster;
import oracle.simulacion.model.ParametroCluster;
import oracle.simulacion.model.RutaProyeccion;

/**
 * Reglas de la secuencia de clusters y de los balanceos (L-X-V, M-J-S y Diarias): qué cluster está en
 * curso, qué está cerrado y qué se puede cambiar. Solo miran el {@link Contexto}: no leen la base.
 */
final class ReglasSimulacion {

  private ReglasSimulacion() {}

  /** Ordena CHUTE 2 antes que CHUTE 10 (comparación natural, no lexicográfica). */
  static final Comparator<String> ORDEN_NATURAL =
      ReglasSimulacion::compararNatural;

  /**
   * Clusters en el orden de las olas (CL1 → CL2 → …): el orden en que se trabajan. Los vacíos se
   * saltan: no están en curso ni cuentan como anteriores o siguientes.
   */
  static List<Long> orden(Contexto ctx) {
    return ctx.parametrosCluster().keySet().stream()
        .filter(ctx.conRutas()::contains)
        .sorted(Comparator.comparing(ctx::nombreCluster, ORDEN_NATURAL))
        .toList();
  }

  /** Todos los clusters del escenario (también los vacíos), en orden natural (CL1, CL2…, CL10). */
  static List<Long> todosLosClusters(Contexto ctx) {
    Set<Long> ids = new LinkedHashSet<>();
    ctx.parametros().values().forEach((porCluster) -> ids.addAll(porCluster.keySet()));
    return ids.stream().sorted(Comparator.comparing(ctx::nombreCluster, ORDEN_NATURAL)).toList();
  }

  /** Primer cluster sin cerrar: el único que se puede trabajar. Null si todos están cerrados. */
  static Long enCurso(Contexto ctx) {
    return orden(ctx).stream().filter((id) -> !cerrado(ctx, id)).findFirst().orElse(null);
  }

  /** Primer cluster sin cerrar en ese balanceo (los tres avanzan juntos al cerrar). */
  static Long enCursoEn(Contexto ctx, Balanceo balanceo) {
    return enCurso(ctx.en(balanceo));
  }

  /** Cluster anterior en el orden de las olas; null para el primero. */
  static Long anterior(Contexto ctx, Long clusterId) {
    List<Long> orden = orden(ctx);
    int indice = orden.indexOf(clusterId);
    return indice <= 0 ? null : orden.get(indice - 1);
  }

  private static boolean cerrado(Contexto ctx, Long clusterId) {
    ParametroCluster parametro = ctx.parametrosCluster().get(clusterId);
    return parametro != null && ParametroCluster.ESTADO_CERRADO.equals(parametro.getEstado());
  }

  static boolean pendiente(ParametroCluster parametro) {
    return parametro == null || ParametroCluster.ESTADO_PENDIENTE.equals(parametro.getEstado());
  }

  /** Ya se balanceó algo del cluster (en cualquier balanceo) o está cerrado. */
  static boolean empezadoEnAlguno(Contexto ctx, Long clusterId) {
    return Arrays.stream(Balanceo.values()).anyMatch((b) -> !pendiente(ctx.parametro(b, clusterId)));
  }

  /** Estado del cluster en ese balanceo; PENDIENTE si no tiene fila. */
  static String estadoEn(Contexto ctx, Balanceo balanceo, Long clusterId) {
    ParametroCluster parametro = ctx.parametro(balanceo, clusterId);
    return parametro == null ? ParametroCluster.ESTADO_PENDIENTE : parametro.getEstado();
  }

  /**
   * PROYECCION si ningún cluster empezó; FINALIZADO con todos cerrados; si no,
   * EN_PROCESO.
   */
  static void actualizarEstado(Contexto ctx) {
    // El registro termina cuando los tres balanceos cerraron todos sus clusters (los vacíos no
    // cuentan: se saltan en el balanceo).
    List<ParametroCluster> clusters = new ArrayList<>();
    ctx.parametros()
        .values()
        .forEach(
            (porCluster) ->
                porCluster.forEach(
                    (id, parametro) -> {
                      if (ctx.conRutas().contains(id)) {
                        clusters.add(parametro);
                      }
                    }));
    if (!clusters.isEmpty()
        && clusters.stream().allMatch((p) -> ParametroCluster.ESTADO_CERRADO.equals(p.getEstado()))) {
      ctx.archivo().setEstado(ArchivoExcel.ESTADO_FINALIZADO);
    } else if (clusters.stream()
        .anyMatch((p) -> !ParametroCluster.ESTADO_PENDIENTE.equals(p.getEstado()))) {
      ctx.archivo().setEstado(ArchivoExcel.ESTADO_EN_PROCESO);
    } else {
      ctx.archivo().setEstado(ArchivoExcel.ESTADO_PROYECCION);
    }
  }

  static ParametroCluster parametroCluster(Contexto ctx, Long clusterId) {
    ParametroCluster parametro = ctx.parametrosCluster().get(clusterId);
    if (parametro == null) {
      throw new SolicitudInvalidaException(
          "El cluster " + clusterId + " no pertenece al registro.");
    }
    return parametro;
  }

  /**
   * Solo se trabaja el cluster en curso: los anteriores están cerrados (hay que
   * reabrirlos) y los siguientes esperan a que se cierre este.
   */
  static ParametroCluster exigirEnCurso(Contexto ctx, Long clusterId) {
    ParametroCluster parametro = parametroCluster(ctx, clusterId);
    Long enCurso = enCurso(ctx);
    if (!clusterId.equals(enCurso)) {
      throw new ConflictoException(
          cerrado(ctx, clusterId)
              ? ctx.nombreCluster(clusterId) + " está cerrado: reábrelo para cambiarlo."
              : ctx.nombreCluster(clusterId)
                  + " se habilita cuando cierres "
                  + ctx.nombreCluster(enCurso)
                  + ".");
    }
    return parametro;
  }

  /**
   * Cambiar a mano una ruta exige su cluster abierto en cada balanceo donde aparece (una diaria
   * cambia también en los dos días).
   */
  static void exigirAbiertoEn(Contexto ctx, List<Balanceo> balanceos, Long clusterId, String accion) {
    for (Balanceo b : balanceos) {
      ParametroCluster parametro = ctx.parametro(b, clusterId);
      if (parametro != null && ParametroCluster.ESTADO_CERRADO.equals(parametro.getEstado())) {
        throw new ConflictoException(
            ctx.nombreCluster(clusterId) + " está cerrado: reábrelo para " + accion + ".");
      }
    }
  }

  /**
   * Un cluster vacío entra a la secuencia del balanceo al recibir rutas (desde DATA o desde otro
   * cluster): no puede quedar antes de uno que ya empezó, porque cada cluster trabaja con la
   * dotación del anterior (CL1 → CL2 → …).
   */
  static void exigirOrdenAlLlenar(Contexto ctx, Long destino) {
    if (ctx.conRutas().contains(destino)) {
      return;
    }
    List<Long> todos = todosLosClusters(ctx);
    int indice = todos.indexOf(destino);
    for (Long siguiente : todos.subList(indice + 1, todos.size())) {
      if (ctx.conRutas().contains(siguiente) && empezadoEnAlguno(ctx, siguiente)) {
        throw new ConflictoException(
            ctx.nombreCluster(destino) + " va antes de " + ctx.nombreCluster(siguiente)
                + ", que ya empezó a balancearse: usa un cluster posterior o restablece "
                + ctx.nombreCluster(siguiente) + ".");
      }
    }
  }

  /** La ruta puede cambiar de cluster: el suyo y al menos otro siguen sin cerrar. */
  static boolean clusterEditable(Map<Long, ParametroCluster> parametros, Long clusterId) {
    ParametroCluster propio = parametros.get(clusterId);
    if (propio == null || ParametroCluster.ESTADO_CERRADO.equals(propio.getEstado())) {
      return false;
    }
    return parametros.entrySet().stream()
        .anyMatch(
            (e) ->
                !e.getKey().equals(clusterId)
                    && !ParametroCluster.ESTADO_CERRADO.equals(e.getValue().getEstado()));
  }

  /**
   * Las rutas diarias del cluster ya están fijas: su balanceo (Diarias) ya las acomodó y desde ahí
   * el automático de L-X-V y M-J-S no las mueve. A mano sí se mueven. Se liberan al restablecer el
   * cluster.
   */
  static boolean diariasFijas(Contexto ctx, Long clusterId) {
    return !pendiente(ctx.parametro(Balanceo.DIA, clusterId));
  }

  /** Algún cluster ya se balanceó (en cualquier balanceo): el buff ya no se puede cambiar. */
  static boolean buffBloqueado(Contexto ctx) {
    return ctx.parametros().values().stream()
        .flatMap((porCluster) -> porCluster.values().stream())
        .anyMatch((p) -> !pendiente(p));
  }

  /** La ruta (o el agregado) de esa frecuencia aparece en el balanceo del contexto. */
  static boolean visible(Contexto ctx, String frecuencia) {
    return ctx.balanceo().incluye(frecuencia);
  }

  /** Balanceos donde aparece la ruta: una diaria, en los tres; las de un día, solo en ese. */
  static List<Balanceo> balanceosDe(RutaProyeccion ruta) {
    return Arrays.stream(Balanceo.values()).filter((b) -> b.incluye(ruta.getFrecuencia())).toList();
  }

  /** El día tiene carga: rutas propias o diarias (que salen los dos días). */
  static boolean participa(Map<Balanceo, Long> propias, Balanceo dia) {
    return propias.get(dia) > 0 || propias.get(Balanceo.DIA) > 0;
  }

  /** Grupo de la ruta; «» si no tiene (no ocurre con rutas del Excel). */
  static String grupo(RutaProyeccion ruta) {
    return ruta.getGrupo() == null ? "" : ruta.getGrupo();
  }

  static String nombres(Contexto ctx, Collection<Long> clusterIds) {
    return clusterIds.stream().map(ctx::nombreCluster).collect(Collectors.joining(", "));
  }

  /** «CHUTE 20» para los mensajes, aunque el catálogo lo guarde como «20». */
  static String etiquetaChute(Contexto ctx, Long chuteId) {
    String nombre = ctx.nombreChute(chuteId);
    return nombre != null && nombre.trim().toUpperCase(java.util.Locale.ROOT).startsWith("CHUTE")
        ? nombre
        : "CHUTE " + nombre;
  }

  /** Grupos en orden natural (1, 2, 10…): ya no hay prioridad elegida a mano. */
  static List<String> ordenNatural(Collection<String> grupos) {
    return grupos.stream().sorted(ORDEN_NATURAL).toList();
  }

  /** Orden natural (CHUTE 2 antes que CHUTE 10); también lo usa el reporte. */
  static int compararNatural(String a, String b) {
    int i = 0;
    int j = 0;
    while (i < a.length() && j < b.length()) {
      char ca = a.charAt(i);
      char cb = b.charAt(j);
      if (Character.isDigit(ca) && Character.isDigit(cb)) {
        int inicioA = i;
        int inicioB = j;
        while (i < a.length() && Character.isDigit(a.charAt(i))) {
          i++;
        }
        while (j < b.length() && Character.isDigit(b.charAt(j))) {
          j++;
        }
        String numeroA = a.substring(inicioA, i).replaceFirst("^0+(?!$)", "");
        String numeroB = b.substring(inicioB, j).replaceFirst("^0+(?!$)", "");
        int comparacion = Integer.compare(numeroA.length(), numeroB.length());
        if (comparacion != 0) {
          return comparacion;
        }
        comparacion = numeroA.compareTo(numeroB);
        if (comparacion != 0) {
          return comparacion;
        }
      } else {
        int comparacion = Character.compare(Character.toUpperCase(ca), Character.toUpperCase(cb));
        if (comparacion != 0) {
          return comparacion;
        }
        i++;
        j++;
      }
    }
    return Integer.compare(a.length() - i, b.length() - j);
  }
}
