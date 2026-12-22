package oracle.bitacora.response;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import oracle.bitacora.model.Casuistica;
import oracle.common.response.CeldaMatriz;

/** Analitica del panel Bitacora calculada en SQL para el filtro recibido. */
public record AnaliticaBitacoraResponse(
        Kpis kpis,
        Tendencia tendencia,
        Causas causas,
        /** Las cerradas de mayor duracion del filtro. */
        List<CasoLargoResponse> casosLargos,
        List<Tipo> tipos,
        List<CeldaMatriz> centroSistema,
        List<FilaEjecutiva> ejecutivo,
        /** Abiertas ahora: se calcula en cada peticion (no se cachea, depende de la hora). */
        Abiertas abiertas) {

    /** Misma analitica con el bloque de abiertas recien calculado. */
    public AnaliticaBitacoraResponse conAbiertas(Abiertas actuales) {
        return new AnaliticaBitacoraResponse(kpis, tendencia, causas, casosLargos, tipos, centroSistema, ejecutivo,
                actuales);
    }

    /**
     * Incidencias abiertas del filtro por antiguedad (calculada contra now() en
     * la base) y la mas antigua; el cliente hace avanzar su antiguedad.
     */
    public record Abiertas(
            long total,
            long menosDeUnaHora,
            long deUnaACuatroHoras,
            long masDeCuatroHoras,
            Instant desdeMasAntigua,
            String ticketMasAntiguo) {

        public static final Abiertas NINGUNA = new Abiertas(0, 0, 0, 0, null, null);
    }

    /**
     * @param totalPeriodoAnterior total del periodo inmediatamente anterior de igual
     *        duracion; null si el filtro no tiene rango de fechas completo.
     */
    public record Kpis(
            long total,
            long resueltas,
            long segundosSolucion,
            long mttrSegundos,
            long sistemasAfectados,
            long centrosAfectados,
            Long totalPeriodoAnterior) {
    }

    /** Incidencias por mes; el ultimo se cuenta hasta el dia {@code corte}. */
    public record Tendencia(LocalDate corte, List<MesTotal> meses) {
    }

    /**
     * @param mes AAAA-MM.
     * @param elegido el mes esta dentro del filtro (los demas son contexto).
     */
    public record MesTotal(String mes, long total, boolean elegido) {
    }

    /**
     * Casos del filtro por causa de fondo, frente a los meses anteriores.
     *
     * @param anteriorDesde primer mes con el que se compara (AAAA-MM); null si el
     *        filtro no tiene fecha de inicio y por tanto no hay comparacion.
     * @param total casos analizados: menos que los del filtro si supera el tope de lectura.
     */
    public record Causas(String anteriorDesde, String anteriorHasta, long total, long totalAnterior,
            List<Causa> detalle) {
    }

    public record Causa(Casuistica casuistica, long total, long totalAnterior) {
    }

    /** Tipo de incidencia con su sistema (el tipo pertenece a un sistema). */
    public record Tipo(String tipo, String sistema, long total, long mttrSegundos) {
    }

    /**
     * Fila del cuadro ejecutivo (una por sistema).
     *
     * @param id id del sistema: el cliente lo usa para pedir sus casos mas largos.
     */
    public record FilaEjecutiva(
            long id,
            String etiqueta,
            long total,
            long segundos,
            long mttrSegundos,
            long maxSegundos) {
    }
}
