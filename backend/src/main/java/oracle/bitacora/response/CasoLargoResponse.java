package oracle.bitacora.response;

import java.time.LocalDate;
import java.time.LocalTime;
import oracle.bitacora.model.Casuistica;

/** Incidencia resuelta con su duracion, para «Casos mas largos» y el detalle del cuadro ejecutivo. */
public record CasoLargoResponse(
        String ticket,
        String descripcion,
        String tipo,
        String sistema,
        String centro,
        String responsable,
        /** Causa de fondo, deducida del texto. */
        Casuistica casuistica,
        LocalDate fecha,
        LocalTime horaInicio,
        LocalTime horaFin,
        /** Dia del fin (negocio): puede ser posterior a {@code fecha}. */
        LocalDate fechaFin,
        long segundos) {
}
