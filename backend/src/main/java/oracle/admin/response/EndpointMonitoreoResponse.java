package oracle.admin.response;

/**
 * Una API en Monitoreo. {@code maxima}: petición más lenta del período en ms (0 = sin dato, horas
 * anteriores a la columna).
 */
public record EndpointMonitoreoResponse(String metodo, String ruta, long peticiones, long errores,
                                        double porcentaje, long p95, long maxima) {}
