package oracle.simulacion.service;

import static oracle.simulacion.service.CalculoSimulacion.base;
import static oracle.simulacion.service.CalculoSimulacion.sinTope;
import static oracle.simulacion.service.ContextoSimulacion.TOPE_TRANSACCION_LECTURA_S;
import static oracle.simulacion.service.ReglasSimulacion.buffBloqueado;
import static oracle.simulacion.service.ReglasSimulacion.etiquetaChute;
import static oracle.simulacion.service.ReglasSimulacion.nombres;
import static oracle.simulacion.service.ReglasSimulacion.orden;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import lombok.extern.slf4j.Slf4j;
import oracle.common.config.Transacciones;
import oracle.common.exception.ConflictoException;
import oracle.common.exception.RecursoNoEncontradoException;
import oracle.common.exception.SolicitudInvalidaException;
import oracle.common.response.ApiResponse;
import oracle.common.support.ActorActual;
import oracle.common.support.Auditoria;
import oracle.simulacion.model.Balanceo;
import oracle.simulacion.model.Chute;
import oracle.simulacion.model.ParametroChute;
import oracle.simulacion.model.ParametroCluster;
import oracle.simulacion.model.SimulacionConfig;
import oracle.simulacion.repository.ArchivoExcelRepository;
import oracle.simulacion.repository.ParametroChuteRepository;
import oracle.simulacion.repository.SimulacionConfigRepository;
import oracle.simulacion.repository.SimulacionLotesRepository;
import oracle.simulacion.request.ChuteOperariosRequest;
import oracle.simulacion.request.ClusterLimiteRequest;
import oracle.simulacion.request.ConfiguracionActualizarRequest;
import oracle.simulacion.response.ConfiguracionSimulacionResponse;
import org.springframework.stereotype.Service;

/** Configuración de un registro: límites, velocidad, topes, operarios base, buff y chutes bloqueados. */
@Slf4j
@Service
public class SimulacionConfiguracionService {

  private final ArchivoExcelRepository archivoRepo;
  private final SimulacionConfigRepository configRepo;
  private final ParametroChuteRepository parametroChuteRepo;
  private final SimulacionLotesRepository lotes;
  private final Transacciones transacciones;
  private final ContextoSimulacion contextos;
  private final RespuestaConfiguracion respuestas;

  public SimulacionConfiguracionService(
      ArchivoExcelRepository archivoRepo,
      SimulacionConfigRepository configRepo,
      ParametroChuteRepository parametroChuteRepo,
      SimulacionLotesRepository lotes,
      Transacciones transacciones,
      ContextoSimulacion contextos,
      RespuestaConfiguracion respuestas) {
    this.archivoRepo = archivoRepo;
    this.configRepo = configRepo;
    this.parametroChuteRepo = parametroChuteRepo;
    this.lotes = lotes;
    this.transacciones = transacciones;
    this.contextos = contextos;
    this.respuestas = respuestas;
  }

  /** Configuración de un balanceo: sus clusters, su carga y los chutes (con su buff). */
  public ApiResponse<ConfiguracionSimulacionResponse> obtener(Long archivoId, Balanceo balanceo) {
    return contextos.leer(
        log,
        "obtener id=" + archivoId + " balanceo=" + balanceo,
        () -> contextos.cacheado(archivoId, balanceo, "configuracion", respuestas::aConfiguracion),
        "Configuración de simulación.");
  }

  /** Nombre del registro (para el archivo exportado), sin calcular nada más. */
  public String nombreRegistro(Long archivoId) {
    return transacciones.consultar(
        () ->
            archivoRepo
                .findById(archivoId)
                .orElseThrow(
                    () ->
                        new RecursoNoEncontradoException(
                            "No existe el registro con id " + archivoId + "."))
                .getNombreRegistro(),
        TOPE_TRANSACCION_LECTURA_S);
  }

  /**
   * Velocidad, máximo por chute, buff y el límite de cada cluster valen para los tres balanceos
   * (un solo límite por cluster).
   */
  public ApiResponse<ConfiguracionSimulacionResponse> guardar(
      Long archivoId, Balanceo balanceo, ConfiguracionActualizarRequest pedido) {
    Long actor = ActorActual.id();
    return contextos.escribir(
        log,
        "guardar id=" + archivoId + " balanceo=" + balanceo,
        () -> {
          Contexto ctx = contextos.contexto(archivoId, balanceo, true);
          // Solo lo que el usuario cambió (lo demás pudo cambiarlo otra persona mientras tanto).
          ConfiguracionActualizarRequest req = soloLoCambiado(ctx, pedido);
          SimulacionConfig config = ctx.config();
          exigirPredeterminadosAbiertos(ctx, req);
          if (config.getCreadoEn() == null) {
            Auditoria.alCrear(config, actor);
          } else {
            Auditoria.alActualizar(config, actor);
          }
          // La velocidad y el máximo por chute valen para todas las olas: si cambian,
          // ninguna asignación sigue al día. Lo que ya usó un cluster cerrado no se
          // puede cambiar sin reabrirlo. La cantidad de operarios es de cada ola
          // (paso 2): ya no hay un equipo del registro y `operariosMaximos` se ignora.
          boolean cambiaRitmo =
              config.getVelocidadBase() == null
                  || config.getVelocidadBase().compareTo(req.velocidadBase()) != 0
                  // 0 y nulo son "sin tope".
                  || !Objects.equals(sinTope(config.getOperariosPorChute()), sinTope(req.operariosPorChute()));
          // Velocidad y máximo por chute valen para todos los balanceos: un cluster cerrado
          // en cualquiera de ellos ya los usó.
          Set<Long> cerradosAmbos = new LinkedHashSet<>();
          for (Long id : orden(ctx)) {
            for (Balanceo b : Balanceo.values()) {
              ParametroCluster p = ctx.parametro(b, id);
              if (p != null && ParametroCluster.ESTADO_CERRADO.equals(p.getEstado())) {
                cerradosAmbos.add(id);
              }
            }
          }
          String cerrados = cambiaRitmo ? nombres(ctx, cerradosAmbos) : "";
          if (!cerrados.isEmpty()) {
            throw new ConflictoException(
                "El equipo ya trabajó en "
                    + cerrados
                    + ": reabre el primero de esos clusters para cambiarlo.");
          }
          config.setVelocidadBase(req.velocidadBase());
          // Nulo = reparto parejo: el usuario puede volver a dejarlo vacío.
          config.setOperariosPorChute(req.operariosPorChute());
          configRepo.save(config);

          Set<Long> limiteCambiado = new HashSet<>();
          if (req.clusters() != null) {
            for (ClusterLimiteRequest limite : req.clusters()) {
              if (!ctx.parametrosCluster().containsKey(limite.clusterId())) {
                throw new SolicitudInvalidaException(
                    "El cluster " + limite.clusterId() + " no pertenece al registro.");
              }
              // Un solo límite por cluster: vale para los tres balanceos.
              for (Balanceo b : Balanceo.values()) {
                ParametroCluster parametro = ctx.parametro(b, limite.clusterId());
                if (parametro == null
                    || (parametro.getLimiteHoras() != null
                        && parametro.getLimiteHoras().compareTo(limite.limiteHoras()) == 0)) {
                  continue;
                }
                if (ParametroCluster.ESTADO_CERRADO.equals(parametro.getEstado())) {
                  throw new ConflictoException(
                      ctx.nombreCluster(limite.clusterId())
                          + " está cerrado: reábrelo para cambiar su límite.");
                }
                parametro.setLimiteHoras(limite.limiteHoras());
                limiteCambiado.add(limite.clusterId());
              }
            }
          }
          if (req.chutes() != null) {
            boolean cambiaBloqueo = false;
            for (ChuteOperariosRequest operarios : req.chutes()) {
              Long chuteId = operarios.chuteId();
              ParametroChute parametro = ctx.parametrosChute().get(chuteId);
              if (parametro == null) {
                throw new SolicitudInvalidaException(
                    "El chute " + chuteId + " no pertenece al registro.");
              }
              // La base solo es el «antes» y lo que usa una ola sin asignar:
              // cambiarla no invalida las olas que ya tienen operarios.
              parametro.setOperarios(operarios.operarios());
              // Bloqueado (solo a mano) y con buff a la vez, nunca: el buff es para el balanceo
              // automático, que no usa el chute. Se mira el resultado de este mismo envío.
              boolean bloqueadoAhora = contextos.manual(ctx, chuteId);
              boolean quedaBloqueado = operarios.manual() != null ? operarios.manual() : bloqueadoAhora;
              boolean quedaConBuff = operarios.buff() != null ? operarios.buff() : parametro.isBuff();
              if (quedaBloqueado && quedaConBuff) {
                throw new SolicitudInvalidaException(
                    Boolean.TRUE.equals(operarios.manual()) && !bloqueadoAhora
                        ? "El " + etiquetaChute(ctx, chuteId)
                            + " tiene buff: quítaselo para bloquearlo (el balanceo automático no lo usa)."
                        : "El " + etiquetaChute(ctx, chuteId)
                            + " está bloqueado (solo a mano): no puede tener buff.");
              }
              if (operarios.manual() != null && operarios.manual() != bloqueadoAhora) {
                // Se puede cambiar en cualquier momento: vale para los balanceos siguientes. Lo
                // que ya está en el chute se queda donde está.
                if (contextos.bloqueado(ctx, chuteId)) {
                  throw new SolicitudInvalidaException(
                      "El " + etiquetaChute(ctx, chuteId) + " está fuera de servicio: no se puede bloquear ni desbloquear.");
                }
                parametro.setManual(operarios.manual());
                parametroChuteRepo.save(parametro);
                cambiaBloqueo = true;
              }
              if (operarios.buff() != null && operarios.buff() != parametro.isBuff()) {
                // El buff decide dónde van las rutas más pesadas: se define al inicio.
                if (buffBloqueado(ctx)) {
                  throw new ConflictoException(
                      "El buff de los chutes se define antes de balancear: restablece los"
                          + " clusters ya balanceados para cambiarlo.");
                }
                if (contextos.bloqueado(ctx, chuteId)) {
                  throw new SolicitudInvalidaException(
                      "El " + etiquetaChute(ctx, chuteId) + " está fuera de servicio: no puede tener buff.");
                }
                parametro.setBuff(operarios.buff());
                parametroChuteRepo.save(parametro);
              }
              if (ctx.chutesAgregados().contains(chuteId)) {
                // Chute del plano que el registro no tenía guardado: se persiste
                // (si no, el cambio se perdería sin aviso).
                parametroChuteRepo.save(parametro);
              }
            }
            if (cambiaBloqueo) {
              exigirChuteAutomatico(ctx);
            }
          }
          validarOperarios(ctx);
          // Un cluster LISTO cuyo cálculo cambió (límite, velocidad o máximo por
          // chute) vuelve a «Asignar operarios»; sus rutas del paso 1 siguen valiendo.
          Set<Long> invalidar = new HashSet<>(limiteCambiado);
          if (cambiaRitmo) {
            invalidar.addAll(ctx.parametrosCluster().keySet());
          }
          contextos.invalidarOperariosEn(ctx, Balanceo.DIAS, invalidar);
          contextos.tocar(ctx.archivo(), actor);
          return respuestas.aConfiguracion(ctx);
        },
        "Parámetros guardados.");
  }

  /**
   * Con {@code anterior} (lo que la pantalla tenía al empezar a editar) solo vale lo que el usuario
   * cambió: velocidad, máximo por chute o el límite de un cluster que no tocó se quedan como están
   * ahora en el servidor. Si otra persona cambió eso mismo mientras tanto, no se pisa: se avisa y
   * no se guarda nada. Sin {@code anterior}, todo lo enviado se aplica (clientes viejos).
   */
  static ConfiguracionActualizarRequest soloLoCambiado(Contexto ctx, ConfiguracionActualizarRequest req) {
    ConfiguracionActualizarRequest.Anterior antes = req.anterior();
    if (antes == null) {
      return req;
    }
    SimulacionConfig config = ctx.config();
    List<String> pisados = new ArrayList<>();

    BigDecimal velocidad = config.getVelocidadBase() == null ? req.velocidadBase() : config.getVelocidadBase();
    if (distinto(req.velocidadBase(), antes.velocidadBase())) {
      if (antes.velocidadBase() != null && distinto(config.getVelocidadBase(), antes.velocidadBase())) {
        pisados.add("la velocidad (ahora " + texto(config.getVelocidadBase()) + ")");
      }
      velocidad = req.velocidadBase();
    }

    Integer porChute = config.getOperariosPorChute();
    if (!Objects.equals(sinTope(req.operariosPorChute()), sinTope(antes.operariosPorChute()))) {
      if (!Objects.equals(sinTope(config.getOperariosPorChute()), sinTope(antes.operariosPorChute()))) {
        Integer ahora = sinTope(config.getOperariosPorChute());
        pisados.add("el máximo por chute (ahora " + (ahora == null ? "sin tope" : ahora) + ")");
      }
      porChute = req.operariosPorChute();
    }

    Map<Long, BigDecimal> limitesAntes = new HashMap<>();
    if (antes.clusters() != null) {
      antes.clusters().forEach((l) -> limitesAntes.putIfAbsent(l.clusterId(), l.limiteHoras()));
    }
    List<ClusterLimiteRequest> limites = new ArrayList<>();
    if (req.clusters() != null) {
      for (ClusterLimiteRequest limite : req.clusters()) {
        BigDecimal previo = limitesAntes.get(limite.clusterId());
        if (previo != null && !distinto(previo, limite.limiteHoras())) {
          continue;
        }
        BigDecimal ahora = limiteActual(ctx, limite.clusterId());
        if (previo != null && ahora != null && distinto(ahora, previo)) {
          pisados.add("el límite de " + ctx.nombreCluster(limite.clusterId()) + " (ahora " + texto(ahora) + " h)");
        }
        limites.add(limite);
      }
    }

    if (!pisados.isEmpty()) {
      throw new ConflictoException(
          "Otra persona cambió " + enumerar(pisados)
              + " mientras editabas: pulsa «Actualizar» y vuelve a hacer tu cambio.");
    }
    return new ConfiguracionActualizarRequest(
        velocidad, req.operariosMaximos(), porChute, limites, req.chutes(), null);
  }

  /** Límite del cluster (uno solo para los tres balanceos); null si no tiene fila. */
  private static BigDecimal limiteActual(Contexto ctx, Long clusterId) {
    for (Balanceo b : Balanceo.values()) {
      ParametroCluster p = ctx.parametro(b, clusterId);
      if (p != null && p.getLimiteHoras() != null) {
        return p.getLimiteHoras();
      }
    }
    return null;
  }

  private static boolean distinto(BigDecimal a, BigDecimal b) {
    return a == null ? b != null : b == null || a.compareTo(b) != 0;
  }

  private static String texto(BigDecimal valor) {
    return valor == null ? "—" : valor.stripTrailingZeros().toPlainString();
  }

  /** «a», «a y b», «a, b y c». */
  private static String enumerar(List<String> partes) {
    return partes.size() == 1
        ? partes.getFirst()
        : String.join(", ", partes.subList(0, partes.size() - 1)) + " y " + partes.getLast();
  }

  /**
   * Con los predeterminados bloqueados, ningún registro cambia su velocidad ni su buff: hay que
   * desbloquearlos (para todos) antes. Lo demás (límites, máximo por chute) sí se guarda.
   */
  private void exigirPredeterminadosAbiertos(Contexto ctx, ConfiguracionActualizarRequest req) {
    if (!SimulacionPredeterminadosService.actuales(lotes).bloqueado()) {
      return;
    }
    BigDecimal velocidad = ctx.config().getVelocidadBase();
    boolean cambiaVelocidad = velocidad == null || velocidad.compareTo(req.velocidadBase()) != 0;
    boolean cambiaBuff =
        req.chutes() != null
            && req.chutes().stream()
                .anyMatch(
                    (c) -> {
                      ParametroChute actual = ctx.parametrosChute().get(c.chuteId());
                      return c.buff() != null && actual != null && c.buff() != actual.isBuff();
                    });
    if (cambiaVelocidad || cambiaBuff) {
      throw new ConflictoException(
          "La velocidad y los chutes con buff están bloqueados para todos los registros:"
              + " desbloquéalos para cambiarlos.");
    }
    boolean cambiaBloqueo =
        req.chutes() != null
            && req.chutes().stream()
                .anyMatch(
                    (c) ->
                        c.manual() != null
                            && ctx.parametrosChute().containsKey(c.chuteId())
                            && c.manual() != contextos.manual(ctx, c.chuteId()));
    if (cambiaBloqueo) {
      throw new ConflictoException(
          "Los chutes bloqueados tienen el candado puesto para todos los registros:"
              + " pulsa «Desbloquear» para cambiarlos.");
    }
  }

  /** El balanceo automático necesita al menos un chute donde repartir. */
  private void exigirChuteAutomatico(Contexto ctx) {
    boolean alguno = ctx.parametrosChute().keySet().stream().anyMatch((chute) -> !contextos.fueraDelAutomatico(ctx, chute));
    if (!alguno) {
      throw new SolicitudInvalidaException(
          "Deja al menos un chute sin bloquear: el balanceo automático necesita dónde repartir.");
    }
  }

  /**
   * La base de cada chute (el «antes», la proyección del Excel) no puede pasar
   * del máximo por chute. Ya no hay un equipo del registro contra el que medir
   * cada ola: la cantidad la elige cada cluster en su paso 2, que ya respeta el
   * máximo por chute.
   */
  private void validarOperarios(Contexto ctx) {
    Integer porChute = ctx.config().getOperariosPorChute();
    if (porChute != null && porChute > 0) {
      ctx.parametrosChute()
          .forEach(
              (chuteId, p) -> {
                if (base(p) > porChute) {
                  throw new ConflictoException(
                      ctx.nombreChute(chuteId)
                          + " tiene "
                          + base(p)
                          + " operario(s) y el máximo por chute es "
                          + porChute
                          + ". Ajusta ese chute o sube el máximo.");
                }
              });
    }
  }
}
