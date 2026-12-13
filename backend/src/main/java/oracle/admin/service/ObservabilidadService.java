package oracle.admin.service;

import java.util.Map;
import java.util.Set;
import oracle.admin.repository.ObservabilidadRepository;
import oracle.common.exception.SolicitudInvalidaException;
import oracle.common.response.ApiResponse;
import oracle.common.response.PaginaResponse;
import org.springframework.stereotype.Service;

/** Listados de Auditoría, Actividad y peticiones de Monitoreo: valida los filtros y arma la página. */
@Service
public class ObservabilidadService {
    static final int MAX_TAMANO = 50;
    /** Tope del filtro «Lentas»: una hora en ms (ninguna petición dura más sin cortarse antes). */
    static final long MAX_LENTAS_MS = 3_600_000;
    static final int MAX_FILTRO = 250;
    private static final Set<String> RESULTADOS = Set.of("Éxito", "Fallo", "Denegado");

    private final ObservabilidadRepository repositorio;

    public ObservabilidadService(ObservabilidadRepository repositorio) {
        this.repositorio = repositorio;
    }

    public ApiResponse<PaginaResponse<Map<String, Object>>> auditoria(int dias, String usuario, String registro,
                                                                      String resultado, int pagina, int tamano) {
        if (resultado != null && !resultado.isBlank() && !RESULTADOS.contains(resultado)) {
            throw new SolicitudInvalidaException("Resultado no válido: usa Éxito, Fallo o Denegado.");
        }
        validar(dias, usuario, registro);
        long desde = desde(pagina, tamano);
        return respuesta(repositorio.auditoria(dias, usuario, registro, resultado, desde, tamano), pagina, tamano);
    }

    public ApiResponse<PaginaResponse<Map<String, Object>>> actividad(int dias, String usuario, boolean cambios,
                                                                      int pagina, int tamano) {
        validar(dias, usuario);
        long desde = desde(pagina, tamano);
        return respuesta(repositorio.actividad(dias, usuario, cambios, desde, tamano), pagina, tamano);
    }

    public ApiResponse<PaginaResponse<Map<String, Object>>> peticiones(int dias, String metodo, String ruta,
                                                                       boolean errores, Long lentas,
                                                                       int pagina, int tamano) {
        validar(dias, metodo, ruta);
        if (lentas != null && (lentas < 1 || lentas > MAX_LENTAS_MS)) {
            throw new SolicitudInvalidaException("La duración mínima debe ser de 1 a " + MAX_LENTAS_MS + " ms.");
        }
        long desde = desde(pagina, tamano);
        return respuesta(repositorio.peticiones(dias, metodo, ruta, errores, lentas, desde, tamano), pagina, tamano);
    }

    private static void validar(int dias, String... filtros) {
        if (dias < 1 || dias > 90) throw new SolicitudInvalidaException("El período debe ser de 1 a 90 días.");
        for (String filtro : filtros) validarFiltro(filtro);
    }

    static void validarFiltro(String valor) {
        if (valor != null && !valor.isBlank() && valor.length() > MAX_FILTRO) {
            throw new SolicitudInvalidaException("Filtro demasiado largo.");
        }
    }

    /** Primera fila de la página (la página empieza en 1), dentro del tope que se recorre. */
    private static long desde(int pagina, int tamano) {
        if (pagina < 1) throw new SolicitudInvalidaException("La página empieza en 1.");
        if (tamano < 1 || tamano > MAX_TAMANO) {
            throw new SolicitudInvalidaException("El tamaño de página debe ser de 1 a " + MAX_TAMANO + ".");
        }
        long desde = (long) (pagina - 1) * tamano;
        if (desde >= ObservabilidadRepository.TOPE_TOTAL) {
            throw new SolicitudInvalidaException("Solo se recorren los " + ObservabilidadRepository.TOPE_TOTAL
                + " registros más recientes: acota el período o usa los filtros.");
        }
        return desde;
    }

    private static ApiResponse<PaginaResponse<Map<String, Object>>> respuesta(ObservabilidadRepository.Pagina datos,
                                                                              int pagina, int tamano) {
        return ApiResponse.ok("Consulta completada.",
            PaginaResponse.of(datos.filas(), datos.total(), pagina, tamano));
    }
}
