package oracle.admin.service;

import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import oracle.admin.repository.ResumenObservabilidadRepository.TotalesActividad;
import oracle.admin.repository.ResumenObservabilidadRepository.TotalesMonitoreo;
import oracle.admin.repository.ResumenObservabilidadRepository;
import oracle.admin.response.EndpointMonitoreoResponse;
import oracle.admin.response.ResumenActividadResponse;
import oracle.admin.response.ResumenAuditoriaResponse;
import oracle.admin.response.ResumenMonitoreoResponse;
import oracle.common.config.Transacciones;
import oracle.common.exception.SolicitudInvalidaException;
import org.springframework.stereotype.Service;

/**
 * KPIs y series de Monitoreo, Actividad y Auditoría: valida el período y arma cada resumen en una
 * sola transacción de lectura, así todas sus partes ven los mismos datos.
 */
@Service
public class ResumenObservabilidadService {
    /** Monitoreo y Actividad comparan contra el período anterior: 2 × 30 días caben en los 90 que se guardan. */
    static final Set<Integer> PERIODOS = Set.of(1, 7, 30);
    static final Set<Integer> PERIODOS_AUDITORIA = Set.of(1, 7, 30, 90);

    private final ResumenObservabilidadRepository repositorio;
    private final Transacciones transacciones;

    public ResumenObservabilidadService(ResumenObservabilidadRepository repositorio, Transacciones transacciones) {
        this.repositorio = repositorio;
        this.transacciones = transacciones;
    }

    public ResumenMonitoreoResponse monitoreo(int dias) {
        validar(dias, PERIODOS);
        return transacciones.consultar(() -> {
            Map<Boolean, TotalesMonitoreo> totales = repositorio.totalesMonitoreo(dias);
            TotalesMonitoreo actual = totales.getOrDefault(true, TotalesMonitoreo.VACIO);
            TotalesMonitoreo previo = totales.getOrDefault(false, TotalesMonitoreo.VACIO);
            return new ResumenMonitoreoResponse(actual.peticiones(), previo.peticiones(),
                    actual.errores(), previo.errores(), actual.servidor(), previo.servidor(),
                    actual.p95(), previo.p95(), repositorio.serieMonitoreo(dias), repositorio.calorMonitoreo(dias));
        });
    }

    /** Una fila por API, de la más problemática a la más tranquila. */
    public List<EndpointMonitoreoResponse> endpoints(int dias) {
        validar(dias, PERIODOS);
        return transacciones.consultar(() -> repositorio.endpoints(dias)).stream()
            .sorted(Comparator.comparingLong(EndpointMonitoreoResponse::errores).reversed()
                    .thenComparing(Comparator.comparingLong(EndpointMonitoreoResponse::peticiones).reversed())
                    .thenComparing(EndpointMonitoreoResponse::metodo).thenComparing(EndpointMonitoreoResponse::ruta))
            .toList();
    }

    public ResumenActividadResponse actividad(int dias, String usuario) {
        validar(dias, PERIODOS);
        ObservabilidadService.validarFiltro(usuario);
        return transacciones.consultar(() -> {
            Map<Boolean, TotalesActividad> totales = repositorio.totalesActividad(dias, usuario);
            TotalesActividad actual = totales.getOrDefault(true, TotalesActividad.VACIO);
            TotalesActividad previo = totales.getOrDefault(false, TotalesActividad.VACIO);
            return new ResumenActividadResponse(actual.usuarios(), previo.usuarios(), actual.acciones(), previo.acciones(),
                    repositorio.calorActividad(dias, usuario), repositorio.panelesActividad(dias, usuario),
                    repositorio.serieActividad(dias, usuario), repositorio.semanasActividad(usuario));
        });
    }

    public ResumenAuditoriaResponse auditoria(int dias, String usuario, String registro) {
        validar(dias, PERIODOS_AUDITORIA);
        ObservabilidadService.validarFiltro(usuario);
        ObservabilidadService.validarFiltro(registro);
        return transacciones.consultar(() -> {
            Map<String, long[]> porResultado = repositorio.auditoriaPorResultado(dias, usuario, registro);
            long[] exito = porResultado.getOrDefault("Éxito", new long[2]);
            long[] fallo = porResultado.getOrDefault("Fallo", new long[2]);
            long[] denegado = porResultado.getOrDefault("Denegado", new long[2]);
            return new ResumenAuditoriaResponse(exito[0], exito[1], fallo[0], fallo[1], denegado[0], denegado[1],
                    repositorio.personasAuditoria(dias, usuario, registro), repositorio.serieAuditoria(dias, usuario, registro),
                    repositorio.entidadesAuditoria(dias, usuario, registro), repositorio.denegadosPorUsuario(dias, usuario, registro),
                    repositorio.calorAuditoria(dias, usuario, registro), repositorio.matrizAuditoria(dias, usuario, registro));
        });
    }

    static void validar(int dias, Set<Integer> permitidos) {
        if (!permitidos.contains(dias)) {
            throw new SolicitudInvalidaException("Período no válido: usa " + permitidos.stream().sorted().toList() + " días.");
        }
    }
}
