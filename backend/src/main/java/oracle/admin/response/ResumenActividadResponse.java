package oracle.admin.response;

import java.util.List;

/** Indicadores de Actividad del período y del anterior, por hora, panel, día y semana. */
public record ResumenActividadResponse(long usuarios, long usuariosPrevios, long acciones, long accionesPrevias,
                                       List<Celda> calor, List<Panel> paneles, List<Punto> serie, List<Punto> semanas) {

    public record Celda(int dia, int hora, long acciones) {}

    public record Panel(String panel, long usuarios, long acciones) {}

    public record Punto(String periodo, long usuarios, long acciones) {}
}
