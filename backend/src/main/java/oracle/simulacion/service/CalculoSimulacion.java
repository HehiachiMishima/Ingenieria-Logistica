package oracle.simulacion.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import oracle.simulacion.model.ParametroChute;
import oracle.simulacion.model.ParametroCluster;
import oracle.simulacion.repository.CargaRutas;
import oracle.simulacion.request.Limites;

/** Cuentas de la simulación: horas, operarios por chute, topes y diferencias de bultos. Sin acceso a la base. */
final class CalculoSimulacion {

  private CalculoSimulacion() {}

  static final BigDecimal TOLERANCIA = new BigDecimal("0.01");
  /**
   * Marca interna para un chute con carga pero sin operarios. No es una hora
   * real: se traduce a {@code null} en las respuestas para que la interfaz
   * muestre «sin operarios» en lugar de un tiempo inventado.
   */
  static final BigDecimal SIN_OPERARIOS = new BigDecimal("1E+30");
  private static final int ESCALA = 4;

  record Estadistica(
      long rutas, BigDecimal bultos, BigDecimal unidades, BigDecimal lineas, long cod) {
    static final Estadistica VACIA =
        new Estadistica(0, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, 0);

    Estadistica sumar(Estadistica otra) {
      return new Estadistica(
          rutas + otra.rutas,
          bultos.add(otra.bultos),
          unidades.add(otra.unidades),
          lineas.add(otra.lineas),
          cod + otra.cod);
    }

    int codEntero() {
      return (int) Math.min(Integer.MAX_VALUE, cod);
    }
  }

  /** Convierte una fila agregada de rutas en los totales que usa el dashboard. */
  static Estadistica estadistica(CargaRutas fila) {
    return new Estadistica(
        fila.getRutas(), fila.getBultos(), fila.getUnidades(), fila.getLineas(), cod(fila.getCod()));
  }

  /**
   * Horas = bultos / (velocidad × operarios). Sin bultos no hay tiempo (0);
   * con bultos pero sin operarios se devuelve la marca {@link #SIN_OPERARIOS}.
   */
  static BigDecimal horas(BigDecimal bultos, BigDecimal velocidad, int operarios) {
    if (bultos == null || bultos.signum() == 0) {
      return BigDecimal.ZERO;
    }
    if (operarios <= 0) {
      return SIN_OPERARIOS;
    }
    return bultos.divide(
        velocidad.multiply(BigDecimal.valueOf(operarios)), ESCALA, RoundingMode.HALF_UP);
  }

  /** Suma de tiempos que conserva la marca «sin operarios» si alguno la tiene. */
  static BigDecimal sumarHoras(BigDecimal a, BigDecimal b) {
    return sinOperarios(a) || sinOperarios(b) ? SIN_OPERARIOS : a.add(b);
  }

  /** Convierte la marca interna «sin operarios» en null para la respuesta. */
  static BigDecimal anulable(BigDecimal horas) {
    return sinOperarios(horas) ? null : horas;
  }

  static boolean sinOperarios(BigDecimal horas) {
    return horas != null && horas.compareTo(SIN_OPERARIOS) == 0;
  }

  /** Texto de un tiempo para mensajes: «sin operarios» si no hay cálculo posible. */
  static String textoHoras(BigDecimal horas) {
    return sinOperarios(horas)
        ? "sin operarios"
        : horas.setScale(2, RoundingMode.HALF_UP).toPlainString() + " h";
  }

  /** La consulta agrega COD como decimal; los contadores del balanceo son enteros. */
  static long cod(BigDecimal valor) {
    return valor == null ? 0 : valor.longValue();
  }

  static BigDecimal ceroSiNulo(BigDecimal valor) {
    return valor == null ? BigDecimal.ZERO : valor;
  }

  static long ceroSiNulo(Long valor) {
    return valor == null ? 0 : valor;
  }

  static Map<Long, BigDecimal> limites(Contexto ctx) {
    Map<Long, BigDecimal> limites = new HashMap<>();
    ctx.parametrosCluster()
        .forEach(
            (id, p) -> limites.put(id, p.getLimiteHoras() == null ? BigDecimal.ZERO : p.getLimiteHoras()));
    return limites;
  }

  /** Base de cada chute: los operarios que fijó el usuario. */
  static Map<Long, Integer> operariosBase(Contexto ctx) {
    Map<Long, Integer> operarios = new HashMap<>();
    ctx.parametrosChute().forEach((id, p) -> operarios.put(id, base(p)));
    return operarios;
  }

  static int base(ParametroChute p) {
    return p.getOperarios() == null ? ParametroChute.OPERARIOS_INICIALES : p.getOperarios();
  }

  /** Operarios de cada chute en la ola de un cluster (vacío si la ola no los tiene). */
  static Map<Long, Integer> operariosDeOla(Contexto ctx, Long clusterId) {
    Map<Long, Integer> resultado = new HashMap<>();
    ctx.operariosOla()
        .forEach(
            (par, ola) -> {
              if (par.clusterId().equals(clusterId)) {
                resultado.put(par.chuteId(), ola.getOperarios());
              }
            });
    return resultado;
  }

  /**
   * Máximo de operarios en un chute que aplica el balanceo: el que definió el
   * usuario o, si no hay, todo el equipo (la ola reparte a su gente entre sus
   * chutes según la carga).
   */
  static int topePorChute(Contexto ctx, Map<Long, Integer> operarios) {
    return topePorChute(ctx, operariosMaximos(ctx, operarios));
  }

  /** Tope por chute para una ola de esa cantidad: el definido o, si no hay, toda la ola. */
  static int topePorChute(Contexto ctx, int equipo) {
    Integer definido = ctx.config().getOperariosPorChute();
    if (definido != null && definido > 0) {
      return Math.min(definido, Limites.MAX_OPERARIOS);
    }
    return Math.max(1, Math.min(Limites.MAX_OPERARIOS, equipo));
  }

  /** 0 o nulo: sin tope propio (así se guarda y se muestra). */
  static Integer sinTope(Integer valor) {
    return valor == null || valor <= 0 ? null : valor;
  }

  /**
   * Operarios de referencia cuando no se mira una ola concreta (resumen del
   * dashboard y tope «sin tope» de la vista): la ola más grande que ya eligió
   * su cantidad o, si ninguna lo hizo, la suma de la base de los chutes. Ya no
   * existe un equipo del registro: `operarios_maximos` queda sin uso.
   */
  static int operariosMaximos(Contexto ctx, Map<Long, Integer> operarios) {
    int mayorOla =
        ctx.parametrosCluster().values().stream()
            .map(ParametroCluster::getOperariosOla)
            .filter(Objects::nonNull)
            .mapToInt(Integer::intValue)
            .max()
            .orElse(0);
    if (mayorOla > 0) {
      return mayorOla;
    }
    int asignados = operarios.values().stream().mapToInt(Integer::intValue).sum();
    // Sin tope y sin operarios: al menos uno por chute para que el balanceo
    // pueda repartir el mínimo en cada ola.
    // Uno por chute del registro: los del plano agregados en memoria no cuentan
    // (mismo valor que antes del plano).
    return asignados > 0
        ? asignados
        : Math.max(1, ctx.parametrosChute().size() - ctx.chutesAgregados().size());
  }

  /**
   * Diferencia de bultos entre chutes: (más cargado − menos cargado) /
   * promedio, en %. Null con menos de dos chutes con carga.
   */
  static Integer diferenciaBultos(Collection<BigDecimal> bultos) {
    List<BigDecimal> valores = bultos.stream().filter((v) -> v.signum() > 0).toList();
    if (valores.size() < 2) {
      return null;
    }
    BigDecimal total = valores.stream().reduce(BigDecimal.ZERO, BigDecimal::add);
    BigDecimal promedio =
        total.divide(BigDecimal.valueOf(valores.size()), ESCALA, RoundingMode.HALF_UP);
    BigDecimal rango = Collections.max(valores).subtract(Collections.min(valores));
    return rango
        .multiply(BigDecimal.valueOf(100))
        .divide(promedio, 0, RoundingMode.HALF_UP)
        .intValue();
  }

  /** Diferencia de bultos entre los chutes de cada cluster para una distribución de carga. */
  static Map<Long, Integer> diferenciasPorCluster(Collection<CargaRutas> filas) {
    Map<Long, Map<Long, BigDecimal>> porCluster = new HashMap<>();
    for (CargaRutas fila : filas) {
      if (fila.getChuteId() != null && fila.getRutas() > 0) {
        porCluster
            .computeIfAbsent(fila.getClusterId(), (id) -> new HashMap<>())
            .merge(fila.getChuteId(), fila.getBultos(), BigDecimal::add);
      }
    }
    Map<Long, Integer> resultado = new HashMap<>();
    porCluster.forEach((id, chutes) -> resultado.put(id, diferenciaBultos(chutes.values())));
    return resultado;
  }
}
