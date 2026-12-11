package oracle.common.web;

import java.net.URI;
import java.util.Locale;
import oracle.common.response.ApiResponse;
import oracle.common.response.EnlaceResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Enlaces externos de los paneles que abren una pagina ya levantada en lugar
 * de su contenido interno. Las URLs vienen de variables de entorno
 * (URL_DAILY_OPERATIVO, URL_PRODUCTIVIDAD), asi no viajan en el JS publico del
 * frontend: solo las recibe quien tiene el permiso del panel.
 */
@RestController
@RequestMapping("/api/enlaces")
public class EnlacesController {

    private static final Logger log = LoggerFactory.getLogger(EnlacesController.class);

    private final EnlaceResponse dailyOperativo;
    private final EnlaceResponse produccion;

    public EnlacesController(
            @Value("${app.enlaces.daily-operativo:}") String dailyOperativo,
            @Value("${app.enlaces.produccion:}") String produccion) {
        this.dailyOperativo = new EnlaceResponse(normalizar("URL_DAILY_OPERATIVO", dailyOperativo));
        this.produccion = new EnlaceResponse(normalizar("URL_PRODUCTIVIDAD", produccion));
    }

    /** Panel "Daily Operativo" (id analisis). */
    @GetMapping("/analisis")
    @PreAuthorize("hasAuthority('PANEL_ANALISIS')")
    public ApiResponse<EnlaceResponse> analisis() {
        return ApiResponse.ok("Enlace del panel", dailyOperativo);
    }

    /** Panel "Produccion" (id trazabilidad). */
    @GetMapping("/trazabilidad")
    @PreAuthorize("hasAuthority('PANEL_TRAZABILIDAD')")
    public ApiResponse<EnlaceResponse> trazabilidad() {
        return ApiResponse.ok("Enlace del panel", produccion);
    }

    /**
     * Acepta solo URLs absolutas http/https con host: una URL vacia o con otro
     * esquema (javascript:, data:, file:) se descarta y el panel abre su
     * contenido interno.
     */
    static String normalizar(String variable, String valor) {
        if (valor == null || valor.isBlank()) {
            return null;
        }
        String limpia = valor.strip();
        try {
            URI uri = URI.create(limpia);
            String esquema = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
            if ((esquema.equals("http") || esquema.equals("https")) && uri.getHost() != null) {
                return limpia;
            }
        } catch (IllegalArgumentException ex) {
            // URL mal formada: se descarta abajo.
        }
        log.warn("{} no es una URL http/https valida; el panel usara su contenido interno.", variable);
        return null;
    }
}
