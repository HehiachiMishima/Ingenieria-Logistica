package oracle.admin.controller;

import java.util.List;
import java.util.Map;
import oracle.admin.response.EndpointMonitoreoResponse;
import oracle.admin.response.ResumenActividadResponse;
import oracle.admin.response.ResumenAuditoriaResponse;
import oracle.admin.response.ResumenMonitoreoResponse;
import oracle.admin.service.ObservabilidadService;
import oracle.admin.service.ResumenObservabilidadService;
import oracle.common.response.ApiResponse;
import oracle.common.response.PaginaResponse;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Monitoreo, Actividad y Auditoría: listados y resúmenes. */
@RestController
@RequestMapping("/api/admin")
public class ObservabilidadController {
    /** Mismo tamaño por defecto que el paginador estándar. */
    private static final String TAMANO = "10";

    private final ObservabilidadService consultas;
    private final ResumenObservabilidadService resumen;

    public ObservabilidadController(ObservabilidadService consultas, ResumenObservabilidadService resumen) {
        this.consultas = consultas;
        this.resumen = resumen;
    }

    @GetMapping("/auditoria")
    @PreAuthorize("hasAuthority('VER_AUDITORIA')")
    public ApiResponse<PaginaResponse<Map<String, Object>>> auditoria(@RequestParam(defaultValue="7") int dias,
            @RequestParam(required=false) String usuario, @RequestParam(required=false) String registro,
            @RequestParam(required=false) String resultado, @RequestParam(defaultValue="1") int pagina,
            @RequestParam(defaultValue=TAMANO) int tamano) {
        return consultas.auditoria(dias, usuario, registro, resultado, pagina, tamano);
    }

    @GetMapping("/actividad")
    @PreAuthorize("hasAuthority('VER_ACTIVIDAD')")
    public ApiResponse<PaginaResponse<Map<String, Object>>> actividad(@RequestParam(defaultValue="7") int dias,
            @RequestParam(required=false) String usuario, @RequestParam(defaultValue="false") boolean cambios,
            @RequestParam(defaultValue="1") int pagina, @RequestParam(defaultValue=TAMANO) int tamano) {
        return consultas.actividad(dias, usuario, cambios, pagina, tamano);
    }

    /** Una fila por API desde el resumen por hora: el p95 es aproximado por intervalos. */
    @GetMapping("/monitoreo")
    @PreAuthorize("hasAuthority('VER_MONITOREO')")
    public ApiResponse<List<EndpointMonitoreoResponse>> monitoreo(@RequestParam(defaultValue="1") int dias) {
        return ApiResponse.ok("Monitoreo por endpoint.", resumen.endpoints(dias));
    }

    @GetMapping("/monitoreo/resumen")
    @PreAuthorize("hasAuthority('VER_MONITOREO')")
    public ApiResponse<ResumenMonitoreoResponse> resumenMonitoreo(@RequestParam(defaultValue="1") int dias) {
        return ApiResponse.ok("Resumen de monitoreo.", resumen.monitoreo(dias));
    }

    @GetMapping("/actividad/resumen")
    @PreAuthorize("hasAuthority('VER_ACTIVIDAD')")
    public ApiResponse<ResumenActividadResponse> resumenActividad(@RequestParam(defaultValue="7") int dias,
            @RequestParam(required=false) String usuario) {
        return ApiResponse.ok("Resumen de actividad.", resumen.actividad(dias, usuario));
    }

    @GetMapping("/auditoria/resumen")
    @PreAuthorize("hasAuthority('VER_AUDITORIA')")
    public ApiResponse<ResumenAuditoriaResponse> resumenAuditoria(@RequestParam(defaultValue="7") int dias,
            @RequestParam(required=false) String usuario, @RequestParam(required=false) String registro) {
        return ApiResponse.ok("Resumen de auditoría.", resumen.auditoria(dias, usuario, registro));
    }

    @GetMapping("/monitoreo/peticiones")
    @PreAuthorize("hasAuthority('VER_MONITOREO')")
    public ApiResponse<PaginaResponse<Map<String, Object>>> peticiones(@RequestParam(defaultValue="1") int dias,
            @RequestParam String metodo, @RequestParam String ruta, @RequestParam(defaultValue="false") boolean errores,
            @RequestParam(required=false) Long lentas,
            @RequestParam(defaultValue="1") int pagina, @RequestParam(defaultValue=TAMANO) int tamano) {
        return consultas.peticiones(dias, metodo, ruta, errores, lentas, pagina, tamano);
    }
}
