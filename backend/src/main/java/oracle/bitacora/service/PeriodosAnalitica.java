package oracle.bitacora.service;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import oracle.bitacora.model.Casuistica;
import oracle.bitacora.model.FiltroIncidencia;
import oracle.bitacora.response.AnaliticaBitacoraResponse.Causa;
import oracle.bitacora.response.AnaliticaBitacoraResponse.Causas;
import oracle.bitacora.response.AnaliticaBitacoraResponse.MesTotal;
import oracle.bitacora.response.AnaliticaBitacoraResponse.Tendencia;

/**
 * Periodos de «Incidencias por mes» y «¿Que causas pesan mas?»: los demas
 * filtros del dashboard se respetan y solo cambian las fechas. Sin base ni
 * Spring: se prueba solo.
 */
final class PeriodosAnalitica {

    /** Meses que se muestran, y con cuantos anteriores se comparan las causas. */
    static final int MESES = 6;
    static final int MESES_ANTERIORES = MESES - 1;

    /** Si el rango elegido abarca mas de {@link #MESES}, se muestran todos hasta este tope. */
    static final int MAX_MESES = 12;

    private final FiltroIncidencia filtro;
    /** Ultimo dia que se cuenta: el fin del filtro, sin pasar de hoy. */
    private final LocalDate corte;
    private final YearMonth primero;
    private final YearMonth ultimo;

    PeriodosAnalitica(FiltroIncidencia filtro, LocalDate hoy) {
        this.filtro = filtro;
        this.corte = filtro.hasta() == null || filtro.hasta().isAfter(hoy) ? hoy : filtro.hasta();
        this.ultimo = YearMonth.from(corte);
        YearMonth inicio = ultimo.minusMonths(MESES - 1L);
        if (filtro.desde() != null && YearMonth.from(filtro.desde()).isBefore(inicio)) {
            inicio = YearMonth.from(filtro.desde());
        }
        YearMonth tope = ultimo.minusMonths(MAX_MESES - 1L);
        this.primero = inicio.isBefore(tope) ? tope : inicio;
    }

    /** Filtro de los meses que se muestran: meses enteros, el ultimo hasta el corte. */
    FiltroIncidencia deLosMeses() {
        return filtro.conFechas(primero.atDay(1), corte);
    }

    /** Los meses enteros anteriores al inicio del filtro; null si no hay inicio con el que comparar. */
    FiltroIncidencia anterior() {
        if (filtro.desde() == null) {
            return null;
        }
        YearMonth inicio = YearMonth.from(filtro.desde());
        return filtro.conFechas(inicio.minusMonths(MESES_ANTERIORES).atDay(1), inicio.atDay(1).minusDays(1));
    }

    /** Todos los meses, tambien los que no tuvieron incidencias. */
    Tendencia tendencia(Map<YearMonth, Long> totales) {
        List<MesTotal> meses = new ArrayList<>();
        for (YearMonth m = primero; !m.isAfter(ultimo); m = m.plusMonths(1)) {
            boolean elegido = filtro.desde() == null || !m.isBefore(YearMonth.from(filtro.desde()));
            meses.add(new MesTotal(m.toString(), totales.getOrDefault(m, 0L), elegido));
        }
        return new Tendencia(corte, meses);
    }

    /** Solo causas con algun caso: de la mas frecuente a la menos, y «Otros» al final. */
    Causas causas(Map<Casuistica, Long> delPeriodo, Map<Casuistica, Long> anteriores) {
        List<Causa> detalle = new ArrayList<>();
        for (Casuistica c : Casuistica.values()) {
            Causa causa = new Causa(c, delPeriodo.getOrDefault(c, 0L), anteriores.getOrDefault(c, 0L));
            if (causa.total() + causa.totalAnterior() > 0) {
                detalle.add(causa);
            }
        }
        detalle.sort(Comparator.comparing((Causa c) -> c.casuistica() == Casuistica.OTROS)
                .thenComparing(Comparator.comparingLong(Causa::total).reversed())
                .thenComparing(Comparator.comparingLong(Causa::totalAnterior).reversed()));
        FiltroIncidencia previo = anterior();
        return new Causas(
                previo == null ? null : YearMonth.from(previo.desde()).toString(),
                previo == null ? null : YearMonth.from(previo.hasta()).toString(),
                suma(delPeriodo), suma(anteriores), detalle);
    }

    private static long suma(Map<Casuistica, Long> conteo) {
        return conteo.values().stream().mapToLong(Long::longValue).sum();
    }
}
