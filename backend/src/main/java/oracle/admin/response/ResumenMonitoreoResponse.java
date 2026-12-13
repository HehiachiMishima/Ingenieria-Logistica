package oracle.admin.response;

import java.util.List;

/** Indicadores de Monitoreo del período y del anterior, su serie y el mapa de calor. */
public record ResumenMonitoreoResponse(long peticiones, long peticionesPrevias, long errores, long erroresPrevios,
                                       long erroresServidor, long erroresServidorPrevios, long p95, long p95Previo,
                                       List<Punto> serie, List<Celda> calor) {

    public record Punto(String periodo, long peticiones, long errores, long p95) {}

    /** p95 de un día de la semana (1 = lunes) y franja de 4 h que empieza en {@code desde}. */
    public record Celda(int dia, int desde, long peticiones, long p95) {}
}
