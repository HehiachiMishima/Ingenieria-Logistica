package oracle.admin.response;

import java.util.List;

/** Indicadores de Auditoría del período y del anterior, y quién cambia qué. */
public record ResumenAuditoriaResponse(long cambios, long cambiosPrevios, long fallidos, long fallidosPrevios,
                                       long denegados, long denegadosPrevios, long personas, List<Punto> serie,
                                       List<Conteo> entidades, List<Conteo> denegadosPorUsuario,
                                       List<Celda> calor, List<CeldaMatriz> matriz) {

    public record Punto(String periodo, long exito, long fallo, long denegado) {}

    public record Conteo(String nombre, long total) {}

    public record Celda(int dia, int hora, long total) {}

    public record CeldaMatriz(String usuario, String entidad, long total) {}
}
