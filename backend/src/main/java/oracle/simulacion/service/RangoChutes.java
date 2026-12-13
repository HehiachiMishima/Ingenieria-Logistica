package oracle.simulacion.service;

import static oracle.simulacion.service.ReglasSimulacion.etiquetaChute;
import static oracle.simulacion.service.ReglasSimulacion.grupo;

import java.util.Arrays;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import oracle.common.exception.SolicitudInvalidaException;
import oracle.simulacion.model.Balanceo;
import oracle.simulacion.model.ParametroCluster;
import oracle.simulacion.model.RutaProyeccion;
import oracle.simulacion.request.BalanceoRequest;
import org.springframework.stereotype.Component;

/** Chutes que usa el balanceo de un cluster: el rango elegido o guardado, los buff y los que exigen sus grupos. */
@Component
class RangoChutes {

  private final ContextoSimulacion contextos;

  RangoChutes(ContextoSimulacion contextos) {
    this.contextos = contextos;
  }

  /**
   * Chutes del rango de balanceo en el orden natural de las columnas (CHUTE 2
   * antes que CHUTE 10), «desde» y «hasta» incluidos; invertidos se toman al
   * revés. Sin pedido, el último rango guardado del cluster si sus chutes siguen
   * en el registro; si no hay ninguno, null (se nivela entre los que ya usa).
   */
  List<Long> rangoDeBalanceo(
      Contexto ctx, ParametroCluster parametro, BalanceoRequest solicitud) {
    // El cliente manda {} cuando no hay rango: equivale a no mandarlo.
    BalanceoRequest pedido = solicitud == null || solicitud.sinRango() ? null : solicitud;
    if (pedido != null && (pedido.chuteDesdeId() == null || pedido.chuteHastaId() == null)) {
      throw new SolicitudInvalidaException("Elige el chute inicial y el final del rango.");
    }
    Long desde = pedido != null ? pedido.chuteDesdeId() : parametro.getChuteDesdeId();
    Long hasta = pedido != null ? pedido.chuteHastaId() : parametro.getChuteHastaId();
    if (desde == null || hasta == null) {
      return null;
    }
    for (Long chute : List.of(desde, hasta)) {
      if (!ctx.parametrosChute().containsKey(chute) || contextos.fueraDelAutomatico(ctx, chute)) {
        if (pedido == null) {
          // El rango guardado ya no sirve (el chute salió del registro, se
          // puso fuera de servicio o se bloqueó): se ignora.
          return null;
        }
        if (contextos.bloqueado(ctx, chute)) {
          throw new SolicitudInvalidaException(
              "El " + etiquetaChute(ctx, chute) + " está fuera de servicio: elige otro chute para el rango.");
        }
        if (contextos.manual(ctx, chute)) {
          throw new SolicitudInvalidaException(
              "El " + etiquetaChute(ctx, chute)
                  + " está bloqueado (solo a mano): elige otro chute para el rango.");
        }
        throw new SolicitudInvalidaException("El chute " + chute + " no pertenece al registro.");
      }
    }
    // Los fuera de servicio y los bloqueados no cuentan: «desde 18 hasta 22» reparte en 18 y 22.
    List<Long> ordenados =
        ctx.parametrosChute().keySet().stream()
            .filter((chute) -> !contextos.fueraDelAutomatico(ctx, chute))
            .sorted(Comparator.comparing(ctx::nombreChute, PlanoChutes.ORDEN))
            .toList();
    int a = ordenados.indexOf(desde);
    int b = ordenados.indexOf(hasta);
    return List.copyOf(ordenados.subList(Math.min(a, b), Math.max(a, b) + 1));
  }

  /** Rango que ya usó un cluster (en el otro balanceo); null si no eligió ninguno. */
  List<Long> rangoGuardado(Contexto ctx, ParametroCluster parametro) {
    return parametro == null
        ? null
        : chutesEntre(ctx, parametro.getChuteDesdeId(), parametro.getChuteHastaId());
  }

  /**
   * Chutes entre «desde» y «hasta» (incluidos) en el orden de las columnas, sin los bloqueados.
   * Null si falta alguno o ya no es del registro.
   */
  private List<Long> chutesEntre(Contexto ctx, Long desde, Long hasta) {
    if (desde == null || hasta == null) {
      return null;
    }
    List<Long> ordenados =
        ctx.parametrosChute().keySet().stream()
            .filter((chute) -> !contextos.fueraDelAutomatico(ctx, chute))
            .sorted(Comparator.comparing(ctx::nombreChute, PlanoChutes.ORDEN))
            .toList();
    int a = ordenados.indexOf(desde);
    int b = ordenados.indexOf(hasta);
    if (a < 0 || b < 0) {
      return null;
    }
    return List.copyOf(ordenados.subList(Math.min(a, b), Math.max(a, b) + 1));
  }

  /** Chutes con buff del registro que se pueden usar (ni fuera de servicio ni bloqueados). */
  Set<Long> chutesConBuff(Contexto ctx) {
    return ctx.parametrosChute().entrySet().stream()
        .filter((e) -> e.getValue().isBuff() && !contextos.fueraDelAutomatico(ctx, e.getKey()))
        .map(Map.Entry::getKey)
        .collect(Collectors.toSet());
  }

  /** Chutes que ya usan esas rutas (sin fuera de servicio ni bloqueados), en el orden de las columnas. */
  List<Long> chutesQueUsan(Contexto ctx, List<RutaProyeccion> rutas) {
    return rutas.stream()
        .map(RutaProyeccion::getChuteId)
        .filter((chute) -> chute != null && ctx.parametrosChute().containsKey(chute) && !contextos.fueraDelAutomatico(ctx, chute))
        .distinct()
        .sorted(Comparator.comparing(ctx::nombreChute, PlanoChutes.ORDEN))
        .toList();
  }

  /** Cada grupo necesita al menos un chute del rango. */
  static void exigirChutesParaGrupos(String nombre, int chutes, int grupos) {
    if (chutes < grupos) {
      throw new SolicitudInvalidaException(
          "El rango tiene "
              + chutes
              + " chute(s) que se pueden usar y "
              + nombre
              + " tiene "
              + grupos
              + " grupos: cada grupo necesita al menos un chute. Amplía el rango.");
    }
  }

  /** Grupos de esas rutas (sin repetir). */
  static Set<String> gruposDe(List<RutaProyeccion> rutas) {
    Set<String> grupos = new LinkedHashSet<>();
    rutas.forEach((r) -> grupos.add(grupo(r)));
    return grupos;
  }

  /**
   * Lo más que pide una sola frecuencia del cluster (Diarias, L-X-V o M-J-S, cada una por su
   * cuenta): sus grupos o sus rutas. El rango necesita un chute por grupo de la frecuencia con más
   * grupos, y ninguna frecuencia llena más chutes que sus rutas.
   */
  static int maximoPorFrecuencia(List<RutaProyeccion> rutas, boolean grupos) {
    Map<Balanceo, Set<String>> gruposPor = new EnumMap<>(Balanceo.class);
    Map<Balanceo, Integer> rutasPor = new EnumMap<>(Balanceo.class);
    for (RutaProyeccion ruta : rutas) {
      Balanceo dueno = Arrays.stream(Balanceo.values()).filter((b) -> b.mueve(ruta.getFrecuencia())).findFirst().orElse(null);
      if (dueno == null) {
        continue;
      }
      gruposPor.computeIfAbsent(dueno, (b) -> new HashSet<>()).add(grupo(ruta));
      rutasPor.merge(dueno, 1, Integer::sum);
    }
    return grupos
        ? gruposPor.values().stream().mapToInt(Set::size).max().orElse(0)
        : rutasPor.values().stream().mapToInt(Integer::intValue).max().orElse(0);
  }
}
