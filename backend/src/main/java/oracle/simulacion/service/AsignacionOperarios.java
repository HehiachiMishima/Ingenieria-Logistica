package oracle.simulacion.service;

import static oracle.simulacion.service.CalculoSimulacion.TOLERANCIA;
import static oracle.simulacion.service.CalculoSimulacion.horas;
import static oracle.simulacion.service.CalculoSimulacion.operariosDeOla;
import static oracle.simulacion.service.CalculoSimulacion.sinOperarios;
import static oracle.simulacion.service.CalculoSimulacion.sinTope;
import static oracle.simulacion.service.CalculoSimulacion.textoHoras;
import static oracle.simulacion.service.CalculoSimulacion.topePorChute;
import static oracle.simulacion.service.RegistroHistorial.asignados;
import static oracle.simulacion.service.ReglasSimulacion.actualizarEstado;
import static oracle.simulacion.service.ReglasSimulacion.anterior;
import static oracle.simulacion.service.ReglasSimulacion.exigirEnCurso;
import static oracle.simulacion.service.ReglasSimulacion.parametroCluster;
import static oracle.simulacion.service.ReglasSimulacion.participa;
import static oracle.simulacion.service.ReglasSimulacion.pendiente;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import oracle.common.exception.ConflictoException;
import oracle.common.exception.SolicitudInvalidaException;
import oracle.simulacion.model.Balanceo;
import oracle.simulacion.model.HistorialBalanceo;
import oracle.simulacion.model.LanzamientoBalanceo;
import oracle.simulacion.model.OperarioOla;
import oracle.simulacion.model.OperarioOlaId;
import oracle.simulacion.model.ParametroCluster;
import oracle.simulacion.repository.CargaRutas;
import oracle.simulacion.repository.OperarioOlaRepository;
import oracle.simulacion.repository.SimulacionLotesRepository;
import oracle.simulacion.request.FaseBalanceo;
import oracle.simulacion.response.BalanceoResponse;
import org.springframework.stereotype.Component;

/** Paso 2 del balanceo: reparte la dotación de la ola entre sus chutes según la carga de cada día. */
@Component
class AsignacionOperarios {

  private final OperarioOlaRepository operarioOlaRepo;
  private final SimulacionLotesRepository lotes;
  private final ContextoSimulacion contextos;
  private final CargaSimulacion cargas;
  private final RegistroHistorial registro;
  private final RespuestaConfiguracion respuestas;

  AsignacionOperarios(
      OperarioOlaRepository operarioOlaRepo,
      SimulacionLotesRepository lotes,
      ContextoSimulacion contextos,
      CargaSimulacion cargas,
      RegistroHistorial registro,
      RespuestaConfiguracion respuestas) {
    this.operarioOlaRepo = operarioOlaRepo;
    this.lotes = lotes;
    this.contextos = contextos;
    this.cargas = cargas;
    this.registro = registro;
    this.respuestas = respuestas;
  }

  /**
   * Paso de operarios: la misma cantidad para el cluster en L-X-V y en M-J-S, en una sola
   * transacción (si un día falla, no queda ninguno a medias). Cada día la reparte según su propia
   * carga. Exige los chutes balanceados en los dos días. La configuración de la respuesta se arma
   * una sola vez, al final.
   */
  BalanceoResponse operariosAmbos(
      Long archivoId, Balanceo balanceo, Long clusterId, Integer pedidos, Long actor) {
    Contexto ctx = contextos.contexto(archivoId, balanceo, true);
    String nombre = ctx.nombreCluster(clusterId);
    parametroCluster(ctx, clusterId);
    if (pendiente(ctx.parametro(Balanceo.DIA, clusterId))) {
      throw new ConflictoException(
          "Primero balancea las diarias de " + nombre + ": ahí se elige el rango de chutes.");
    }
    // Participa cada día con fila y con carga (rutas propias o diarias). Un día sin rutas propias
    // no se balancea: queda listo para operarios tal como lo dejaron las diarias.
    Map<Balanceo, Long> propias = cargas.rutasPropias(archivoId, clusterId);
    List<Balanceo> dias =
        Balanceo.DIAS.stream()
            .filter((dia) -> ctx.parametro(dia, clusterId) != null)
            .filter((dia) -> participa(propias, dia))
            .toList();
    for (Balanceo dia : dias) {
      ParametroCluster parametro = ctx.parametro(dia, clusterId);
      if (!pendiente(parametro)) {
        continue;
      }
      if (propias.get(dia) > 0) {
        throw new ConflictoException(
            "Primero balancea los chutes de " + nombre + " en " + dia.etiqueta() + ".");
      }
      parametro.setEstado(ParametroCluster.ESTADO_RUTAS);
    }
    // Sin cantidad pedida, la última usada en cualquiera de los dos días.
    Integer cantidad = pedidos;
    if (cantidad == null) {
      cantidad =
          dias.stream()
              .map((dia) -> ctx.parametro(dia, clusterId).getOperariosOla())
              .filter(Objects::nonNull)
              .findFirst()
              .orElse(null);
    }
    List<String> mensajes = new ArrayList<>();
    int asignados = 0;
    for (Balanceo dia : dias) {
      Asignados hecho;
      try {
        hecho = asignarOperarios(ctx.en(dia), clusterId, cantidad, actor);
      } catch (ConflictoException error) {
        throw new ConflictoException(dia.etiqueta() + ": " + error.getMessage());
      } catch (SolicitudInvalidaException error) {
        throw new SolicitudInvalidaException(dia.etiqueta() + ": " + error.getMessage());
      }
      mensajes.add(dia.etiqueta() + " · " + hecho.mensaje());
      // El total que se informa: el del día pedido o, si no participa (o son las diarias), el primero.
      if (dias.contains(balanceo) ? dia == balanceo : dia == dias.getFirst()) {
        asignados = hecho.total();
      }
    }
    actualizarEstado(ctx);
    contextos.tocar(ctx.archivo(), actor);
    return new BalanceoResponse(
        clusterId,
        nombre,
        FaseBalanceo.OPERARIOS.name(),
        ctx.parametro(balanceo, clusterId).getEstado(),
        0,
        asignados,
        String.join(" ", mensajes),
        respuestas.aConfiguracion(ctx));
  }

  /**
   * Paso 2 del cluster en curso con la cantidad de operarios elegida para su
   * ola (o la última usada; si nunca se eligió, se pide). Todos
   * trabajan y se reparten para que la ola cierre lo antes posible; el límite
   * de horas solo dice si cumple. La cantidad se guarda en el cluster cuando el
   * paso termina bien.
   * Entre repartos con el mismo cierre, se queda el que deja a más gente en el
   * chute donde terminó la ola anterior. Solo sobra gente si cada chute con
   * carga llega al máximo por chute. Puede repetirse para recalcular.
   */
  private Asignados asignarOperarios(
      Contexto ctx, Long clusterId, Integer pedidos, Long actor) {
    Long archivoId = ctx.archivo().getId();
    ParametroCluster parametro = exigirEnCurso(ctx, clusterId);
    String nombre = ctx.nombreCluster(clusterId);
    if (ParametroCluster.ESTADO_PENDIENTE.equals(parametro.getEstado())) {
      throw new ConflictoException("Primero balancea las rutas de " + nombre + " (paso 1).");
    }
    BigDecimal velocidad = ctx.config().getVelocidadBase();
    if (velocidad == null || velocidad.signum() <= 0) {
      throw new ConflictoException("La velocidad base debe ser mayor a cero.");
    }
    BigDecimal limite =
        parametro.getLimiteHoras() == null ? BigDecimal.ZERO : parametro.getLimiteHoras();
    if (limite.signum() <= 0) {
      throw new ConflictoException(
          "Define el límite de horas de " + nombre + " antes de asignar sus operarios.");
    }
    List<CargaRutas> filas = cargas.cargaVisible(ctx);
    Map<Long, BigDecimal> carga = new HashMap<>();
    for (CargaRutas fila : filas) {
      if (fila.getClusterId().equals(clusterId) && fila.getRutas() > 0) {
        carga.merge(fila.getChuteId(), fila.getBultos(), BigDecimal::add);
      }
    }
    // Cada ola define su propia cantidad: la que se envía o la última que usó.
    // Ya no hay un equipo del registro al que recurrir.
    Integer elegido = pedidos != null ? pedidos : parametro.getOperariosOla();
    if (elegido == null || elegido <= 0) {
      throw new SolicitudInvalidaException(
          "Ingresa la cantidad de operarios de la ola de " + nombre + ".");
    }
    int equipo = elegido;
    if (carga.size() > equipo) {
      // Un chute con carga y sin nadie nunca termina: la ola no podría cerrarse.
      throw new ConflictoException(
          nombre
              + " tiene rutas en "
              + carga.size()
              + " chutes y la ola tiene "
              + equipo
              + " operario(s): cada chute con carga necesita al menos uno. Asigna "
              + carga.size()
              + " o más, o vuelve a balancear sus rutas con un rango de "
              + equipo
              + " chute(s) o menos.");
    }
    int topeChute = topePorChute(ctx, equipo);
    boolean topeDefinido = sinTope(ctx.config().getOperariosPorChute()) != null;
    Long previo = anterior(ctx, clusterId);
    Map<Long, Integer> heredados = previo == null ? Map.of() : operariosDeOla(ctx, previo);
    Asignacion asignacion =
        new Asignacion(carga, velocidad, limite, equipo, topeChute, heredados);
    asignacion.asignar();

    int total = asignacion.totalAsignados();
    BigDecimal tiempo = asignacion.tiempoOla();
    StringBuilder mensaje =
        new StringBuilder(nombre)
            .append(": ")
            .append(total)
            .append(" operario(s) en ")
            .append(carga.size())
            .append(" chute(s), de ")
            .append(equipo)
            .append(" para la ola.");
    if (asignacion.sinChute() > 0) {
      mensaje
          .append(" ")
          .append(asignacion.sinChute())
          .append(" sin chute: cada chute con carga ya tiene el máximo de ")
          .append(topeChute)
          .append(".");
    }
    if (previo != null) {
      mensaje
          .append(" Desde ")
          .append(ctx.nombreCluster(previo))
          .append(", ")
          .append(asignacion.siguenEnSuChute())
          .append(" siguen en su chute.");
    }
    if (!sinOperarios(tiempo) && tiempo.compareTo(limite.add(TOLERANCIA)) <= 0) {
      mensaje
          .append(" Cumple su límite: ")
          .append(textoHoras(tiempo))
          .append(" de ")
          .append(textoHoras(limite))
          .append(".");
    } else {
      mensaje
          .append(" Sigue fuera de su límite: ")
          .append(textoHoras(tiempo))
          .append(" de ")
          .append(textoHoras(limite))
          .append("; necesita ")
          .append(asignacion.necesariosParaCumplir())
          .append(" operario(s)");
      if (topeDefinido && asignacion.necesitaMasQueTope()) {
        mensaje.append(", y algún chute más de ").append(topeChute);
      }
      mensaje.append(". La ola tiene ").append(equipo).append(" operario(s)");
      if (topeDefinido) {
        mensaje
            .append(" y el máximo por chute es ")
            .append(topeChute)
            .append(": sube alguno de los dos o revisa el límite.");
      } else {
        mensaje.append(": sube la cantidad o revisa el límite.");
      }
    }

    Instant momento = Instant.now();
    LanzamientoBalanceo lanzamiento =
        registro.lanzar(ctx, clusterId, FaseBalanceo.OPERARIOS, mensaje.toString(), actor, momento);
    Long lanzamientoId = lanzamiento.getId();
    List<HistorialBalanceo> logs = new ArrayList<>();
    List<OperarioOla> nuevas = new ArrayList<>();
    for (Long chute : carga.keySet()) {
      Par par = new Par(clusterId, chute);
      OperarioOla ola = ctx.operariosOla().get(par);
      // Al recalcular, el «antes» es lo asignado; la primera vez, lo que el
      // chute traía de la ola anterior.
      int antes = ola == null ? heredados.getOrDefault(chute, 0) : ola.getOperarios();
      int despues = asignacion.operarios(chute);
      if (ola == null) {
        ola = new OperarioOla();
        ola.setId(new OperarioOlaId(archivoId, ctx.balanceo().name(), clusterId, chute));
        ctx.operariosOla().put(par, ola);
      }
      ola.setOperarios(despues);
      nuevas.add(ola);
      if (antes != despues) {
        logs.add(asignados(archivoId, lanzamientoId, chute, antes, despues, actor, momento));
      }
    }
    lanzamiento.setChutesOperarios(logs.size());
    operarioOlaRepo.saveAll(nuevas);
    logs.forEach((l) -> l.setBalanceo(ctx.balanceo().name()));
    lotes.insertarHistorial(logs);
    parametro.setOperariosOla(equipo);
    parametro.setEstado(ParametroCluster.ESTADO_LISTO);
    return new Asignados(mensaje.toString(), total);
  }

  /** Resultado del paso de operarios en un día: su mensaje y cuántos operarios quedaron. */
  private record Asignados(String mensaje, int total) {}

  /**
   * Asignación de operarios en una ola partiendo del equipo que deja la ola
   * anterior. El tiempo de un chute en la ola es la carga de ese cluster en el
   * chute / (velocidad × operarios); la ola cierra con su chute más lento.
   */
  private static final class Asignacion {
    /** Bultos de la ola por chute. */
    private final Map<Long, BigDecimal> carga;
    private final BigDecimal velocidad;
    private final BigDecimal limite;
    private final int equipo;
    private final int topeChute;
    /** Operarios con los que cada chute terminó la ola anterior. */
    private final Map<Long, Integer> heredados;
    private final Map<Long, Integer> operarios = new HashMap<>();

    Asignacion(
        Map<Long, BigDecimal> carga,
        BigDecimal velocidad,
        BigDecimal limite,
        int equipo,
        int topeChute,
        Map<Long, Integer> heredados) {
      this.carga = carga;
      this.velocidad = velocidad;
      this.limite = limite;
      this.equipo = equipo;
      this.topeChute = topeChute;
      this.heredados = heredados;
    }

    int operarios(Long chute) {
      return operarios.getOrDefault(chute, 0);
    }

    int totalAsignados() {
      return operarios.values().stream().mapToInt(Integer::intValue).sum();
    }

    /** Operarios que no cambian de chute respecto de la ola anterior. */
    int siguenEnSuChute() {
      return carga.keySet().stream()
          .mapToInt((chute) -> Math.min(operarios(chute), heredados.getOrDefault(chute, 0)))
          .sum();
    }

    /**
     * Todo el equipo trabaja (salvo que cada chute con carga llegue al tope) y
     * se reparte para que la ola cierre lo antes posible: cada operario va al
     * chute que más tarda en ese momento. Con ese cierre fijo, se mueve lo
     * mínimo: cada chute queda con lo justo para lograrlo y el resto se reparte
     * primero dejando a la gente donde ya estaba y luego en el chute más lento.
     */
    void asignar() {
      // Cada chute con rutas parte con uno (el paso 2 ya exige equipo >= chutes):
      // así uno con rutas de 0 bultos, que no tarda nada, no queda sin nadie.
      int disponibles = Math.min(equipo, carga.size() * topeChute);
      int base = disponibles >= carga.size() ? 1 : 0;
      carga.keySet().forEach((chute) -> operarios.put(chute, base));
      for (int i = base * carga.size(); i < disponibles; i++) {
        operarios.merge(chuteMasLento(), 1, Integer::sum);
      }
      BigDecimal cierre = tiempoOla();
      if (sinOperarios(cierre)) {
        return;
      }
      int sobrantes = 0;
      for (Long chute : carga.keySet()) {
        int justos = operarios(chute);
        // Nunca baja de uno: todo chute con rutas de la ola necesita a alguien.
        while (justos > 1
            && horas(carga.get(chute), velocidad, justos - 1).compareTo(cierre) <= 0) {
          justos--;
        }
        sobrantes += operarios(chute) - justos;
        operarios.put(chute, justos);
      }
      for (Long chute : carga.keySet()) {
        int vuelven = Math.min(heredados.getOrDefault(chute, 0), topeChute) - operarios(chute);
        int quedan = Math.min(sobrantes, vuelven);
        if (quedan > 0) {
          operarios.merge(chute, quedan, Integer::sum);
          sobrantes -= quedan;
        }
      }
      for (; sobrantes > 0; sobrantes--) {
        operarios.merge(chuteMasLento(), 1, Integer::sum);
      }
    }

    /** Operarios del equipo que no caben: cada chute con carga ya tiene el tope. */
    int sinChute() {
      return equipo - totalAsignados();
    }

    private BigDecimal tiempoEn(Long chute) {
      return horas(carga.get(chute), velocidad, operarios(chute));
    }

    BigDecimal tiempoOla() {
      BigDecimal maximo = BigDecimal.ZERO;
      for (Long chute : carga.keySet()) {
        maximo = maximo.max(tiempoEn(chute));
      }
      return maximo;
    }

    /**
     * El chute con cupo que más tarda; a igual tiempo, el que aún tiene por
     * volver a alguien de la ola anterior y luego el de más bultos.
     */
    private Long chuteMasLento() {
      return carga.keySet().stream()
          .filter((chute) -> operarios(chute) < topeChute)
          .max(
              Comparator.comparing(this::tiempoEn)
                  .thenComparing(
                      (Long chute) -> heredados.getOrDefault(chute, 0) > operarios(chute))
                  .thenComparing(carga::get))
          .orElseThrow();
    }

    /** Operarios que necesitaría la ola para cumplir su límite (cada chute por su cuenta). */
    int necesariosParaCumplir() {
      return carga.values().stream().mapToInt(this::necesarios).sum();
    }

    /** Algún chute de la ola necesitaría más operarios que el tope por chute. */
    boolean necesitaMasQueTope() {
      return carga.values().stream().anyMatch((bultos) -> necesarios(bultos) > topeChute);
    }

    private int necesarios(BigDecimal bultos) {
      if (bultos.signum() <= 0) {
        return 0;
      }
      return Math.max(
          1, bultos.divide(velocidad.multiply(limite), 0, RoundingMode.CEILING).intValue());
    }
  }
}
