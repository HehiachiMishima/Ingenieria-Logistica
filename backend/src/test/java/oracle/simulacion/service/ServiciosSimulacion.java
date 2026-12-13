package oracle.simulacion.service;

import java.util.List;
import oracle.common.config.CacheRespuestas;
import oracle.common.config.Transacciones;
import oracle.common.response.ApiResponse;
import oracle.simulacion.model.Balanceo;
import oracle.simulacion.model.TipoRuta;
import oracle.simulacion.repository.ArchivoExcelRepository;
import oracle.simulacion.repository.ChuteRepository;
import oracle.simulacion.repository.ClusterRepository;
import oracle.simulacion.repository.HistorialBalanceoRepository;
import oracle.simulacion.repository.LanzamientoBalanceoRepository;
import oracle.simulacion.repository.OperarioOlaRepository;
import oracle.simulacion.repository.ParametroChuteRepository;
import oracle.simulacion.repository.ParametroClusterRepository;
import oracle.simulacion.repository.RutaProyeccionRepository;
import oracle.simulacion.repository.SimulacionConfigRepository;
import oracle.simulacion.repository.SimulacionLotesRepository;
import oracle.simulacion.request.BalanceoRequest;
import oracle.simulacion.request.CambiarClusterRequest;
import oracle.simulacion.request.ConfiguracionActualizarRequest;
import oracle.simulacion.request.FaseBalanceo;
import oracle.simulacion.request.LadoChute;
import oracle.simulacion.request.MoverRutaRequest;
import oracle.simulacion.request.MoverRutasRequest;
import oracle.simulacion.response.BalanceoResponse;
import oracle.simulacion.response.ConfiguracionSimulacionResponse;
import oracle.simulacion.response.DashboardSimulacionResponse;
import oracle.simulacion.response.RutasDashboardResponse;
import oracle.simulacion.response.VistaBalanceoResponse;

/**
 * Los servicios de la simulación armados a mano con los repositorios simulados de una prueba, y
 * atajos para llamarlos: sin balanceo trabajan en L-X-V.
 */
class ServiciosSimulacion {

  final ContextoSimulacion contextos;
  private final SimulacionConfiguracionService configuracion;
  private final SimulacionRutasService rutas;
  private final SimulacionMovimientoService movimientos;
  private final SimulacionBalanceoService balanceos;
  private final SimulacionCierreService cierre;
  private final SimulacionDashboardService dashboard;

  ServiciosSimulacion(
      ArchivoExcelRepository archivoRepo,
      SimulacionConfigRepository configRepo,
      ClusterRepository clusterRepo,
      ChuteRepository chuteRepo,
      ParametroClusterRepository parametroClusterRepo,
      ParametroChuteRepository parametroChuteRepo,
      RutaProyeccionRepository rutaRepo,
      HistorialBalanceoRepository historialRepo,
      OperarioOlaRepository operarioOlaRepo,
      LanzamientoBalanceoRepository lanzamientoRepo,
      SimulacionLotesRepository lotes,
      Transacciones transacciones,
      CacheRespuestas cache,
      PlanoChutes plano) {
    contextos =
        new ContextoSimulacion(
            archivoRepo, configRepo, clusterRepo, chuteRepo, parametroClusterRepo, parametroChuteRepo,
            rutaRepo, operarioOlaRepo, plano, transacciones, cache);
    var cargas = new CargaSimulacion(rutaRepo);
    var registro = new RegistroHistorial(lanzamientoRepo);
    var respuestas = new RespuestaConfiguracion(rutaRepo, lotes, plano, contextos, cargas);
    var rangos = new RangoChutes(contextos);
    var asignacion = new AsignacionOperarios(operarioOlaRepo, lotes, contextos, cargas, registro, respuestas);
    configuracion =
        new SimulacionConfiguracionService(
            archivoRepo, configRepo, parametroChuteRepo, lotes, transacciones, contextos, respuestas);
    rutas = new SimulacionRutasService(rutaRepo, lotes, contextos);
    movimientos = new SimulacionMovimientoService(rutaRepo, historialRepo, contextos, respuestas);
    balanceos =
        new SimulacionBalanceoService(
            rutaRepo, lotes, transacciones, contextos, cargas, registro, respuestas, rangos, asignacion);
    cierre =
        new SimulacionCierreService(
            archivoRepo, rutaRepo, historialRepo, lanzamientoRepo, lotes, transacciones, contextos,
            cargas, respuestas);
    dashboard = new SimulacionDashboardService(contextos, cargas);
  }

  ApiResponse<ConfiguracionSimulacionResponse> obtener(Long archivoId, Balanceo balanceo) {
    return configuracion.obtener(archivoId, balanceo);
  }

  ApiResponse<ConfiguracionSimulacionResponse> guardar(
      Long archivoId, Balanceo balanceo, ConfiguracionActualizarRequest pedido) {
    return configuracion.guardar(archivoId, balanceo, pedido);
  }

  ApiResponse<ConfiguracionSimulacionResponse> mover(
      Long archivoId, Balanceo balanceo, Long rutaId, MoverRutaRequest req) {
    return movimientos.mover(archivoId, balanceo, rutaId, req);
  }

  ApiResponse<ConfiguracionSimulacionResponse> moverVarias(
      Long archivoId, Balanceo balanceo, MoverRutasRequest req) {
    return movimientos.moverVarias(archivoId, balanceo, req);
  }

  ApiResponse<ConfiguracionSimulacionResponse> cambiarCluster(
      Long archivoId, Balanceo balanceo, Long rutaId, CambiarClusterRequest req) {
    return movimientos.cambiarCluster(archivoId, balanceo, rutaId, req);
  }

  ApiResponse<BalanceoResponse> balancear(
      Long archivoId, Balanceo balanceo, Long clusterId, FaseBalanceo fase, BalanceoRequest pedido) {
    return balanceos.balancear(archivoId, balanceo, clusterId, fase, pedido);
  }

  ApiResponse<VistaBalanceoResponse> vistaBalanceo(
      Long archivoId, Balanceo balanceo, Long clusterId, BalanceoRequest pedido) {
    return balanceos.vistaBalanceo(archivoId, balanceo, clusterId, pedido);
  }

  ApiResponse<ConfiguracionSimulacionResponse> cerrar(
      Long archivoId, Balanceo balanceo, Long clusterId) {
    return cierre.cerrar(archivoId, balanceo, clusterId);
  }

  ApiResponse<ConfiguracionSimulacionResponse> reabrir(
      Long archivoId, Balanceo balanceo, Long clusterId) {
    return cierre.reabrir(archivoId, balanceo, clusterId);
  }

  ApiResponse<ConfiguracionSimulacionResponse> restablecerCluster(
      Long archivoId, Balanceo balanceo, Long clusterId) {
    return cierre.restablecerCluster(archivoId, balanceo, clusterId);
  }

  ApiResponse<Void> restablecer(Long archivoId) {
    return cierre.restablecer(archivoId);
  }

  ApiResponse<Void> guardarBalanceoRutas(Long id) {
    return cierre.guardarBalanceoRutas(id);
  }

  ApiResponse<Void> cargarBalanceoRutas(Long id) {
    return cierre.cargarBalanceoRutas(id);
  }

  ApiResponse<DashboardSimulacionResponse> dashboard(Long archivoId, Balanceo balanceo, Long clusterId) {
    return dashboard.dashboard(archivoId, balanceo, clusterId);
  }

  ApiResponse<ConfiguracionSimulacionResponse> obtener(Long archivoId) {
    return obtener(archivoId, Balanceo.LXV);
  }

  ApiResponse<ConfiguracionSimulacionResponse> guardar(
      Long archivoId, ConfiguracionActualizarRequest req) {
    return guardar(archivoId, Balanceo.LXV, req);
  }

  ApiResponse<ConfiguracionSimulacionResponse> mover(
      Long archivoId, Long rutaId, MoverRutaRequest req) {
    return mover(archivoId, Balanceo.LXV, rutaId, req);
  }

  ApiResponse<ConfiguracionSimulacionResponse> cambiarCluster(
      Long archivoId, Long rutaId, CambiarClusterRequest req) {
    return cambiarCluster(archivoId, Balanceo.LXV, rutaId, req);
  }

  ApiResponse<BalanceoResponse> balancear(
      Long archivoId, Long clusterId, FaseBalanceo fase) {
    return balancear(archivoId, clusterId, fase, null);
  }

  ApiResponse<BalanceoResponse> balancear(
      Long archivoId, Long clusterId, FaseBalanceo fase, BalanceoRequest pedido) {
    return balancear(archivoId, Balanceo.LXV, clusterId, fase, pedido);
  }

  ApiResponse<ConfiguracionSimulacionResponse> restablecerCluster(
      Long archivoId, Long clusterId) {
    return restablecerCluster(archivoId, Balanceo.LXV, clusterId);
  }

  ApiResponse<ConfiguracionSimulacionResponse> cerrar(
      Long archivoId, Long clusterId) {
    return cerrar(archivoId, Balanceo.LXV, clusterId);
  }

  ApiResponse<ConfiguracionSimulacionResponse> reabrir(
      Long archivoId, Long clusterId) {
    return reabrir(archivoId, Balanceo.LXV, clusterId);
  }

  ApiResponse<DashboardSimulacionResponse> dashboard(Long archivoId, Long clusterId) {
    return dashboard(archivoId, Balanceo.LXV, clusterId);
  }

  ApiResponse<VistaBalanceoResponse> vistaBalanceo(
      Long archivoId, Long clusterId, BalanceoRequest pedido) {
    return vistaBalanceo(archivoId, Balanceo.LXV, clusterId, pedido);
  }

  ApiResponse<RutasDashboardResponse> rutasDashboard(
      Long archivoId,
      int pagina,
      int tamano,
      String texto,
      TipoRuta tipoRuta,
      List<Long> chuteIds,
      LadoChute lado,
      Long clusterId,
      boolean soloCambios) {
    return rutas.rutasDashboard(
        archivoId, Balanceo.LXV, pagina, tamano, texto, tipoRuta, chuteIds, lado, clusterId, soloCambios);
  }
}
